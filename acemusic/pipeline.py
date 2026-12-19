"""Run the language model and audio processes for a session, or for several sessions whose
language-model stages are decoded together, and publish each session's ordered events."""

import os
from multiprocessing.shared_memory import SharedMemory
from pathlib import Path
from queue import Queue
import shutil
import sys
from threading import Lock, Thread
from time import perf_counter
from uuid import uuid4

import numpy as np

from .backend.audio import _SHM_ERROR_PREFIX, _SHM_SUPPORTED, _read_shm_buffer, _write_shm_buffer
from .host.logging_setup import get_logger
from .process import Worker
from .session import Session
from .timeline import CODEC_TAIL, CONTEXT, FRAME_RATE, SAMPLE_RATE, SAMPLES_PER_FRAME, WINDOW_FRAMES, Timeline

log = get_logger("pipeline")


def report_music(session, *, finished=False):
    state = session.state or {}
    count = len(state.get("music_tokens") or ())
    if count and not session.timeline.committed:
        seconds = (state.get("condition") or {}).get("duration_seconds") or session.options.get("duration")
        target = int(seconds * FRAME_RATE) if seconds else None
        first = WINDOW_FRAMES if session.timeline.fixed_window else CONTEXT
        session.music_progress(count, target, first, finished=finished)


def rate(tokens: int, seconds: float) -> str:
    """Tokens per second of one sampling pass, as a log fragment."""
    if seconds <= 0:
        return f"{tokens} tokens"
    return f"{tokens} tokens in {seconds:.1f} s ({tokens / seconds:.1f} tok/s)"


def forward_cancel(lm: Worker, session: Session, job_id: str):
    """While the job runs, a cancel of this session reaches the language model over its pipe."""

    def notify():
        try:
            lm.send({"control": "cancel", "job_id": job_id})
        except OSError:
            # The worker has exited, and its job with it.
            pass

    with session.lock:
        session.on_cancel = notify
        if session.cancelled.is_set():
            notify()


_BYTES_PER_FLOAT32 = np.dtype(np.float32).itemsize
_OVERLAP_SLOT_BYTES = max(512 * 1024, CONTEXT * Timeline.latent_dim * _BYTES_PER_FLOAT32)
_LATENT_SLOT_BYTES = max(1024 * 1024, WINDOW_FRAMES * Timeline.latent_dim * _BYTES_PER_FLOAT32)
_PCM_SLOT_BYTES = (
    ((WINDOW_FRAMES * SAMPLES_PER_FRAME * 2 * _BYTES_PER_FLOAT32 + (1024 * 1024 - 1)) // (1024 * 1024)) * 1024 * 1024
)
_LINUX_SHM_HEADROOM_BYTES = 16 * 1024 * 1024
_SHM_RESERVE_LOCK = Lock()
_ACTIVE_SHM_BYTES = 0


def _reserve_shm_bytes(total_bytes: int) -> None:
    global _ACTIVE_SHM_BYTES
    with _SHM_RESERVE_LOCK:
        if sys.platform.startswith("linux"):
            free = shutil.disk_usage("/dev/shm").free
            if free - _ACTIVE_SHM_BYTES < total_bytes + _LINUX_SHM_HEADROOM_BYTES:
                raise OSError(
                    f"insufficient /dev/shm space: free={free}, reserved={_ACTIVE_SHM_BYTES}, need={total_bytes}"
                )
        _ACTIVE_SHM_BYTES += total_bytes


def _release_shm_bytes(total_bytes: int) -> None:
    global _ACTIVE_SHM_BYTES
    with _SHM_RESERVE_LOCK:
        _ACTIVE_SHM_BYTES = max(0, _ACTIVE_SHM_BYTES - total_bytes)


def _worker_supports_shm(worker) -> bool:
    if worker is None:
        return False
    info = getattr(worker, "ready", None)
    if info is None:
        info = getattr(worker, "ready_info", None)
    if info is None:
        wait_ready = getattr(worker, "wait_ready", None)
        if callable(wait_ready):
            returned = wait_ready()
            info = getattr(worker, "ready", None)
            if info is None:
                info = getattr(worker, "ready_info", None)
            if info is None:
                info = returned
    if not isinstance(info, dict):
        return False
    shm_ipc = info.get("shm_ipc", 0)
    return isinstance(shm_ipc, int) and not isinstance(shm_ipc, bool) and shm_ipc >= 1


def _pop_shm_reply(reply: dict) -> dict | None:
    shape = reply.pop("out_shape", None)
    dtype = reply.pop("out_dtype", None)
    if shape is None or dtype is None:
        return None
    return {"out_shape": shape, "out_dtype": dtype}


def _is_shm_transport_error(error: Exception) -> bool:
    return isinstance(error, (OSError, BufferError)) or (
        isinstance(error, RuntimeError) and str(error).startswith(_SHM_ERROR_PREFIX)
    )


class _ShmSlots:
    """Per-session shared-memory buffers for zero-disk-IPC window transfers."""

    def __init__(
        self,
        *,
        overlap_bytes: int = _OVERLAP_SLOT_BYTES,
        latent_bytes: int = _LATENT_SLOT_BYTES,
        pcm_bytes: int = _PCM_SLOT_BYTES,
    ):
        self.overlap: SharedMemory | None = None
        self.latent: SharedMemory | None = None
        self.pcm: SharedMemory | None = None
        self._closed = False
        self._reserved_bytes = 0
        total_bytes = int(overlap_bytes) + int(latent_bytes) + int(pcm_bytes)
        _reserve_shm_bytes(total_bytes)
        self._reserved_bytes = total_bytes
        try:
            for attr, size in (
                ("overlap", int(overlap_bytes)),
                ("latent", int(latent_bytes)),
                ("pcm", int(pcm_bytes)),
            ):
                shm = SharedMemory(create=True, size=size)
                setattr(self, attr, shm)
                if sys.platform.startswith("linux") and hasattr(os, "posix_fallocate"):
                    os.posix_fallocate(shm._fd, 0, size)
        except Exception:
            self.close()
            raise

    def write(self, shm: SharedMemory, array: np.ndarray) -> dict | None:
        written = _write_shm_buffer(shm, array)
        if written is None:
            return None
        shape, dtype = written
        return {"name": shm.name, "shape": shape, "dtype": dtype}

    def read(
        self,
        shm: SharedMemory,
        reply: dict,
        *,
        expected_ndim: int | None = None,
        expected_channels: int | None = None,
    ) -> np.ndarray | None:
        if "out_shape" not in reply or "out_dtype" not in reply:
            return None
        return _read_shm_buffer(
            shm,
            reply["out_shape"],
            reply["out_dtype"],
            expected_ndim=expected_ndim,
            expected_channels=expected_channels,
        )

    def close(self):
        if self._closed:
            return
        self._closed = True
        try:
            for attr in ("overlap", "latent", "pcm"):
                shm = getattr(self, attr)
                if shm is None:
                    continue
                setattr(self, attr, None)
                try:
                    shm.close()
                except FileNotFoundError:
                    pass
                except Exception as error:
                    log.warning("failed to close shared memory {}: {}", getattr(shm, "name", "?"), error)
                try:
                    shm.unlink()
                except FileNotFoundError:
                    pass
                except Exception as error:
                    log.warning("failed to unlink shared memory {}: {}", getattr(shm, "name", "?"), error)
        finally:
            if self._reserved_bytes:
                _release_shm_bytes(self._reserved_bytes)
                self._reserved_bytes = 0


class Pipeline:
    """Run one generation, or a group whose language-model stages decode together, letting the
    language model stream ahead during audio inference."""

    staged = False
    warmup = False

    def __init__(self, commands: dict, logs: Path, *, staged: bool = False, on_load=None, quiet: bool = False):
        logs.mkdir(parents=True, exist_ok=True)
        self.on_load = on_load
        # Unless quiet, model processes copy their diagnostics to this process's stderr too.
        self.quiet = quiet
        self.commands = commands
        self.logs = logs
        self.lm_command = commands.get("lm", [])
        self.lm_log = logs / "lm.log"
        # Only the MLX language model can be reloaded at another weight precision.
        self.can_initialize = "acemusic.backend.mlx.lm" in self.lm_command
        # Staged: the language model writes the whole song and leaves the GPU before the
        # audio models start, for a GPU that cannot hold both. Audio begins after the last
        # music token instead of streaming alongside the language model.
        self.staged = staged
        # Low-VRAM mode (chosen for small GPUs): hold the language model while a window renders,
        # so the two workers do not time-slice the GPU. A large GPU runs both at once.
        self.pause_lm = os.environ.get("ACEMUSIC_LOW_VRAM") == "1"
        self.shm_ipc = (
            _SHM_SUPPORTED
            and os.environ.get("ACEMUSIC_SHM_IPC") == "1"
            and "acemusic.backend.cpp.worker" not in commands.get("audio", [])
        )
        self.workers = {}
        # One audio call at a time: sessions of a group render in their own threads.
        self.audio = Lock()
        log.debug("model processes: {}", {name: " ".join(command) for name, command in commands.items()})
        try:
            if staged:
                log.info("staged mode: the language model runs alone, then the DiT and decoder")
                self.start("lm")
            else:
                self.start("lm", "dit", "decoder")
        except Exception:
            # A later executable can be missing after the first model process was started.
            self.close()
            raise

    def start(self, *names):
        """Start resident processes that are not running yet."""
        for name in names:
            if name not in self.workers and self.commands.get(name):
                log.info("starting the {} worker (loading its models)", name)
                self.workers[name] = Worker(
                    self.commands[name], self.logs / f"{name}.log", on_load=self.on_load, quiet=self.quiet, name=name
                )
        if "dit" in names and "dit" not in self.workers and self.commands.get("audio"):
            # Audio calls are sequential. The language model keeps draining on its own worker.
            log.info("starting the audio worker (DiT and decoder load together)")
            self.workers["dit"] = self.workers["decoder"] = Worker(
                self.commands["audio"], self.logs / "audio.log", on_load=self.on_load, quiet=self.quiet, name="audio"
            )

    def restart_exited(self):
        """Start again a resident process that has exited, for example one the system ended
        when memory ran out, so that one failed song does not fail every song after it."""
        exited = [name for name, worker in self.workers.items() if worker.process.poll() is not None]
        if exited:
            log.warning("model worker(s) {} exited; starting them again", ", ".join(exited))
        for worker in dict.fromkeys(self.workers.pop(name) for name in exited):
            worker.detach()
        self.start(*exited)

    def stop(self, *names):
        """Close resident processes and wait until they have exited."""
        closing = [name for name in names if name in self.workers]
        if closing:
            log.info("stopping the {} worker(s) and unloading their models", ", ".join(closing))
        for worker in dict.fromkeys(self.workers.pop(name) for name in names if name in self.workers):
            worker.close()

    def take_stage(self, stage):
        """Staged mode: hand the device to the language model or to the audio models."""
        if stage == "lm":
            log.info("handing the device to the language model")
            self.stop("dit", "decoder")
            self.start("lm")
        else:
            log.info("language model finished; handing the device to the DiT and decoder")
            self.stop("lm")
            self.start("dit", "decoder")

    def open_lm(self, weight_bits: int) -> Worker:
        """Apply the selection to resident MLX workers and future staged launches."""
        if not self.can_initialize:
            raise ValueError("This service cannot change the model precision")
        os.environ["ACEMUSIC_WEIGHT_BITS"] = str(weight_bits)
        if self.staged:
            self.stop("dit", "decoder")
        elif "acemusic.backend.mlx.worker" in self.commands.get("audio", []):
            # Both names refer to the same worker. Restart it once to drop the old
            # encoder weights and cached conditions before accepting another song.
            audio = self.workers.get("dit")
            if audio is None or (audio.ready or {}).get("text_encoder_bits") != weight_bits:
                self.stop("dit", "decoder")
                self.start("dit", "decoder")
                self.workers["dit"].wait_ready()
        log.info("loading the language model at {}-bit weights", weight_bits)
        return Worker(self.lm_command, self.lm_log, on_load=self.on_load, quiet=self.quiet, name="lm")

    @property
    def max_batch(self):
        """How many new songs the language model can decode together (1: one at a time)."""
        lm = self.workers.get("lm")
        if self.staged or lm is None or not lm.ready:
            return 1
        return int(lm.ready.get("max_batch", 1))

    def call_audio(self, name, request):
        """One request to the DiT or the decoder, never interleaved with another session's."""
        with self.audio:
            return self.workers[name].call({**request, **({"_warmup": True} if self.warmup else {})})

    def prepare_dit_condition(self, condition):
        dit = self.workers["dit"]
        dit.send({"prepare_condition": condition, **({"_warmup": True} if self.warmup else {})})
        return dit

    def render_ready(self, session: Session, closed: bool, *, collect_condition=None):
        """Render windows as soon as their music tokens are available."""
        state = session.state
        if not session.options["music"] or not state.get("condition"):
            return
        timeline = session.timeline
        if not session.options.get("streaming", True) and not len(timeline.latent) and not timeline.retake:
            if closed and state["music_tokens"] and not session.cancelled.is_set():
                self.render_whole(session, collect_condition)
            return
        lm = self.workers.get("lm")
        while not session.cancelled.is_set():
            window = session.timeline.next_window(len(state["music_tokens"]), closed)
            if not window:
                if closed:
                    # A live Retake snapshots both the committed cursor and the PCM under this lock.
                    with session.lock:
                        session.append(*session.timeline.finish())
                return
            if collect_condition is not None:
                collect_condition()
                if session.cancelled.is_set():
                    return
            # On a small GPU the language model's time slices roughly double the DiT and decoder
            # times: a 20.48 s window then takes longer than its playback and the audio gaps.
            # The language model needs only 25 music-token frames per second of music and decodes several
            # times faster alone, so in low-VRAM mode it pauses while any window renders (vLLM keeps
            # the request and its KV cache, so its tokens are unchanged) and catches up in between.
            hold = not closed and self.pause_lm and lm is not None
            if hold:
                lm.send({"control": "pause"})
            try:
                self.render_window(session, window)
            finally:
                if hold:
                    lm.send({"control": "resume"})

    def _can_use_shm(self, session: Session) -> bool:
        if not self.shm_ipc or getattr(session, "_shm_disabled", False):
            return False
        return _worker_supports_shm(self.workers.get("dit")) and _worker_supports_shm(self.workers.get("decoder"))

    def _disable_shm(self, session: Session, reason: Exception | str) -> None:
        log.warning("disabling SHM IPC for session {}: {}", session.id[:8], reason)
        session._shm_disabled = True
        slots = getattr(session, "_shm_slots", None)
        if slots is not None:
            slots.close()
            session._shm_slots = None

    def _ensure_shm_slots(self, session: Session) -> _ShmSlots | None:
        if not self._can_use_shm(session):
            return None
        slots = getattr(session, "_shm_slots", None)
        if slots is None:
            try:
                slots = _ShmSlots()
            except (OSError, BufferError, MemoryError) as error:
                self._disable_shm(session, error)
                return None
            session._shm_slots = slots
        return slots

    def _decode_with_fallback(
        self,
        session: Session,
        shm_slots: _ShmSlots | None,
        build_request,
        materialize_latent,
        pcm_path: str,
    ) -> tuple[dict, np.ndarray, _ShmSlots | None]:
        """Run one decoder request, falling back cleanly to disk on SHM transport errors."""
        if shm_slots is not None:
            try:
                reply = self.call_audio("decoder", build_request(shm_slots))
                pcm_shm = _pop_shm_reply(reply)
                if pcm_shm is not None:
                    pcm_arr = shm_slots.read(shm_slots.pcm, pcm_shm, expected_ndim=2, expected_channels=2)
                else:
                    pcm_arr = np.load(pcm_path, allow_pickle=False)
                return reply, pcm_arr, shm_slots
            except (OSError, BufferError, ValueError, RuntimeError) as error:
                if isinstance(error, RuntimeError) and not _is_shm_transport_error(error):
                    raise
                self._disable_shm(session, error)
                shm_slots = None
                materialize_latent()
        reply = self.call_audio("decoder", build_request(None))
        _pop_shm_reply(reply)
        return reply, np.load(pcm_path, allow_pickle=False), None

    def render_window(self, session: Session, window):
        """Denoise and decode one window, then accept it into the timeline."""
        state = session.state
        work = session.directory
        ref = str(work / "overlap.npy")
        latent = str(work / "window.npy")
        pcm = str(work / "decoded.npy")
        seed = session.options["seed"]
        cache_id = uuid4().hex if self.workers.get("dit") is self.workers.get("decoder") else None
        reference_arr = session.timeline.reference(window)
        shm_slots = self._ensure_shm_slots(session)

        def call_dit(slots: _ShmSlots | None):
            ref_shm = None
            if slots is not None:
                try:
                    ref_shm = slots.write(slots.overlap, reference_arr)
                except (OSError, BufferError, ValueError) as error:
                    self._disable_shm(session, error)
                    slots = None
            if ref_shm is None:
                np.save(ref, reference_arr, allow_pickle=False)
            dit_req = dict(
                music_tokens=state["music_tokens"][window.start : window.end],
                condition=state["condition"],
                seed=seed,
                reference=ref,
                redo=window.redo,
                out=latent,
                sampler=session.options["sampler"],
                steps=session.options.get("steps"),
                cfg_scale=session.options.get("cfg_scale"),
            )
            if cache_id is not None:
                dit_req["cache_id"] = cache_id
            if ref_shm is not None:
                dit_req["reference_shm"] = ref_shm
            if slots is not None:
                dit_req["out_shm"] = {"name": slots.latent.name, "max_bytes": slots.latent.size}
                dit_req["persist_out"] = False
            return self.call_audio("dit", dit_req), slots

        log.debug("DiT window {}-{} ({} frames) starts", window.start, window.end, window.end - window.start)
        latent_arr = None
        try:
            dit, shm_slots = call_dit(shm_slots)
        except (OSError, BufferError, RuntimeError) as error:
            if shm_slots is None or not _is_shm_transport_error(error):
                raise
            self._disable_shm(session, error)
            dit, shm_slots = call_dit(None)
        dit_shm = _pop_shm_reply(dit)
        if dit_shm is not None and shm_slots is not None:
            try:
                latent_arr = shm_slots.read(
                    shm_slots.latent,
                    dit_shm,
                    expected_ndim=2,
                    expected_channels=session.timeline.latent_dim,
                )
            except (OSError, BufferError, ValueError) as error:
                self._disable_shm(session, error)
                Path(latent).unlink(missing_ok=True)
                dit, shm_slots = call_dit(None)
                dit_shm = _pop_shm_reply(dit)
                latent_arr = None

        session.emit("dit", start=window.start, end=window.end, locked=window.locked, redo=window.redo, **dit)
        log.info(
            "DiT window {}-{}: {} frames, {} steps in {:.2f} s ({})",
            window.start,
            window.end,
            dit.get("frames", window.end - window.start),
            dit.get("steps", "?"),
            dit.get("seconds", 0.0),
            dit.get("sampler", session.options["sampler"]),
        )
        if session.cancelled.is_set():
            return
        worker = self.workers["decoder"]
        worker.wait_ready()

        def materialize_latent():
            if latent_arr is not None:
                np.save(latent, latent_arr, allow_pickle=False)
            elif not Path(latent).exists():
                raise FileNotFoundError(f"missing latent for disk fallback: {latent}")

        def build_decode_req(slots: _ShmSlots | None, *, first_piece: bool = False, pcm_start: int | None = None):
            req = dict(latent=latent, seed=seed, out=pcm)
            if cache_id is not None:
                req["cache_id"] = cache_id
            if first_piece:
                req["first_piece"] = True
            if pcm_start is not None:
                req["pcm_start"] = pcm_start
            if slots is not None:
                if dit_shm is not None:
                    req["latent_shm"] = {
                        "name": slots.latent.name,
                        "shape": dit_shm["out_shape"],
                        "dtype": dit_shm["out_dtype"],
                    }
                req["out_shm"] = {"name": slots.pcm.name, "max_bytes": slots.pcm.size}
                req["persist_out"] = False
            return req

        first_seconds = 0.0
        # A retake at zero can have old audio to blend even with no latent overlap.
        if (
            window.start == 0
            and window.overlap == 0
            and window.stable_pcm_end > 0
            and session.timeline.committed == 0
            and not len(session.timeline.pending)
        ):
            # Publish the first packet and its edit data together under the session lock.
            first, prefix, shm_slots = self._decode_with_fallback(
                session,
                shm_slots,
                lambda slots: build_decode_req(slots, first_piece=True),
                materialize_latent,
                pcm,
            )
            first_seconds = first["seconds"]
            prefix = prefix[: window.stable_pcm_end]
            with session.lock:
                if session.cancelled.is_set():
                    return
                frames = len(prefix) // SAMPLES_PER_FRAME
                if latent_arr is None:
                    latent_arr = np.load(latent, allow_pickle=False)
                packet_latent = latent_arr[:frames].copy()
                session.append(0, prefix)
                session.timeline.first_packet_latent = packet_latent
                session.timeline.committed = len(prefix)

        pcm_start = session.timeline.committed - window.start * SAMPLES_PER_FRAME
        decoded, pcm_arr, shm_slots = self._decode_with_fallback(
            session,
            shm_slots,
            lambda slots: build_decode_req(slots, pcm_start=pcm_start),
            materialize_latent,
            pcm,
        )
        decoded["seconds"] += first_seconds
        decoded["first_piece_seconds"] = first_seconds
        # The event keeps its original name: saved songs and the page's timeline read it.
        session.emit("decoder", start=window.start, end=window.end, **decoded)
        log.info(
            "decoder window {}-{}: {} samples in {:.2f} s",
            window.start,
            window.end,
            decoded.get("samples", 0),
            decoded.get("seconds", 0.0),
        )
        if session.cancelled.is_set():
            return
        if latent_arr is None:
            latent_arr = np.load(latent, allow_pickle=False)
        with session.lock:
            session.append(
                *session.timeline.accept(
                    window,
                    latent_arr,
                    pcm_arr,
                    pcm_start=decoded.get("pcm_start", 0),
                    codec_tail=decoded.get("codec_tail", CODEC_TAIL),
                )
            )

    def render_whole(self, session: Session, collect_condition=None):
        """Non-streaming: one DiT pass over every frame of the song, then one decode."""
        if collect_condition is not None:
            collect_condition()
        state, work, seed = session.state, session.directory, session.options["seed"]
        ref, latent, pcm = (str(work / name) for name in ("overlap.npy", "window.npy", "decoded.npy"))
        np.save(ref, np.empty((0, session.timeline.latent_dim), np.float32), allow_pickle=False)
        frames = len(state["music_tokens"])
        log.info("whole-song DiT pass over {} frames starts", frames)
        dit = self.call_audio(
            "dit",
            dict(
                music_tokens=state["music_tokens"],
                condition=state["condition"],
                seed=seed,
                reference=ref,
                redo=0,
                out=latent,
                sampler=session.options["sampler"],
                steps=session.options.get("steps"),
                cfg_scale=session.options.get("cfg_scale"),
                full_context=True,
            ),
        )
        session.emit("dit", start=0, end=frames, locked=0, redo=0, **dit)
        log.info(
            "whole-song DiT: {} frames, {} steps in {:.2f} s",
            dit.get("frames", frames),
            dit.get("steps", "?"),
            dit.get("seconds", 0.0),
        )
        if session.cancelled.is_set():
            return
        worker = self.workers["decoder"]
        worker.wait_ready()
        decoded = self.call_audio("decoder", dict(latent=latent, seed=seed, out=pcm))
        session.emit("decoder", start=0, end=frames, **decoded)
        log.info("whole-song decode: {} samples in {:.2f} s", decoded.get("samples", 0), decoded.get("seconds", 0.0))
        if session.cancelled.is_set():
            return
        with session.lock:
            audio = np.load(pcm)
            session.timeline.latent = np.load(latent).astype(np.float32, copy=False)
            session.timeline.validate_latent()
            session.append(0, audio)
            session.timeline.committed = len(audio)

    def run_group(self, sessions):
        """Several new songs at once. The language model decodes their stages together (its
        events carry the song's index); each song follows them and renders its audio in its own
        thread, exactly as ``run`` does for one song."""
        self.restart_exited()
        lm = self.workers["lm"]
        jobs = [dict(options=s.options, state=s.state, cancel=str(s.cancel), job_id=uuid4().hex) for s in sessions]
        lm.send({"group": jobs})
        for session, job in zip(sessions, jobs):
            forward_cancel(lm, session, job["job_id"])
        queues = [Queue() for _ in sessions]

        def route():
            pending = set(range(len(queues)))
            try:
                while (reply := lm.read()).get("event") != "group_end":
                    if "job" in reply:
                        index = reply.pop("job")
                        if reply.get("event") in ("result", "error"):
                            pending.discard(index)
                        queues[index].put(reply)
                    else:
                        for index in pending:  # an error before any song started
                            queues[index].put(dict(reply))
                        if reply.get("event") == "error":
                            pending.clear()
                # A dropped or unreadable terminal message must not strand a song's consumer.
                for index in pending:
                    queues[index].put(RuntimeError(f"Language model group ended without a result for job {index}"))
            except Exception as error:
                for index in pending:
                    queues[index].put(error)

        reader = Thread(target=route, daemon=True)
        reader.start()
        threads = [
            Thread(target=self.run, args=(session, queue), daemon=True) for session, queue in zip(sessions, queues)
        ]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        reader.join()
        for session in sessions:
            session.on_cancel = None

    def run(self, session: Session, packets=None):
        """Stream events, resume from the saved cursor and finalize the playable tail.

        ``packets`` is given when the song runs in a group (``run_group``): its language-model
        events then come from there instead of a request of its own.
        """
        grouped = packets is not None
        if not grouped:
            self.restart_exited()
        session.status = "running"
        session.emit("status", status="running", seed=session.options["seed"])
        log.info(
            "song {} starts: seed {} | {}",
            session.id[:8],
            session.options["seed"],
            str(session.options.get("caption", ""))[:80],
        )
        sent = grouped
        reader = None
        preparing = None
        error_stage = "ar"

        def prepare(condition):
            nonlocal preparing
            # A staged pipeline has no audio worker until the language model has finished.
            if (
                condition
                and session.options["music"]
                and not session.cancelled.is_set()
                and preparing is None
                and not self.staged
            ):
                session.emit("dit_condition_start")
                if grouped:
                    # Other songs share the audio worker: prepare and collect in one call.
                    started = perf_counter()
                    result = self.call_audio("dit", {"prepare_condition": condition})
                    ready_elapsed = result.pop("finished_at") - session.started
                    waited = perf_counter() - started
                    log.info("DiT condition encoded in {:.2f} s (waited {:.2f} s)", result.get("seconds", 0.0), waited)
                    session.emit("dit_condition", ready_elapsed=ready_elapsed, wait_seconds=waited, **result)
                    return
                preparing = self.prepare_dit_condition(condition)

        def collect_condition():
            nonlocal preparing
            if preparing is None:
                return
            # Drain the prepare reply before this worker accepts a denoise request.
            dit, preparing = preparing, None
            waiting = perf_counter()
            result = dit.receive()
            ready_elapsed = result.pop("finished_at") - session.started
            waited = perf_counter() - waiting
            log.info("DiT condition encoded in {:.2f} s (waited {:.2f} s)", result.get("seconds", 0.0), waited)
            session.emit("dit_condition", ready_elapsed=ready_elapsed, wait_seconds=waited, **result)

        try:
            if not grouped and session.state and session.state.get("lm_complete"):
                if self.staged:
                    self.take_stage("audio")
                self.render_ready(session, closed=True)
                session.status = "paused" if session.cancelled.is_set() else "complete"
                return
            if not grouped:
                if self.staged:
                    self.take_stage("lm")
                lm = self.workers["lm"]
                job_id = uuid4().hex
                lm.send(
                    dict(
                        options=session.options,
                        state=session.state,
                        cancel=str(session.cancel),
                        job_id=job_id,
                        **({"_warmup": True} if self.warmup else {}),
                    )
                )
                forward_cancel(lm, session, job_id)
                # If audio prefetch fails, the error handler still needs a
                # queue to cancel and drain this language-model request.
                packets, reader = lm.stream()
                sent = True
                if session.options["music"] and not self.staged and "dit" in self.workers:
                    # Overlap the encoders' page-ins with the plan stage; their upload follows right after it.
                    error_stage = "audio"
                    self.workers["dit"].call({"prefetch_condition": True})
                    error_stage = "ar"
            if session.state:
                prepare(session.state.get("condition"))
            while True:
                reply = packets.get()
                if isinstance(reply, Exception):
                    sent = False
                    raise reply
                event = reply.pop("event")
                if event == "error":
                    sent = False
                    raise RuntimeError(reply["message"])
                if event == "checkpoint":
                    with session.lock:
                        session.state = reply["state"]
                elif event == "abc_prefix":
                    session.emit("abc", text=reply["text"])
                elif event == "delta":
                    stage = reply["stage"]
                    with session.lock:
                        session.state["ids"].extend(reply["ids"])
                        if stage == "music":
                            session.state["music_tokens"].extend(reply["music_tokens"])
                    if stage == "music":
                        report_music(session)
                        if not session.cancelled.is_set() and not self.staged:
                            error_stage = "audio"
                            self.render_ready(session, closed=False, collect_condition=collect_condition)
                            error_stage = "ar"
                    elif stage == "plan":
                        if "metadata" in reply:
                            session.emit("metadata_preview", metadata=reply["metadata"])
                    else:
                        session.emit(stage, text=reply["text"])
                elif event == "result":
                    sent = False
                    # Audio can still be paused after the language model exits.
                    with session.lock:
                        session.on_cancel = None
                    status = reply["status"]
                    if status == "complete":
                        report_music(session, finished=True)
                        error_stage = "audio"
                        if self.staged and session.options["music"] and not session.cancelled.is_set():
                            session.emit("stage_handoff", stage="audio")
                            self.take_stage("audio")
                        self.render_ready(session, closed=True, collect_condition=collect_condition)
                    session.status = "paused" if session.cancelled.is_set() else status
                    log.info(
                        "language model {} ({} music tokens)",
                        status,
                        len(session.state.get("music_tokens") or ()) if session.state else 0,
                    )
                    break
                else:
                    if event == "stage_end" and "first_music_at" in reply:
                        reply["first_music_elapsed"] = reply.pop("first_music_at") - session.started
                        reply["last_music_elapsed"] = reply.pop("last_music_at") - session.started
                    if event == "lm_progress":
                        seconds = reply.get("seconds") or 0.0
                        if seconds > 0:
                            log.info("{}: {}", reply["stage"], rate(reply.get("tokens", 0), seconds))
                        else:
                            log.info("{}: sampling starts", reply["stage"])
                    elif event == "stage_end":
                        if reply.get("tokens") is None:
                            log.info("{}: {}", reply["stage"], reply.get("reason", "given"))
                        else:
                            log.info(
                                "{} finished ({}): {}",
                                reply["stage"],
                                reply.get("reason", "?"),
                                rate(reply["tokens"], reply.get("seconds") or 0.0),
                            )
                    session.emit(event, **reply)
                    if event == "metadata":
                        error_stage = "audio"
                        meta = reply.get("metadata") or {}
                        log.info(
                            "plan: {} bpm, {}, {}, {} s",
                            meta.get("bpm", "?"),
                            meta.get("keyscale", "?"),
                            meta.get("timesignature", "?"),
                            (reply.get("condition") or {}).get("duration_seconds", "?"),
                        )
                        prepare(reply.get("condition"))
                        error_stage = "ar"
        except Exception as error:
            session.status = "failed"
            log.opt(exception=error).error("song {} failed in {}: {}", session.id[:8], error_stage, error)
            extra = (
                {"stage": getattr(error, "profile_stage", error_stage), "error_type": type(error).__name__}
                if session.options.get("profile_timing")
                else {}
            )
            session.emit("error", message=str(error), **extra)
            if sent:
                session.request_cancel()
                while True:
                    reply = packets.get()
                    if isinstance(reply, Exception) or reply.get("event") in ("error", "result"):
                        break
        finally:
            shm_slots = getattr(session, "_shm_slots", None)
            if shm_slots is not None:
                shm_slots.close()
                session._shm_slots = None
            if reader is not None:
                reader.join()
                session.on_cancel = None
            try:
                collect_condition()
            except Exception as error:
                # Pause or EOS can leave one preparation outstanding without a window.
                session.emit("warning", message=f"DiT condition preparation: {error}")
            # Keep the terminal event and its searchable snapshot visible together.
            with session.lock:
                session.emit("status", status=session.status, samples=session.timeline.committed)
                session.save()
            log.info(
                "song {} {}: {} samples ({:.1f} s of audio)",
                session.id[:8],
                session.status,
                session.timeline.committed,
                session.timeline.committed / SAMPLE_RATE,
            )

    def close(self):
        for worker in dict.fromkeys(self.workers.values()):
            worker.close()
