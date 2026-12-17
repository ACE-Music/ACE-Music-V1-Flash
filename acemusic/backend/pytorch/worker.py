"""Run the PyTorch DiT and spectral decoder for the music session coordinator."""

import argparse
import os
from pathlib import Path
import sys

from ...host.accelerator import enable_gpu_compatibility, gpu_api, is_gpu_type
from ...host.loading import model_load, report_model_loads
from ...host.encoding import utf8_streams
from ...host.logging_setup import configure, get_logger
from ..audio import audio_handler, serve_requests

# Moore Threads: load the compatibility layer before ``serve`` imports torch, so the audio
# models land on the MUSA device. This process never imports vLLM, so nothing else would.
enable_gpu_compatibility()

log = get_logger("audio/pytorch")


def select_device(name):
    """Use the PyTorch CUDA API for CUDA and ROCm, or Metal on an Apple GPU."""
    import torch

    if name:
        return torch.device(name)
    if torch.cuda.is_available():
        return torch.device("cuda")
    if torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cpu")


def take_turns(dit, decoder, device):
    """Low-VRAM mode: only one of the DiT and the audio decoder is on the GPU at a time.

    The two models alternate for every window, so each waits in host memory while the
    other runs. PCM leaves the GPU chunk by chunk and the allocator's cache is returned
    after each chunk: one chunk's activations are about 3 GiB.
    """
    import torch

    from .audio_decoder import PinnedStaging
    from .residency import Resident

    transfer_stream = torch.cuda.Stream(device=device) if device.type == "cuda" else None
    staging = PinnedStaging(device) if device.type == "cuda" else None
    # Pin decoder first (highest PCIe DMA ROI per byte), then DiT within host budget.
    decoder_weights = Resident(decoder.model, device, pin=True, slab=True)
    dit_weights = Resident(dit.model, device, pin=True, slab=True)
    # Until the first DiT window runs, keep both large audio models in host memory so text
    # encoders or initial KV allocations have full VRAM headroom.
    dit_weights.leave()
    decoder_weights.leave()
    gpu_api(device.type).empty_cache()

    def _before_encode():
        was_on = dit_weights.on_device
        if was_on:
            dit_weights.leave()
            gpu_api(device.type).empty_cache()
        return was_on

    def _after_encode(was_on):
        if was_on:
            dit_weights.enter(stream=transfer_stream)

    dit._on_before_encode = _before_encode
    dit._on_after_encode = _after_encode

    def _can_prefetch_decoder():
        if transfer_stream is None or os.environ.get("ACEMUSIC_ASYNC_PREFETCH", "1") != "1":
            return False
        try:
            free_bytes, _ = torch.cuda.mem_get_info(device)
        except Exception:
            return False
        return free_bytes > decoder_weights.total_bytes + (512 * 1024 * 1024)

    class Dit:
        @staticmethod
        def prefetch_condition():
            return dit.prefetch_condition()

        @staticmethod
        def prepare_condition(condition):
            # The text encoders visit next; both DiT and decoder stay in host memory.
            dit_weights.leave()
            decoder_weights.leave()
            return dit.prepare_condition(condition)

        @staticmethod
        def generate(*args, **kwargs):
            decoder_weights.leave()
            gpu_api(device.type).empty_cache()
            dit_weights.enter(stream=transfer_stream)
            prefetched = False
            if "on_step" not in kwargs and transfer_stream is not None:

                def on_step(done, total):
                    nonlocal prefetched
                    if not prefetched and done >= max(1, total - 2) and _can_prefetch_decoder():
                        prefetched = True
                        try:
                            decoder_weights.prefetch(transfer_stream)
                        except torch.cuda.OutOfMemoryError:
                            prefetched = False
                            decoder_weights.leave()
                            gpu_api(device.type).empty_cache()

                kwargs["on_step"] = on_step
            try:
                return dit.generate(*args, **kwargs)
            except Exception:
                if prefetched:
                    decoder_weights.leave()
                raise
            finally:
                gpu_api(device.type).empty_cache()

    class Decoder:
        @staticmethod
        def iter_pcm(latent, *, start_sample=0):
            dit_weights.leave()
            gpu_api(device.type).empty_cache()
            decoder_weights.enter(stream=transfer_stream)
            for piece in decoder.iter_pcm(latent, start_sample=start_sample):
                piece = staging.copy_to_cpu(piece) if staging is not None else piece.float().cpu()
                gpu_api(device.type).empty_cache()
                yield piece

        @classmethod
        def decode(cls, latent, *, start_sample=0):
            pieces = list(cls.iter_pcm(latent, start_sample=start_sample))
            return torch.cat(pieces) if pieces else torch.empty((0, 2))

    return Dit, Decoder


_index_override = None


def index_on_cpu():
    """Work around an Intel iGPU driver bug: run advanced indexing on the CPU.

    On an Arc integrated GPU (seen with PyTorch 2.15 XPU and driver 32.0.101.6556),
    ``tensor[index]``, ``tensor[mask]`` and ``tensor[mask] = values`` (aten::index,
    aten::_index_put_impl_) trip a device assertion even for valid indices: the driver prints
    AssertHandler::printMessage, then either the queue fails with UR_RESULT_ERROR_OUT_OF_RESOURCES
    or the process crashes in ze_intel_gpu64.dll. index_select, gather, take, embedding lookups
    and assigning a scalar through an index work. On an integrated GPU the round trip is a copy
    within the same RAM. ACEMUSIC_XPU_INDEX_ON_CPU=0 turns this off.
    """
    global _index_override
    if _index_override is not None:
        return
    import torch

    def on_cpu(indices):
        return [None if index is None else index.cpu() for index in indices]

    def index(self, indices):
        return torch.ops.aten.index.Tensor(self.cpu(), on_cpu(indices)).to(self.device)

    def index_put_impl(self, indices, values, accumulate=False, unsafe=False):
        result = torch.ops.aten.index_put.default(self.cpu(), on_cpu(indices), values.cpu(), accumulate)
        return self.copy_(result)

    library = torch.library.Library("aten", "IMPL")
    library.impl("index.Tensor", index, "XPU")
    library.impl("_index_put_impl_", index_put_impl, "XPU")
    _index_override = library  # the overrides last as long as this object


def return_cache(dit, decoder, device):
    """Integrated GPU: return the allocator's cached blocks after every DiT window and decode.

    PyTorch keeps freed device memory for reuse. On an integrated GPU that memory is system
    RAM the rest of the computer cannot use while PyTorch holds it, so the cache is emptied
    once each step is done, and the step's memory use is logged. Every other attribute
    passes through to the models unchanged.
    """
    import torch

    accelerator = gpu_api(device.type)
    gib = 2**30

    def release(step):
        log.info(
            "{} done on {}: {:.2f} GiB in use, peak {:.2f} GiB, {:.2f} GiB held by the allocator, returned",
            step,
            device,
            accelerator.memory_allocated(device) / gib,
            accelerator.max_memory_allocated(device) / gib,
            accelerator.memory_reserved(device) / gib,
        )
        accelerator.empty_cache()

    class Dit:
        def __getattr__(self, name):
            return getattr(dit, name)

        def generate(self, *args, **kwargs):
            result = dit.generate(*args, **kwargs)
            release("DiT window")
            return result

    class Decoder:
        def __getattr__(self, name):
            return getattr(decoder, name)

        def iter_pcm(self, latent, *, start_sample=0):
            # Not after each chunk: the next chunk needs the same memory again. Returning it
            # in between cost 0.5 to 1.2 s per chunk and did not lower the song's peak in
            # system RAM.
            yield from decoder.iter_pcm(latent, start_sample=start_sample)
            release("decode")

        def decode(self, latent, *, start_sample=0):
            pieces = list(self.iter_pcm(latent, start_sample=start_sample))
            return torch.cat(pieces) if pieces else decoder.window.new_empty((0, 2))

    return Dit(), Decoder()


def _configure_allocator():
    """Opt-in expandable CUDA allocator segments for the audio worker (prevents FP32 decoder slab fragmentation)."""
    if os.environ.get("ACEMUSIC_AUDIO_EXPANDABLE_SEGMENTS") == "1" and not os.environ.get("PYTORCH_ALLOC_CONF"):
        os.environ["PYTORCH_ALLOC_CONF"] = "expandable_segments:True"


def serve(args):
    """Load both models once. Keep model diagnostics off the JSON reply stream."""
    output = sys.stdout
    sys.stdout = sys.stderr
    # Loader events and replies are read as UTF-8 whatever the machine's code page is.
    utf8_streams(output, sys.stderr)
    configure("audio/pytorch")
    _configure_allocator()
    import torch

    from .audio_decoder import AceMusicFlashAudioDecoder, PinnedStaging
    from .dit import AceMusicFlashDiT, shared_memory

    device = select_device(args.device)
    staging = PinnedStaging(device) if device.type == "cuda" else None
    gpu = is_gpu_type(device.type) or device.type == "xpu"
    log.info(
        "PyTorch audio worker on {}{}",
        device,
        f" ({gpu_api(device.type).get_device_name(device)})" if gpu else "",
    )
    if device.type == "xpu" and os.environ.get("ACEMUSIC_XPU_INDEX_ON_CPU", "1") != "0":
        index_on_cpu()
        log.info("tensor[index] lookups run on the CPU to work around an Intel iGPU driver bug")
    # On an integrated GPU, taking turns would keep a pinned host copy of both models in the
    # same RAM the GPU allocates from: one copy of each stays on the device instead.
    shared = shared_memory(device)
    low_vram = gpu and os.environ.get("ACEMUSIC_LOW_VRAM") == "1" and not shared
    if shared:
        log.info(
            "integrated GPU: its memory is system RAM, so the weights stay on {} with no host copy, "
            "the text encoders wait in their file mapping, and freed memory is returned after each step",
            device,
        )
    if low_vram:
        log.info("low-VRAM mode: the DiT and decoder take turns on {}", device)
        # One decoder chunk needs about 1.2 GiB of activations in float16, but the caching
        # allocator reserves several times that unless it is capped. Under the cap it frees
        # cached blocks before asking for more.
        budget = float(os.environ.get("ACEMUSIC_AUDIO_VRAM_GIB", "4")) * 2**30
        total = gpu_api(device.type).get_device_properties(device).total_memory
        gpu_api(device.type).set_per_process_memory_fraction(min(1.0, budget / total), device.index or 0)

    def synchronize():
        # Include device uploads in loader timing, even on asynchronous backends.
        if is_gpu_type(device.type):
            torch.cuda.synchronize(device)
        elif device.type == "xpu":
            torch.xpu.synchronize(device)
        elif device.type == "mps":
            torch.mps.synchronize()

    with report_model_loads(output, "pytorch"):
        with model_load("DiT", args.dit):
            dit = AceMusicFlashDiT(args.dit, device=device)
            synchronize()
        with model_load("Audio decoder", args.decoder):
            decoder = AceMusicFlashAudioDecoder(args.decoder, device=device)
            synchronize()
    if low_vram:
        dit, decoder = take_turns(dit, decoder, device)
    elif shared:
        accelerator = gpu_api(device.type)
        log.info(
            "models loaded: {:.2f} GiB on {} ({:.2f} GiB held by the allocator)",
            accelerator.memory_allocated(device) / 2**30,
            device,
            accelerator.memory_reserved(device) / 2**30,
        )
        dit, decoder = return_cache(dit, decoder, device)

    def _to_numpy(values):
        tensor = torch.as_tensor(values)
        if staging is not None and tensor.device.type == "cuda":
            return staging.copy_to_cpu(tensor).numpy()
        return tensor.float().cpu().numpy()

    handle = torch.inference_mode()(
        audio_handler(
            dit,
            decoder,
            backend="pytorch",
            to_array=lambda values: torch.from_numpy(values).to(device),
            to_numpy=_to_numpy,
        )
    )
    ready = {"ready": "audio", "backend": "pytorch", "device": str(device)}
    try:
        serve_requests(output, ready, handle)
    finally:
        if staging is not None:
            staging.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dit", type=Path, required=True)
    parser.add_argument("--decoder", type=Path, required=True)
    parser.add_argument("--device", help="PyTorch audio device, for example cuda, mps or cpu")
    serve(parser.parse_args())


if __name__ == "__main__":
    main()
