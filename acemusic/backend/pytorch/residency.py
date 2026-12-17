"""Keep a host copy of a module's weights so that leaving the GPU costs no download."""

import ctypes
import os
from threading import Lock

import torch

from ...host.logging_setup import get_logger

log = get_logger("residency")

GIB = 1024**3
MIB = 1024**2
_ALIGN_BYTES = 64


def available_host_memory_bytes() -> int | None:
    """Return currently available physical host RAM in bytes, or None if unknown."""
    if os.name == "nt":

        class _MemoryStatusEx(ctypes.Structure):
            _fields_ = [
                ("dwLength", ctypes.c_ulong),
                ("dwMemoryLoad", ctypes.c_ulong),
                ("ullTotalPhys", ctypes.c_ulonglong),
                ("ullAvailPhys", ctypes.c_ulonglong),
                ("ullTotalPageFile", ctypes.c_ulonglong),
                ("ullAvailPageFile", ctypes.c_ulonglong),
                ("ullTotalVirtual", ctypes.c_ulonglong),
                ("ullAvailVirtual", ctypes.c_ulonglong),
                ("sullAvailExtendedVirtual", ctypes.c_ulonglong),
            ]

        status = _MemoryStatusEx()
        status.dwLength = ctypes.sizeof(_MemoryStatusEx)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
            return int(status.ullAvailPhys)
        return None
    try:
        with open("/proc/meminfo", encoding="utf-8") as handle:
            for line in handle:
                if line.startswith("MemAvailable:"):
                    parts = line.split()
                    if len(parts) >= 2:
                        return int(parts[1]) * 1024
    except OSError:
        return None
    return None


class PinnedBudget:
    """Process-local cap on page-locked host RAM so pinning never starves the OS."""

    def __init__(self, limit_bytes: int | None = None):
        if limit_bytes is None:
            limit_bytes = self._resolve_limit()
        self.limit_bytes = max(0, int(limit_bytes))
        self._claimed = 0
        self._lock = Lock()

    @staticmethod
    def _resolve_limit() -> int:
        raw = (os.environ.get("ACEMUSIC_PINNED_RAM_GIB") or "auto").strip().lower()
        if raw not in ("", "auto"):
            try:
                return max(0, int(float(raw) * GIB))
            except ValueError:
                log.warning("Invalid ACEMUSIC_PINNED_RAM_GIB={!r}; using auto pinned-RAM budget", raw)
        avail = available_host_memory_bytes()
        if avail is None:
            return 4 * GIB
        avail_gib = avail / GIB
        # Always reserve at least 4 GiB unpinned for Windows/OS and limit to 8 GiB by default.
        budget_gib = min(max(0.0, avail_gib - 4.0) * 0.6, 8.0)
        return int(budget_gib * GIB)

    @property
    def claimed_bytes(self) -> int:
        with self._lock:
            return self._claimed

    def try_claim(self, nbytes: int) -> bool:
        """Reserve ``nbytes`` of pinned RAM if within the configured budget."""
        if nbytes <= 0:
            return True
        with self._lock:
            if self._claimed + nbytes > self.limit_bytes:
                return False
            self._claimed += nbytes
            return True

    def release(self, nbytes: int) -> None:
        if nbytes <= 0:
            return
        with self._lock:
            self._claimed = max(0, self._claimed - nbytes)


_DEFAULT_BUDGET_LOCK = Lock()
_DEFAULT_BUDGET: PinnedBudget | None = None
_DEFAULT_BUDGET_ENV: str | None = None


def default_budget() -> PinnedBudget:
    """Shared process-level pinned RAM budget, refreshed if ACEMUSIC_PINNED_RAM_GIB changes."""
    global _DEFAULT_BUDGET, _DEFAULT_BUDGET_ENV
    env_val = os.environ.get("ACEMUSIC_PINNED_RAM_GIB")
    with _DEFAULT_BUDGET_LOCK:
        if _DEFAULT_BUDGET is None or env_val != _DEFAULT_BUDGET_ENV:
            _DEFAULT_BUDGET = PinnedBudget()
            _DEFAULT_BUDGET_ENV = env_val
        return _DEFAULT_BUDGET


def _align_elements(offset: int, element_size: int) -> int:
    step = max(1, _ALIGN_BYTES // max(1, element_size))
    rem = offset % step
    return offset if rem == 0 else offset + (step - rem)


class Resident:
    """A module that visits the GPU from a contiguous, dtype-grouped host copy of its weights.

    Leaving the GPU only drops the device tensors, and returning copies from the host
    copy in 1–3 bulk DMA transfers, so a visit costs one upload instead of a download and
    hundreds of individual tensor copies. With ``pin=True`` the host slabs are page-locked
    within ``PinnedBudget``; when the OS RAM budget is tight it falls back cleanly to
    ordinary pageable memory.
    """

    def __init__(self, module, device, *, pin=True, budget: PinnedBudget | None = None, slab: bool = True):
        self.device = torch.device(device)
        self.slots = []
        self._slab_entries = []
        self._host_slabs = {}
        self._gpu_slabs = {}
        self._fallback_slots = []
        self._fallback_device_tensors = []
        self._ready_event = None
        self._budget = budget or default_budget()
        self.pinned_bytes = 0
        self.pinned = False

        unique = {}
        order = []
        raw_slots = []
        total_bytes = 0

        for owner in module.modules():
            for store in (owner._parameters, owner._buffers):
                for name, tensor in store.items():
                    if tensor is None:
                        continue
                    is_param = isinstance(tensor, torch.nn.Parameter)
                    tid = id(tensor)
                    if tid not in unique:
                        unique[tid] = tensor
                        order.append(tid)
                        total_bytes += tensor.numel() * tensor.element_size()
                    raw_slots.append((store, name, tid, is_param))

        self.total_bytes = total_bytes
        self.on_device = bool(unique) and all(t.device.type == self.device.type for t in unique.values())

        can_pin = bool(pin and self.device.type == "cuda" and torch.cuda.is_available() and total_bytes > 0)
        if can_pin:
            if self._budget.try_claim(total_bytes):
                self.pinned = True
                self.pinned_bytes = total_bytes
            else:
                log.info(
                    "Pinned RAM budget full ({:.1f} / {:.1f} MiB used); keeping {:.1f} MiB unpinned",
                    self._budget.claimed_bytes / MIB,
                    self._budget.limit_bytes / MIB,
                    total_bytes / MIB,
                )

        if slab and order:
            self._init_slabs(unique, order, raw_slots)
        else:
            self._init_per_tensor(unique, order, raw_slots)
        if not self.on_device and order:
            for store, name, tid, is_param in self._raw_slots:
                target = self._host_views[tid]
                if is_param:
                    store[name].data = target
                else:
                    store[name] = target

    def _init_slabs(self, unique, order, raw_slots):
        grouped = {}
        offsets = {}
        unslabbable = []
        for tid in order:
            tensor = unique[tid]
            if tensor.numel() == 0 or tensor.is_sparse or tensor.is_quantized:
                unslabbable.append(tid)
                continue
            dtype = tensor.dtype
            offset = _align_elements(grouped.get(dtype, 0), tensor.element_size())
            offsets[tid] = (dtype, offset, tensor.numel(), tensor.shape)
            grouped[dtype] = offset + tensor.numel()

        for dtype, count in grouped.items():
            if self.pinned:
                try:
                    self._host_slabs[dtype] = torch.empty(count, dtype=dtype, device="cpu", pin_memory=True)
                except RuntimeError as exc:
                    log.warning("pin_memory failed ({}); falling back to unpinned host slab", exc)
                    self._budget.release(self.pinned_bytes)
                    self.pinned_bytes = 0
                    self.pinned = False
                    self._host_slabs[dtype] = torch.empty(count, dtype=dtype, device="cpu")
            else:
                self._host_slabs[dtype] = torch.empty(count, dtype=dtype, device="cpu")

        host_views = {}
        for tid in order:
            tensor = unique[tid]
            if tid in offsets:
                dtype, offset, numel, shape = offsets[tid]
                view = self._host_slabs[dtype][offset : offset + numel].view(shape)
                view.copy_(tensor.detach().contiguous() if tensor.device.type == "cpu" else tensor.detach())
                host_views[tid] = view
                self._slab_entries.append((tid, dtype, offset, numel, shape))
            else:
                host = tensor.detach().to("cpu")
                host_views[tid] = host
                self._fallback_slots.append((tid, host))

        for store, name, tid, is_param in raw_slots:
            self.slots.append((store, name, host_views[tid], is_param))
        self._raw_slots = raw_slots
        self._host_views = host_views

    def _init_per_tensor(self, unique, order, raw_slots):
        host_views = {}
        for tid in order:
            host = unique[tid].detach().to("cpu")
            if self.pinned:
                try:
                    host = host.pin_memory()
                except RuntimeError:
                    self._budget.release(self.pinned_bytes)
                    self.pinned_bytes = 0
                    self.pinned = False
            host_views[tid] = host
        for store, name, tid, is_param in raw_slots:
            self.slots.append((store, name, host_views[tid], is_param))
        self._raw_slots = raw_slots
        self._host_views = host_views

    def _place(self, on_device, stream=None):
        if on_device == self.on_device:
            return
        if on_device and self.device.type == "cpu":
            self.on_device = True
            return

        placed = {}
        if self._slab_entries or self._fallback_slots:
            if on_device:
                use_stream = stream is not None and self.device.type == "cuda"
                ctx = torch.cuda.stream(stream) if use_stream else None
                if ctx is not None:
                    ctx.__enter__()
                try:
                    for dtype, host_slab in self._host_slabs.items():
                        gpu_slab = torch.empty(host_slab.numel(), dtype=dtype, device=self.device)
                        gpu_slab.copy_(host_slab, non_blocking=self.pinned or use_stream)
                        self._gpu_slabs[dtype] = gpu_slab
                    for tid, dtype, offset, numel, shape in self._slab_entries:
                        placed[tid] = self._gpu_slabs[dtype][offset : offset + numel].view(shape)
                    for tid, host in self._fallback_slots:
                        dev_tensor = host.to(self.device, non_blocking=self.pinned or use_stream)
                        placed[tid] = dev_tensor
                        self._fallback_device_tensors.append(dev_tensor)
                    if use_stream:
                        event = torch.cuda.Event()
                        event.record(stream)
                        self._ready_event = event
                finally:
                    if ctx is not None:
                        ctx.__exit__(None, None, None)
            else:
                self._ready_event = None
                placed = self._host_views
                self._gpu_slabs.clear()
                self._fallback_device_tensors.clear()

            for store, name, tid, is_param in self._raw_slots:
                target = placed[tid]
                if is_param:
                    store[name].data = target
                else:
                    store[name] = target
        else:
            for store, name, host, is_param in self.slots:
                key = id(host)
                if key not in placed:
                    placed[key] = host.to(self.device, non_blocking=self.pinned) if on_device else host
                if is_param:
                    store[name].data = placed[key]
                else:
                    store[name] = placed[key]
            if not on_device:
                self._ready_event = None

        self.on_device = on_device

    def enter(self, stream=None):
        self._place(True, stream=stream)

    def prefetch(self, stream):
        """Asynchronously upload host slabs onto ``stream`` if not already on device."""
        if not self.on_device:
            self._place(True, stream=stream)

    def wait(self, stream=None):
        """Make ``stream`` (or the current device stream) wait for any pending async upload."""
        event = self._ready_event
        if event is None:
            return
        if self.device.type == "cuda":
            target_stream = stream if stream is not None else torch.cuda.current_stream(self.device)
            target_stream.wait_event(event)
            for gpu_slab in self._gpu_slabs.values():
                gpu_slab.record_stream(target_stream)
            for dev_tensor in self._fallback_device_tensors:
                if dev_tensor.device.type == "cuda":
                    dev_tensor.record_stream(target_stream)
        self._ready_event = None

    def leave(self):
        if self._ready_event is not None:
            self.wait()
        self._place(False)

    def close(self):
        if self.pinned_bytes:
            self._budget.release(self.pinned_bytes)
            self.pinned_bytes = 0
            self.pinned = False

    def __del__(self):
        try:
            self.close()
        except Exception:
            pass
