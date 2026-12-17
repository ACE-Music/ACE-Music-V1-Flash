"""The resident audio worker: one request protocol for every backend.

A backend supplies its two models and the conversion between NumPy arrays and its own
tensors. The requests, the files they read and write and the replies are the same everywhere:

- ``{"prefetch_condition": true}`` starts reading parked text-encoder weights into memory
  when a song begins, and replies at once;
- ``{"prepare_condition": condition}`` encodes the text condition ahead of the first window;
- ``{"music_tokens": ..., "condition": ..., "reference": path, "out": path, ...}`` runs the DiT and saves
  the latent;
- ``{"latent": path, "out": path, ...}`` runs the audio decoder and saves stereo PCM.

Optional transport fields for resident Python workers:

- Readiness advertises ``"shm_ipc": 1`` when cross-process shared memory is supported
  (Windows, or POSIX on Python 3.13+ where attaching workers use ``track=False`` so the
  coordinator remains the single owner and unlinker of every segment).
- Requests may include ``reference_shm`` / ``latent_shm`` (``{"name", "shape", "dtype"}``)
  and ``out_shm`` (``{"name", "max_bytes"}``) with ``persist_out: false`` to skip redundant
  ``.npy`` writes. Oversized outputs or SHM transport errors fall back to writing ``out``.
- Replies carry ``out_shape`` and ``out_dtype`` only when ``out_shm`` succeeded; the
  coordinator strips these internal fields before emitting public session events.
- When ``decoder`` is present in the same worker and ``cache_id`` is provided, the DiT
  caches the device latent after output serialization; ``first_piece`` refreshes it and
  full decoding pops it immediately. Decoders must not mutate cached latent tensors.
"""

from collections import OrderedDict
import json
import math
from multiprocessing.shared_memory import SharedMemory
import os
import sys
from time import perf_counter
import traceback

import numpy as np

from ..solver import DEFAULT_SAMPLER, default_steps
from ..host.encoding import utf8_streams
from ..host.loading import WarmupTimer
from ..host.logging_setup import configure, get_logger
from ..timeline import SAMPLE_RATE

log = get_logger("audio")

_SHM_SUPPORTED = (os.name == "nt") or (sys.version_info >= (3, 13))
_SHM_ALLOWED_KINDS = frozenset({"f", "i", "u"})
_SHM_MAX_NDIM = 4
_SHM_ERROR_PREFIX = "SHM transport error: "


class _ShmTransportError(RuntimeError):
    """Recoverable shared-memory read failure that the coordinator can retry over disk."""


def _attach_shm(name: str) -> SharedMemory:
    if not isinstance(name, str) or not name:
        raise ValueError("invalid SHM segment name")
    if sys.version_info >= (3, 13):
        return SharedMemory(name=name, create=False, track=False)
    return SharedMemory(name=name, create=False)


def _validate_shm_array_spec(
    shape_raw,
    dtype_raw,
    actual_size: int,
    *,
    expected_ndim: int | None = None,
    expected_channels: int | None = None,
) -> tuple[tuple[int, ...], np.dtype, int]:
    try:
        dtype = np.dtype(dtype_raw)
    except (TypeError, ValueError) as error:
        raise ValueError(f"invalid SHM dtype {dtype_raw!r}: {error}") from error
    if dtype.kind not in _SHM_ALLOWED_KINDS or dtype.hasobject:
        raise ValueError(f"unsupported SHM dtype: {dtype}")
    if not isinstance(shape_raw, (list, tuple)) or not 1 <= len(shape_raw) <= _SHM_MAX_NDIM:
        raise ValueError(f"invalid SHM shape: {shape_raw!r}")
    shape = []
    for dim in shape_raw:
        if not isinstance(dim, int) or isinstance(dim, bool) or dim < 0:
            raise ValueError(f"invalid SHM dimension {dim!r} in {shape_raw!r}")
        shape.append(dim)
    shape_tuple = tuple(shape)
    if expected_ndim is not None and len(shape_tuple) != expected_ndim:
        raise ValueError(f"unexpected SHM ndim {len(shape_tuple)} (expected {expected_ndim})")
    if expected_channels is not None and (len(shape_tuple) < 2 or shape_tuple[1] != expected_channels):
        raise ValueError(f"unexpected SHM channels in {shape_tuple} (expected {expected_channels})")
    nbytes = math.prod(shape_tuple) * dtype.itemsize
    if nbytes > actual_size:
        raise ValueError(f"SHM mapping too small: {actual_size} < {nbytes}")
    return shape_tuple, dtype, nbytes


def _read_shm_buffer(
    shm: SharedMemory,
    shape_raw,
    dtype_raw,
    *,
    expected_ndim: int | None = None,
    expected_channels: int | None = None,
) -> np.ndarray:
    shape, dtype, nbytes = _validate_shm_array_spec(
        shape_raw,
        dtype_raw,
        shm.size,
        expected_ndim=expected_ndim,
        expected_channels=expected_channels,
    )
    view = np.ndarray(shape, dtype=dtype, buffer=shm.buf[:nbytes])
    return np.array(view, copy=True)


def _write_shm_buffer(
    shm: SharedMemory, array: np.ndarray, *, max_bytes: int | None = None
) -> tuple[list[int], str] | None:
    arr = np.ascontiguousarray(array)
    if arr.dtype.kind not in _SHM_ALLOWED_KINDS or arr.dtype.hasobject:
        raise ValueError(f"unsupported SHM dtype: {arr.dtype}")
    if max_bytes is not None and arr.nbytes > int(max_bytes):
        return None
    if arr.nbytes > shm.size:
        raise ValueError(f"SHM mapping too small: {shm.size} < {arr.nbytes}")
    dst = np.ndarray(arr.shape, dtype=arr.dtype, buffer=shm.buf[: arr.nbytes])
    np.copyto(dst, arr)
    return list(arr.shape), str(arr.dtype)


def _read_shm(spec: dict) -> np.ndarray:
    shm = _attach_shm(spec["name"])
    try:
        return _read_shm_buffer(shm, spec["shape"], spec["dtype"])
    finally:
        shm.close()


def _write_shm(spec: dict, array: np.ndarray) -> tuple[list[int], str] | None:
    arr = np.ascontiguousarray(array)
    if arr.dtype.kind not in _SHM_ALLOWED_KINDS or arr.dtype.hasobject:
        raise ValueError(f"unsupported SHM dtype: {arr.dtype}")
    max_bytes = int(spec["max_bytes"])
    if arr.nbytes > max_bytes:
        return None
    shm = _attach_shm(spec["name"])
    try:
        return _write_shm_buffer(shm, arr, max_bytes=max_bytes)
    finally:
        shm.close()


def _publish_output(out_path: str, array: np.ndarray, request: dict) -> tuple[list[int], str] | None:
    shm_meta = None
    if "out_shm" in request:
        try:
            shm_meta = _write_shm(request["out_shm"], array)
        except (OSError, BufferError, ValueError, KeyError, TypeError) as error:
            log.warning("SHM write failed, falling back to disk {}: {}", out_path, error)
            shm_meta = None
    if shm_meta is None or request.get("persist_out", True):
        np.save(out_path, array, allow_pickle=False)
    return shm_meta


def audio_handler(dit, decoder, *, backend, to_array, to_numpy, measure=None):
    """Answer the coordinator's requests with ``dit`` and ``decoder``.

    ``to_array`` moves a NumPy array to the backend's device and ``to_numpy`` brings a result
    back. ``measure`` returns extra fields for every reply, such as the device's memory use.
    """
    latent_cache: OrderedDict[str, object] = OrderedDict()

    def _cache_latent(key: str | None, latent) -> None:
        if decoder is None or not key:
            return
        latent_cache[key] = latent
        latent_cache.move_to_end(key)
        while len(latent_cache) > 2:
            latent_cache.popitem(last=False)

    def denoise(request):
        sampler = request.get("sampler", DEFAULT_SAMPLER)
        scale = request.get("cfg_scale")
        out_path = request.get("out")
        cache_id = request.get("cache_id")
        if cache_id:
            latent_cache.pop(cache_id, None)
        if "reference_shm" in request:
            try:
                ref_array = _read_shm(request["reference_shm"])
            except (OSError, BufferError, ValueError, KeyError, TypeError) as error:
                raise _ShmTransportError(f"{_SHM_ERROR_PREFIX}{error}") from error
        else:
            ref_array = np.load(request["reference"], allow_pickle=False)
        latent, metrics = dit.generate(
            request["music_tokens"],
            request["condition"],
            to_array(ref_array),
            seed=request["seed"],
            redo=request["redo"],
            steps=request.get("steps") or default_steps(sampler),
            scale=1.0 if scale is None else scale,
            sampler=sampler,
            full_context=bool(request.get("full_context")),
        )
        latent_np = to_numpy(latent)
        shm_meta = _publish_output(out_path, latent_np, request)
        if shm_meta is not None:
            metrics["out_shape"], metrics["out_dtype"] = shm_meta
        _cache_latent(cache_id, latent)
        # The coordinator reports each window; this detail stays in the audio log.
        log.debug(
            "DiT: {} frames ({} padded), {} steps, {} in {:.2f} s",
            metrics.get("frames", len(request["music_tokens"])),
            metrics.get("model_frames", "?"),
            metrics.get("steps", "?"),
            metrics.get("sampler", sampler),
            metrics.get("seconds", 0.0),
        )
        return {**metrics, "backend": backend}

    def decode(request):
        started = perf_counter()
        cache_id = request.get("cache_id")
        first_piece = bool(request.get("first_piece"))
        cached = None
        if cache_id:
            if first_piece:
                cached = latent_cache.get(cache_id)
                if cached is not None:
                    latent_cache.move_to_end(cache_id)
            else:
                cached = latent_cache.pop(cache_id, None)
        if cached is not None:
            latent = cached
        elif "latent_shm" in request:
            try:
                latent = to_array(_read_shm(request["latent_shm"]))
            except (OSError, BufferError, ValueError, KeyError, TypeError) as error:
                raise _ShmTransportError(f"{_SHM_ERROR_PREFIX}{error}") from error
        else:
            latent = to_array(np.load(request["latent"], allow_pickle=False))
        start = request.get("pcm_start", 0)
        if first_piece:
            # The first stable piece of a window, published while the rest is still decoding.
            audio = next(decoder.iter_pcm(latent, start_sample=start))
        else:
            audio = decoder.decode(latent, start_sample=start)
        pcm = to_numpy(audio)
        shm_meta = _publish_output(request["out"], pcm, request)
        seconds = perf_counter() - started
        log.debug(
            "decoder: {} samples from sample {} in {:.2f} s ({:.1f}x realtime)",
            len(pcm),
            start,
            seconds,
            len(pcm) / SAMPLE_RATE / seconds if seconds > 0 else 0.0,
        )
        reply = {"samples": len(pcm), "seconds": seconds, "pcm_start": start, "codec_tail": 0, "backend": backend}
        if shm_meta is not None:
            reply["out_shape"], reply["out_dtype"] = shm_meta
        return reply

    def handle(request):
        if "prefetch_condition" in request:
            # Optional: backends without parked encoders have nothing to read ahead.
            prefetch = getattr(dit, "prefetch_condition", None)
            return prefetch() if prefetch is not None else {"prefetch": False}
        if "prepare_condition" in request:
            log.debug("encoding the text condition")
            result = dit.prepare_condition(request["prepare_condition"])
            log.debug("condition encoded in {:.2f} s (cache {})", result.get("seconds", 0.0), result.get("cache_hits"))
            return result
        result = decode(request) if "latent" in request else denoise(request)
        if measure is not None:
            result.update(measure())
        return result

    return handle


def serve_requests(output, ready, handle):
    """Publish readiness once and answer each coordinator request on the same stream."""
    # Replies carry paths and messages from any script; the parent reads UTF-8 everywhere.
    # ``output`` is named explicitly: a worker has already pointed sys.stdout at its stderr.
    utf8_streams(output, sys.stderr)
    ready_payload = dict(ready)
    if _SHM_SUPPORTED and ready_payload.get("backend") != "cpp" and "shm_ipc" not in ready_payload:
        ready_payload["shm_ipc"] = 1
    configure(f"audio/{ready_payload.get('backend', '?')}")
    log.debug("audio worker ready: {}", ready_payload)
    print(json.dumps(ready_payload), file=output, flush=True)
    warmup_timer = WarmupTimer(output)
    for line in sys.stdin:
        if not line.strip():
            continue
        try:
            request = json.loads(line)
            component = "decoder" if "latent" in request else "dit"
            with warmup_timer.measure(component, request.pop("_warmup", False)):
                reply = {"result": handle(request)}
        except Exception as error:
            traceback.print_exc(file=sys.stderr)
            reply = {"error": str(error)}
        print(json.dumps(reply), file=output, flush=True)
