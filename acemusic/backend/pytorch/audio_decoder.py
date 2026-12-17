"""Decode audio latents to 48 kHz stereo with the native PyTorch spectral model."""

import json
import os
from pathlib import Path

import torch
from safetensors import safe_open
from torch import nn
from torch.nn import functional as F
from torch.nn.utils.parametrize import remove_parametrizations

from ...host.accelerator import is_gpu_type
from . import compiled
from .compiled import Compiled
from .audio_decoder_model import SnakeBeta1d, SnakeBeta2d, SpecDecoder, istft_center_true


class _FoldedSnake(nn.Module):
    """Apply the alpha and inverse-beta factors stored in the portable weight bundle."""

    def __init__(self, snake):
        super().__init__()
        self.register_buffer("alpha", torch.empty_like(snake.alpha))
        self.register_buffer("inverse_beta", torch.empty_like(snake.beta))
        self.shape = (1, -1, 1) if isinstance(snake, SnakeBeta1d) else (1, 1, 1, -1)

    def forward(self, x):
        alpha = self.alpha.view(self.shape)
        inverse_beta = self.inverse_beta.view(self.shape)
        # One in-place tensor instead of four elementwise results.
        y = x * alpha
        torch.sin(y, out=y)
        y.mul_(y).mul_(inverse_beta).add_(x)
        return y


def _load_folded(model, path):
    """Undo the bundle's convolution axis permutation without requantizing weights."""
    with safe_open(str(path), framework="pt", device="cpu") as weights:
        state = {name: weights.get_tensor(name) for name in weights.keys()}
    for name, module in list(model.named_modules()):
        if isinstance(module, (SnakeBeta1d, SnakeBeta2d)):
            model.set_submodule(name, _FoldedSnake(module))
        elif isinstance(module, (nn.Conv1d, nn.Conv2d, nn.ConvTranspose2d)):
            remove_parametrizations(module, "weight", leave_parametrized=True)
            key = name + ".weight"
            value = state[key]
            if value.ndim == 2:
                value = value.reshape(module.weight.shape)
            elif isinstance(module, nn.ConvTranspose2d):
                value = value.permute(3, 0, 1, 2)
            else:
                value = value.permute(0, 3, 1, 2)
            state[key] = value.contiguous()
    model.load_state_dict(state, assign=True)


class PinnedStaging:
    """Reusable page-locked host buffer for single-consumer GPU->CPU FP32 PCM staging.

    Not safe for concurrent overlapping calls: ``copy_to_cpu`` reuses one staging buffer
    and returns a fresh CPU clone before returning control.
    """

    def __init__(self, device, max_bytes: int = 16 * 1024 * 1024, *, budget=None):
        from .residency import _normalize_device

        self.device = _normalize_device(device)
        self._buffer = None
        self._max_bytes = max(0, int(max_bytes))
        self._capacity = self._max_bytes // 4
        self._claimed_bytes = 0
        self._budget = budget
        self._pin_failed = False

    @staticmethod
    def _cpu_fp32(tensor: torch.Tensor) -> torch.Tensor:
        return tensor.detach().to(device="cpu", dtype=torch.float32)

    def copy_to_cpu(self, tensor: torch.Tensor) -> torch.Tensor:
        if (
            self._pin_failed
            or self._capacity <= 0
            or tensor.device.type != "cuda"
            or tensor.numel() == 0
            or tensor.numel() > self._capacity
        ):
            return self._cpu_fp32(tensor)
        if self._buffer is None:
            from .residency import default_budget

            budget = self._budget if self._budget is not None else default_budget()
            claim_bytes = self._capacity * 4
            if budget.try_claim(claim_bytes):
                try:
                    self._buffer = torch.empty(
                        self._capacity,
                        dtype=torch.float32,
                        device="cpu",
                        pin_memory=True,
                    )
                    self._claimed_bytes = claim_bytes
                    self._budget = budget
                except (RuntimeError, MemoryError):
                    budget.release(claim_bytes)
                    self._buffer = None
                    self._pin_failed = True
                    return self._cpu_fp32(tensor)
            else:
                return self._cpu_fp32(tensor)
        if not self._buffer.is_pinned():
            return self._cpu_fp32(tensor)
        src = tensor.detach()
        if src.dtype != torch.float32:
            src = src.float()
        src = src.contiguous()
        staged = self._buffer[: src.numel()].view(src.shape)
        staged.copy_(src, non_blocking=True)
        torch.cuda.current_stream(src.device).synchronize()
        return staged.clone()

    def close(self) -> None:
        self._buffer = None
        if self._budget is not None and self._claimed_bytes:
            self._budget.release(self._claimed_bytes)
            self._claimed_bytes = 0
        self._pin_failed = False


class AceMusicFlashAudioDecoder:
    """Native stereo decoder with the streaming player's chunk ownership convention.

    Pass the distributed decoder directory (config.json and weights.safetensors).
    """

    def __init__(self, assets: Path, device):
        assets = Path(assets)
        self.device = torch.device(device)
        config = json.loads((assets / "config.json").read_text())

        # Build shapes without allocating or initializing a second full decoder.
        with torch.device("meta"):
            self.model = SpecDecoder(C0=config["width"])
        _load_folded(self.model, assets / "weights.safetensors")
        self.window = torch.hann_window(config.get("fft_size", 4096)).to(self.device)
        self.model.requires_grad_(False).eval()
        # The network runs in float16 on CUDA (and Moore Threads' MUSA) and on Intel GPUs by
        # default. On CUDA that is about 2.5 times faster with half the weights and activations,
        # 54 dB from the float32 output on a test window; on an Intel Arc iGPU a 30 s song
        # decoded in 35 s instead of 51 s, 55 dB from the float32 output.
        # ACEMUSIC_DECODER_HALF=0 keeps it in float32. The inverse STFT stays float32.
        gpu = is_gpu_type(self.device.type) or self.device.type == "xpu"
        self.half = gpu and os.environ.get("ACEMUSIC_DECODER_HALF", "1") == "1"
        # Convert before the upload: converting on the GPU holds the float32 weights there
        # too, which put an 8 GB card over the low-VRAM cap of 3.5 GiB while it loaded.
        if self.half:
            self.model.half()
        self.model.to(self.device)
        self.chunk = config.get("chunk_frames", 128)
        # TorchInductor by default (compiled.py, ACEMUSIC_COMPILE=0 to turn it off). Every
        # chunk but a short song's only one has chunk_frames frames, so the network is
        # compiled for that shape alone.
        self.forward = (
            Compiled(self.model, "audio decoder", dynamic=False)
            if compiled.enabled(self.device, default=True)
            else self.model
        )
        self.overlap = config.get("chunk_overlap", 32)
        self.samples_per_latent = config.get("samples_per_latent", 1920)

    @torch.inference_mode()
    def _decode_chunk(self, latent):
        """Run the trained spectral head and the same centered inverse STFT as the reference."""
        features = latent.T.unsqueeze(0)
        network = self.forward if len(latent) == self.chunk else self.model
        left, right = network(features.half() if self.half else features)
        stereo = torch.cat((left, right), dim=0).float()
        spectrum = torch.complex(stereo[:, 0], stereo[:, 1]).transpose(1, 2)
        spectrum = F.pad(spectrum, (0, 0, 0, 1))  # the head omits the Nyquist bin
        waveforms = istft_center_true(spectrum, 4096, 480, 4096, self.window, len(latent) * self.samples_per_latent)
        return waveforms.transpose(0, 1).contiguous()

    def iter_pcm(self, latent, *, start_sample=0):
        """Yield stable consecutive [samples, 2] tensors starting at a window-local offset."""
        latent = torch.as_tensor(latent, device=self.device, dtype=torch.float32)
        total = len(latent)
        spl = self.samples_per_latent
        if not 0 <= start_sample <= total * spl:
            raise ValueError("start_sample outside latent window")
        if start_sample == total * spl:
            return
        last = max(0, total - self.chunk)
        starts = list(range(0, last, self.chunk - self.overlap)) + [last]
        position = start_sample
        for start in starts:
            end = min(total, start + self.chunk)
            stable_end = end if start == last else end - self.overlap // 2
            if stable_end * spl <= position:
                continue
            # Once published, earlier samples remain owned by their original chunk,
            # including when the last chunk is aligned to the end of a short tail.
            audio = self._decode_chunk(latent[start:end])
            yield audio[position - start * spl : (stable_end - start) * spl]
            position = stable_end * spl

    def decode(self, latent, *, start_sample=0):
        """Render the requested suffix as one contiguous [samples, 2] tensor."""
        pieces = list(self.iter_pcm(latent, start_sample=start_sample))
        return torch.cat(pieces) if pieces else self.window.new_empty((0, 2))
