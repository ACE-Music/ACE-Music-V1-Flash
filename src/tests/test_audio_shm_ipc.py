"""Unit and cross-process tests for audio worker latent caching and shared-memory IPC."""

import errno
from io import StringIO
import json
from multiprocessing.shared_memory import SharedMemory
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from threading import Barrier, Thread
import unittest
from unittest.mock import Mock, patch

import numpy as np

import acemusic.backend.audio as audio_mod
from acemusic.backend.audio import _read_shm, _write_shm, audio_handler, serve_requests
from acemusic.options import validate_options
import acemusic.pipeline as pipeline_mod
from acemusic.pipeline import Pipeline, _ShmSlots
from acemusic.process import Worker
from acemusic.session import Session
from acemusic.timeline import CONTEXT, SAMPLES_PER_FRAME, Timeline


_SUBPROCESS_WORKER_SCRIPT = """
import sys
import numpy as np
from acemusic.backend.audio import audio_handler, serve_requests
from acemusic.timeline import SAMPLES_PER_FRAME

mode = sys.argv[1]

class FakeDit:
    def generate(self, tokens, condition, reference, **kwargs):
        n = len(tokens)
        latent = np.zeros((n, 128), dtype=np.float32)
        if len(reference):
            latent[: len(reference)] = reference
        for idx in range(len(reference), n):
            latent[idx, :] = float(tokens[idx] % 17 + 1)
        return latent, {"frames": n, "steps": 1, "seconds": 0.01}

class FakeDecoder:
    def iter_pcm(self, latent, *, start_sample=0):
        total = len(latent) * SAMPLES_PER_FRAME
        pcm = np.repeat(latent[:, :2], SAMPLES_PER_FRAME, axis=0)
        yield pcm[start_sample : min(total, start_sample + 112 * SAMPLES_PER_FRAME)].copy()

    def decode(self, latent, *, start_sample=0):
        pcm = np.repeat(latent[:, :2], SAMPLES_PER_FRAME, axis=0)
        return pcm[start_sample:].copy()

output = sys.stdout
sys.stdout = sys.stderr
dit = FakeDit() if mode in ("both", "dit") else None
decoder = FakeDecoder() if mode in ("both", "decoder") else None
handle = audio_handler(
    dit,
    decoder,
    backend="pytorch",
    to_array=lambda arr: arr,
    to_numpy=lambda arr: np.asarray(arr),
)
serve_requests(output, {"ready": "audio", "backend": "pytorch", "device": "cpu"}, handle)
"""

_UNSUPPORTED_SHM_WORKER_SCRIPT = (
    "import acemusic.backend.audio as audio_mod; audio_mod._SHM_SUPPORTED = False\n" + _SUBPROCESS_WORKER_SCRIPT
)

_DELAYED_READY_WORKER_SCRIPT = """
import json, sys, time

output = sys.stdout
sys.stdout = sys.stderr
time.sleep(0.15)
print(json.dumps({"ready": "audio", "backend": "pytorch", "device": "cpu", "shm_ipc": 1}), file=output, flush=True)
for line in sys.stdin:
    if not line.strip():
        continue
    req = json.loads(line)
    print(json.dumps({"result": {"echo": req.get("ping")}}), file=output, flush=True)
"""

_LEGACY_WORKER_SCRIPT = """
import json, sys
import numpy as np
from acemusic.timeline import SAMPLES_PER_FRAME

output = sys.stdout
sys.stdout = sys.stderr
print(json.dumps({"ready": "audio", "backend": "legacy", "device": "cpu"}), file=output, flush=True)
for line in sys.stdin:
    if not line.strip():
        continue
    req = json.loads(line)
    if "latent" in req:
        lat = np.load(req["latent"], allow_pickle=False)
        pcm = np.repeat(lat[:, :2], SAMPLES_PER_FRAME, axis=0)
        start = req.get("pcm_start", 0)
        if req.get("first_piece"):
            out = pcm[start : start + 112 * SAMPLES_PER_FRAME]
        else:
            out = pcm[start:]
        np.save(req["out"], out, allow_pickle=False)
        res = {"samples": len(out), "seconds": 0.01, "pcm_start": start, "codec_tail": 0, "backend": "legacy"}
    else:
        n = len(req["music_tokens"])
        ref = np.load(req["reference"], allow_pickle=False)
        lat = np.zeros((n, 128), dtype=np.float32)
        if len(ref):
            lat[: len(ref)] = ref
        for idx in range(len(ref), n):
            lat[idx, :] = float(req["music_tokens"][idx] % 17 + 1)
        np.save(req["out"], lat, allow_pickle=False)
        res = {"frames": n, "steps": 1, "seconds": 0.01, "backend": "legacy"}
    print(json.dumps({"result": res}), file=output, flush=True)
"""


def _make_session(root: Path, length: int = 320, *, fixed_window: bool = False) -> Session:
    root.mkdir(parents=True, exist_ok=True)
    session = Session(root, validate_options({"caption": "piano", "fixed_window": fixed_window}))
    session.state = {
        "stage": "music",
        "music_tokens": [i + 1 for i in range(length)],
        "ids": [2001] * length,
        "music_id_range": [2000, 34767],
        "condition": {"caption": "piano"},
    }
    return session


class AudioCacheAndShmTests(unittest.TestCase):
    def test_per_window_cache_id_isolation_and_prompt_release(self):
        latents_seen = []
        decode_count = 0

        class _FakeDit:
            def __init__(self):
                self.value = 1.0

            def generate(self, tokens, condition, reference, **kwargs):
                arr = np.full((2, 12), self.value, dtype=np.float32)
                self.value += 1.0
                return arr, {"frames": 2, "steps": 1, "seconds": 0.01}

        class _FakeDecoder:
            def iter_pcm(self, latent, *, start_sample=0):
                latents_seen.append(("iter", float(latent[0, 0])))
                yield np.full((4, 2), float(latent[0, 0]), dtype=np.float32)

            def decode(self, latent, *, start_sample=0):
                nonlocal decode_count
                decode_count += 1
                latents_seen.append(("decode", float(latent[0, 0])))
                return np.full((8, 2), float(latent[0, 0]), dtype=np.float32)

        dit = _FakeDit()
        handle = audio_handler(
            dit,
            _FakeDecoder(),
            backend="pytorch",
            to_array=lambda arr: arr,
            to_numpy=lambda arr: np.asarray(arr),
        )

        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            slots = _ShmSlots(overlap_bytes=4096, latent_bytes=4096, pcm_bytes=4096)
            try:
                ref_path = str(root / "overlap.npy")
                latent_path = str(root / "window.npy")
                pcm_path = str(root / "decoded.npy")
                np.save(ref_path, np.zeros((1, 12), dtype=np.float32), allow_pickle=False)

                # Generate A on window.npy with cache_id="cid-a"
                dit_a = handle(
                    {
                        "music_tokens": [1, 2],
                        "condition": {"caption": "x"},
                        "seed": 42,
                        "redo": 0,
                        "out": latent_path,
                        "reference": ref_path,
                        "cache_id": "cid-a",
                        "out_shm": {"name": slots.latent.name, "max_bytes": slots.latent.size},
                        "persist_out": False,
                    }
                )
                self.assertFalse(Path(latent_path).exists())
                np.testing.assert_array_equal(slots.read(slots.latent, dit_a), np.full((2, 12), 1.0, np.float32))

                # first_piece hits cid-a and keeps it alive for full decode.
                first_a = handle(
                    {
                        "latent": latent_path,
                        "seed": 42,
                        "out": pcm_path,
                        "cache_id": "cid-a",
                        "first_piece": True,
                        "out_shm": {"name": slots.pcm.name, "max_bytes": slots.pcm.size},
                        "persist_out": False,
                    }
                )
                np.testing.assert_array_equal(slots.read(slots.pcm, first_a), np.full((4, 2), 1.0, np.float32))

                # Full decode hits cid-a and pops it immediately afterward.
                full_a = handle(
                    {
                        "latent": latent_path,
                        "seed": 42,
                        "out": pcm_path,
                        "cache_id": "cid-a",
                        "pcm_start": 0,
                        "out_shm": {"name": slots.pcm.name, "max_bytes": slots.pcm.size},
                        "persist_out": False,
                    }
                )
                np.testing.assert_array_equal(slots.read(slots.pcm, full_a), np.full((8, 2), 1.0, np.float32))

                # Since cid-a was popped on full decode, a subsequent decode on the same path
                # with a different cache_id must read latent_shm (not stale cid-a).
                fresh_b = np.full((2, 12), 9.0, dtype=np.float32)
                b_shm = slots.write(slots.latent, fresh_b)
                full_b = handle(
                    {
                        "latent": latent_path,
                        "latent_shm": b_shm,
                        "seed": 42,
                        "out": pcm_path,
                        "cache_id": "cid-b",
                        "pcm_start": 0,
                        "out_shm": {"name": slots.pcm.name, "max_bytes": slots.pcm.size},
                        "persist_out": False,
                    }
                )
                np.testing.assert_array_equal(slots.read(slots.pcm, full_b), np.full((8, 2), 9.0, np.float32))
                self.assertEqual(latents_seen, [("iter", 1.0), ("decode", 1.0), ("decode", 9.0)])
            finally:
                slots.close()

    def test_cache_not_populated_for_dit_only_or_serialization_failure_and_lru_refreshes_on_first_piece(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            ref_path = str(root / "overlap.npy")
            latent_path = str(root / "window.npy")
            pcm_path = str(root / "decoded.npy")
            np.save(ref_path, np.zeros((1, 12), dtype=np.float32), allow_pickle=False)

            class _Dit:
                def __init__(self, val):
                    self.val = val

                def generate(self, tokens, condition, reference, **kwargs):
                    self.val += 1
                    return np.full((2, 12), float(self.val), dtype=np.float32), {"frames": 2, "steps": 1}

            # 1) DiT-only (decoder=None): cache is never populated; decode wouldn't run anyway.
            dit_only = audio_handler(
                _Dit(0), None, backend="pytorch", to_array=lambda a: a, to_numpy=lambda a: np.asarray(a)
            )
            dit_only(
                {
                    "music_tokens": [1, 2],
                    "condition": {"caption": "x"},
                    "seed": 1,
                    "redo": 0,
                    "out": latent_path,
                    "reference": ref_path,
                    "cache_id": "dit-only",
                }
            )

            # 2) Serialization failure prevents caching.
            class _Dec:
                def iter_pcm(self, latent, *, start_sample=0):
                    yield np.full((4, 2), float(latent[0, 0]), dtype=np.float32)

                def decode(self, latent, *, start_sample=0):
                    return np.full((8, 2), float(latent[0, 0]), dtype=np.float32)

            failing_dit = _Dit(0)
            bad_handle = audio_handler(
                failing_dit,
                _Dec(),
                backend="pytorch",
                to_array=lambda a: a,
                to_numpy=lambda a: (_ for _ in ()).throw(RuntimeError("to_numpy failed")),
            )
            with self.assertRaisesRegex(RuntimeError, "to_numpy failed"):
                bad_handle(
                    {
                        "music_tokens": [1, 2],
                        "condition": {"caption": "x"},
                        "seed": 1,
                        "redo": 0,
                        "out": latent_path,
                        "reference": ref_path,
                        "cache_id": "fail-id",
                    }
                )

            # 3) LRU recency refresh: generate A, B; first_piece A refreshes A; generate C evicts B, keeps A.
            good_dit = _Dit(10)
            good_handle = audio_handler(
                good_dit,
                _Dec(),
                backend="pytorch",
                to_array=lambda a: a,
                to_numpy=lambda a: np.asarray(a),
            )
            for cid in ("a", "b"):
                good_handle(
                    {
                        "music_tokens": [1, 2],
                        "condition": {"caption": "x"},
                        "seed": 1,
                        "redo": 0,
                        "out": latent_path,
                        "reference": ref_path,
                        "cache_id": cid,
                    }
                )
            # Overwrite window.npy with sentinel so any cache miss would read 999 instead of 11.
            np.save(latent_path, np.full((2, 12), 999.0, dtype=np.float32), allow_pickle=False)
            good_handle({"latent": latent_path, "seed": 1, "out": pcm_path, "cache_id": "a", "first_piece": True})
            np.testing.assert_array_equal(np.load(pcm_path, allow_pickle=False), np.full((4, 2), 11.0, np.float32))

            good_handle(
                {
                    "music_tokens": [1, 2],
                    "condition": {"caption": "x"},
                    "seed": 1,
                    "redo": 0,
                    "out": latent_path,
                    "reference": ref_path,
                    "cache_id": "c",
                }
            )
            np.save(latent_path, np.full((2, 12), 999.0, dtype=np.float32), allow_pickle=False)
            # "a" must still be cached (11.0), whereas "b" was evicted (reads 999.0).
            good_handle({"latent": latent_path, "seed": 1, "out": pcm_path, "cache_id": "a", "pcm_start": 0})
            np.testing.assert_array_equal(np.load(pcm_path, allow_pickle=False), np.full((8, 2), 11.0, np.float32))
            good_handle({"latent": latent_path, "seed": 1, "out": pcm_path, "cache_id": "b", "pcm_start": 0})
            np.testing.assert_array_equal(np.load(pcm_path, allow_pickle=False), np.full((8, 2), 999.0, np.float32))

    def test_shm_metadata_validation_and_posix_capability_gating(self):
        with TemporaryDirectory() as tmp:
            slots = _ShmSlots(overlap_bytes=4096, latent_bytes=4096, pcm_bytes=4096)
            try:
                # Reject object dtype on read and write.
                with self.assertRaises(ValueError):
                    _read_shm({"name": slots.latent.name, "shape": [2, 2], "dtype": "object"})
                with self.assertRaises(ValueError):
                    _write_shm({"name": slots.latent.name, "max_bytes": 4096}, np.array([["a"]], dtype=object))
                # Reject oversized mapping even if max_bytes lies, and reject negative/bool dimensions.
                with self.assertRaises(ValueError):
                    _write_shm(
                        {"name": slots.latent.name, "max_bytes": 1024 * 1024},
                        np.zeros((64, 64), dtype=np.float32),
                    )
                with self.assertRaises(ValueError):
                    _read_shm({"name": slots.latent.name, "shape": [64, 64], "dtype": "float32"})
                with self.assertRaises(ValueError):
                    _read_shm({"name": slots.latent.name, "shape": [-1, 2], "dtype": "float32"})
                with self.assertRaises(ValueError):
                    _read_shm({"name": slots.latent.name, "shape": [True, 2], "dtype": "float32"})
            finally:
                slots.close()

        # _SHM_SUPPORTED=False (Python 3.12 POSIX) must not advertise shm_ipc.
        out = StringIO()
        with patch.object(audio_mod, "_SHM_SUPPORTED", False), patch("sys.stdin", StringIO("")):
            serve_requests(out, {"ready": "audio", "backend": "pytorch"}, lambda req: {})
        ready_msg = json.loads(out.getvalue().splitlines()[0])
        self.assertNotIn("shm_ipc", ready_msg)

        out2 = StringIO()
        with patch.object(audio_mod, "_SHM_SUPPORTED", True), patch("sys.stdin", StringIO("")):
            serve_requests(out2, {"ready": "audio", "backend": "pytorch"}, lambda req: {})
        ready_msg2 = json.loads(out2.getvalue().splitlines()[0])
        self.assertEqual(ready_msg2.get("shm_ipc"), 1)

    def test_transactional_shm_slots_and_linux_dev_shm_admission(self):
        before = pipeline_mod._ACTIVE_SHM_BYTES
        created = []
        real_shm = SharedMemory

        def failing_shm(*args, **kwargs):
            if len(created) == 2:
                raise OSError("simulated 3rd segment failure")
            seg = real_shm(*args, **kwargs)
            created.append(seg)
            return seg

        with patch.object(pipeline_mod, "SharedMemory", side_effect=failing_shm):
            with self.assertRaises(OSError):
                _ShmSlots(overlap_bytes=4096, latent_bytes=4096, pcm_bytes=4096)

        self.assertEqual(len(created), 2)
        self.assertEqual(pipeline_mod._ACTIVE_SHM_BYTES, before)
        for seg in created:
            # Segments were closed and unlinked by transactional rollback.
            with self.assertRaises((FileNotFoundError, OSError)):
                reopened = SharedMemory(name=seg.name, create=False)
                reopened.close()

        # Linux /dev/shm capacity admission check with active reservation tracking.
        usage = Mock(free=40 * 1024 * 1024)
        with (
            patch.object(pipeline_mod.sys, "platform", "linux"),
            patch.object(pipeline_mod.shutil, "disk_usage", return_value=usage),
        ):
            # Default slots ~13.5 MiB + 16 MiB headroom = ~29.5 MiB <= 40 MiB -> allowed.
            slots1 = _ShmSlots()
            try:
                self.assertGreater(pipeline_mod._ACTIVE_SHM_BYTES, before)
                # Second slot needs another 13.5 MiB: 40 - 13.5 = 26.5 < 29.5 -> rejected cleanly.
                with self.assertRaises(OSError):
                    _ShmSlots()
            finally:
                slots1.close()
                slots1.close()  # idempotent
            self.assertEqual(pipeline_mod._ACTIVE_SHM_BYTES, before)

        # Linux posix_fallocate reserves backing pages up front and rolls back cleanly on OSError.
        falloc_calls = []

        def fake_fallocate(fd, offset, length):
            falloc_calls.append((fd, offset, length))
            if len(falloc_calls) == 2:
                raise OSError(errno.ENOSPC, "No space left on device")

        tracked_segs = []

        def tracking_shm(*args, **kwargs):
            seg = real_shm(*args, **kwargs)
            tracked_segs.append(seg)
            return seg

        with (
            patch.object(pipeline_mod.sys, "platform", "linux"),
            patch.object(pipeline_mod.shutil, "disk_usage", return_value=Mock(free=128 * 1024 * 1024)),
            patch.object(pipeline_mod.os, "posix_fallocate", side_effect=fake_fallocate, create=True),
            patch.object(pipeline_mod, "SharedMemory", side_effect=tracking_shm),
        ):
            with self.assertRaises(OSError):
                _ShmSlots(overlap_bytes=4096, latent_bytes=4096, pcm_bytes=4096)

        self.assertEqual(len(falloc_calls), 2)
        self.assertEqual(len(tracked_segs), 2)
        self.assertEqual(pipeline_mod._ACTIVE_SHM_BYTES, before)
        for seg in tracked_segs:
            with self.assertRaises((FileNotFoundError, OSError)):
                reopened = SharedMemory(name=seg.name, create=False)
                reopened.close()

    @unittest.skipUnless(audio_mod._SHM_SUPPORTED, "requires supported SHM IPC")
    def test_cross_process_subprocess_shm_pipeline_and_cleanup(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            # 1) Disk baseline
            with patch.dict(os.environ, {"ACEMUSIC_SHM_IPC": "0"}):
                disk_session = _make_session(root / "disk", length=320)
                disk_pipe = Pipeline({}, root / "disk_logs")
                disk_worker = Worker(
                    [sys.executable, "-c", _SUBPROCESS_WORKER_SCRIPT, "both"],
                    root / "disk_logs" / "audio.log",
                    name="audio",
                )
                disk_pipe.workers = {"dit": disk_worker, "decoder": disk_worker}
                try:
                    disk_pipe.render_ready(disk_session, closed=True)
                finally:
                    disk_pipe.close()

            # 2) SHM cross-process worker (shared audio worker)
            with patch.dict(os.environ, {"ACEMUSIC_SHM_IPC": "1"}):
                shm_session = _make_session(root / "shm", length=320)
                shm_pipe = Pipeline({}, root / "shm_logs")
                shm_worker = Worker(
                    [sys.executable, "-c", _SUBPROCESS_WORKER_SCRIPT, "both"],
                    root / "shm_logs" / "audio.log",
                    name="audio",
                )
                shm_pipe.workers = {"dit": shm_worker, "decoder": shm_worker}
                try:
                    shm_worker.wait_ready()
                    self.assertEqual(shm_worker.ready_info.get("shm_ipc"), 1)
                    shm_pipe.render_ready(shm_session, closed=True)
                    slots = getattr(shm_session, "_shm_slots", None)
                    self.assertIsNotNone(slots)
                    slot_names = [slots.overlap.name, slots.latent.name, slots.pcm.name]
                    # Window intermediates were not written to disk.
                    self.assertFalse((shm_session.directory / "window.npy").exists())
                    self.assertFalse((shm_session.directory / "decoded.npy").exists())
                    # Public events must not leak internal SHM transport metadata.
                    for event in shm_session.events:
                        if event.get("event") in ("dit", "decoder"):
                            self.assertNotIn("out_shape", event)
                            self.assertNotIn("out_dtype", event)
                    # PCM matches disk baseline identically.
                    self.assertEqual(shm_session.pcm.read_bytes(), disk_session.pcm.read_bytes())
                finally:
                    # Worker exits first; coordinator remains owner and cleans up segments cleanly.
                    shm_pipe.close()
                    if getattr(shm_session, "_shm_slots", None) is not None:
                        shm_session._shm_slots.close()
                        shm_session._shm_slots = None

                self.assertEqual(pipeline_mod._ACTIVE_SHM_BYTES, 0)
                for name in slot_names:
                    with self.assertRaises((FileNotFoundError, OSError)):
                        seg = SharedMemory(name=name, create=False)
                        seg.close()

            # 3) Separate DiT and Decoder subprocesses over SHM
            with patch.dict(os.environ, {"ACEMUSIC_SHM_IPC": "1"}):
                split_session = _make_session(root / "split", length=320)
                split_pipe = Pipeline({}, root / "split_logs")
                dit_w = Worker(
                    [sys.executable, "-c", _SUBPROCESS_WORKER_SCRIPT, "dit"],
                    root / "split_logs" / "dit.log",
                    name="dit",
                )
                dec_w = Worker(
                    [sys.executable, "-c", _SUBPROCESS_WORKER_SCRIPT, "decoder"],
                    root / "split_logs" / "decoder.log",
                    name="decoder",
                )
                split_pipe.workers = {"dit": dit_w, "decoder": dec_w}
                try:
                    split_pipe.render_ready(split_session, closed=True)
                    self.assertFalse((split_session.directory / "window.npy").exists())
                    self.assertEqual(split_session.pcm.read_bytes(), disk_session.pcm.read_bytes())
                finally:
                    split_pipe.close()
                    if getattr(split_session, "_shm_slots", None) is not None:
                        split_session._shm_slots.close()
                        split_session._shm_slots = None
                self.assertEqual(pipeline_mod._ACTIVE_SHM_BYTES, 0)

    def test_legacy_worker_without_shm_ipc_uses_disk_protocol(self):
        with TemporaryDirectory() as tmp, patch.dict(os.environ, {"ACEMUSIC_SHM_IPC": "1"}):
            root = Path(tmp)
            session = _make_session(root / "legacy", length=200)
            pipe = Pipeline({}, root / "logs")
            worker = Worker(
                [sys.executable, "-c", _LEGACY_WORKER_SCRIPT],
                root / "logs" / "legacy.log",
                name="audio",
            )
            pipe.workers = {"dit": worker, "decoder": worker}
            try:
                pipe.render_ready(session, closed=True)
                self.assertIsNone(getattr(session, "_shm_slots", None))
                self.assertTrue((session.directory / "overlap.npy").exists())
                self.assertTrue((session.directory / "window.npy").exists())
                self.assertTrue((session.directory / "decoded.npy").exists())
                self.assertEqual(session.timeline.committed, 200 * SAMPLES_PER_FRAME)
            finally:
                pipe.close()

    @unittest.skipUnless(audio_mod._SHM_SUPPORTED, "requires supported SHM IPC")
    def test_shm_transport_error_disables_shm_and_falls_back_without_stale_npy(self):
        with TemporaryDirectory() as tmp, patch.dict(os.environ, {"ACEMUSIC_SHM_IPC": "1"}):
            root = Path(tmp)
            session = _make_session(root / "fallback", length=200)
            # Pre-seed stale artifacts that must NEVER be consumed on SHM fallback.
            np.save(session.directory / "window.npy", np.full((200, 128), -999.0, np.float32), allow_pickle=False)
            np.save(
                session.directory / "decoded.npy",
                np.full((200 * SAMPLES_PER_FRAME, 2), -999.0, np.float32),
                allow_pickle=False,
            )

            pipe = Pipeline({}, root / "logs")
            worker = Worker(
                [sys.executable, "-c", _SUBPROCESS_WORKER_SCRIPT, "both"],
                root / "logs" / "audio.log",
                name="audio",
            )
            pipe.workers = {"dit": worker, "decoder": worker}
            try:
                worker.wait_ready()
                # Inject a failure on _ShmSlots.read when reading PCM to force disk fallback
                # after DiT succeeded over SHM with persist_out=False.
                real_read = _ShmSlots.read
                read_calls = {"n": 0}

                def flaky_read(self_slots, shm, reply, **kwargs):
                    read_calls["n"] += 1
                    if shm is self_slots.pcm and read_calls["n"] >= 2:
                        raise OSError("simulated PCM SHM read error")
                    return real_read(self_slots, shm, reply, **kwargs)

                with patch.object(_ShmSlots, "read", flaky_read):
                    pipe.render_ready(session, closed=True)

                self.assertTrue(getattr(session, "_shm_disabled", False))
                self.assertIsNone(getattr(session, "_shm_slots", None))
                self.assertEqual(pipeline_mod._ACTIVE_SHM_BYTES, 0)
                got_pcm = np.frombuffer(session.pcm.read_bytes(), dtype=np.float32).reshape(-1, 2)
                self.assertEqual(len(got_pcm), 200 * SAMPLES_PER_FRAME)
                # Verify fresh tokens (1..200 -> 2..17), NOT stale -999.0!
                self.assertTrue(np.all(got_pcm > 0.0))
            finally:
                pipe.close()
                if getattr(session, "_shm_slots", None) is not None:
                    session._shm_slots.close()
                    session._shm_slots = None

        # Also test DiT-side SHM read failure triggering disk fallback without stale overlap.
        with TemporaryDirectory() as tmp, patch.dict(os.environ, {"ACEMUSIC_SHM_IPC": "1"}):
            root = Path(tmp)
            session = _make_session(root / "dit_fallback", length=200)
            pipe = Pipeline({}, root / "logs")
            worker = Worker(
                [sys.executable, "-c", _SUBPROCESS_WORKER_SCRIPT, "both"],
                root / "logs" / "audio.log",
                name="audio",
            )
            pipe.workers = {"dit": worker, "decoder": worker}
            try:
                worker.wait_ready()
                real_call = pipe.call_audio
                first = {"done": False}

                def flaky_dit(name, request):
                    if name == "dit" and not first["done"] and "reference_shm" in request:
                        first["done"] = True
                        request["reference_shm"]["name"] = "nonexistent-shm-segment-name"
                    return real_call(name, request)

                with patch.object(pipe, "call_audio", side_effect=flaky_dit):
                    pipe.render_ready(session, closed=True)

                self.assertTrue(getattr(session, "_shm_disabled", False))
                self.assertEqual(session.timeline.committed, 200 * SAMPLES_PER_FRAME)
                got_pcm = np.frombuffer(session.pcm.read_bytes(), dtype=np.float32).reshape(-1, 2)
                self.assertTrue(np.all(got_pcm > 0.0))
            finally:
                pipe.close()
                if getattr(session, "_shm_slots", None) is not None:
                    session._shm_slots.close()
                    session._shm_slots = None

    @unittest.skipUnless(audio_mod._SHM_SUPPORTED, "requires supported SHM IPC")
    def test_latent_shm_read_failure_falls_back_without_stale_npy(self):
        # Latent SHM read failure right after DiT unlinks stale window.npy and re-runs DiT over disk.
        with TemporaryDirectory() as tmp, patch.dict(os.environ, {"ACEMUSIC_SHM_IPC": "1"}):
            root = Path(tmp)
            session = _make_session(root / "latent_fail", length=200)
            np.save(session.directory / "window.npy", np.full((200, 128), -999.0, np.float32), allow_pickle=False)
            pipe = Pipeline({}, root / "logs")
            worker = Worker(
                [sys.executable, "-c", _SUBPROCESS_WORKER_SCRIPT, "both"],
                root / "logs" / "audio.log",
                name="audio",
            )
            pipe.workers = {"dit": worker, "decoder": worker}
            try:
                worker.wait_ready()
                real_read = _ShmSlots.read

                def fail_latent_read(self_slots, shm, reply, **kwargs):
                    if shm is self_slots.latent:
                        raise BufferError("simulated latent SHM read failure")
                    return real_read(self_slots, shm, reply, **kwargs)

                with patch.object(_ShmSlots, "read", fail_latent_read):
                    pipe.render_ready(session, closed=True)

                self.assertTrue(getattr(session, "_shm_disabled", False))
                self.assertEqual(pipeline_mod._ACTIVE_SHM_BYTES, 0)
                got_pcm = np.frombuffer(session.pcm.read_bytes(), dtype=np.float32).reshape(-1, 2)
                self.assertEqual(len(got_pcm), 200 * SAMPLES_PER_FRAME)
                self.assertTrue(np.all(got_pcm > 0.0))
            finally:
                pipe.close()
                if getattr(session, "_shm_slots", None) is not None:
                    session._shm_slots.close()
                    session._shm_slots = None

    def test_whole_song_preserves_disk_mode(self):
        # Whole-song mode stays disk-based and never allocates SHM slots.
        with TemporaryDirectory() as tmp, patch.dict(os.environ, {"ACEMUSIC_SHM_IPC": "1"}):
            root = Path(tmp)
            root.mkdir(parents=True, exist_ok=True)
            session = Session(root, validate_options({"caption": "piano", "streaming": False}))
            session.state = {
                "stage": "music",
                "music_tokens": [i + 1 for i in range(100)],
                "ids": [2001] * 100,
                "music_id_range": [2000, 34767],
                "condition": {"caption": "piano"},
            }
            pipe = Pipeline({}, root / "whole_logs")
            worker = Worker(
                [sys.executable, "-c", _SUBPROCESS_WORKER_SCRIPT, "both"],
                root / "whole_logs" / "audio.log",
                name="audio",
            )
            pipe.workers = {"dit": worker, "decoder": worker}
            try:
                pipe.render_ready(session, closed=True)
                self.assertIsNone(getattr(session, "_shm_slots", None))
                self.assertTrue((session.directory / "window.npy").exists())
                self.assertTrue((session.directory / "decoded.npy").exists())
                self.assertEqual(session.timeline.committed, 100 * SAMPLES_PER_FRAME)
            finally:
                pipe.close()

    def test_unsupported_shm_runtime_uses_disk_mode(self):
        with (
            TemporaryDirectory() as tmp,
            patch.dict(os.environ, {"ACEMUSIC_SHM_IPC": "1"}),
            patch.object(pipeline_mod, "_SHM_SUPPORTED", False),
        ):
            root = Path(tmp)
            session = _make_session(root / "unsupported", length=200)
            pipe = Pipeline({}, root / "logs")
            self.assertFalse(pipe.shm_ipc)
            worker = Worker(
                [sys.executable, "-c", _UNSUPPORTED_SHM_WORKER_SCRIPT, "both"],
                root / "logs" / "audio.log",
                name="audio",
            )
            pipe.workers = {"dit": worker, "decoder": worker}
            try:
                worker.wait_ready()
                self.assertNotIn("shm_ipc", worker.ready_info)
                pipe.render_ready(session, closed=True)
                self.assertIsNone(getattr(session, "_shm_slots", None))
                self.assertTrue((session.directory / "overlap.npy").exists())
                self.assertTrue((session.directory / "window.npy").exists())
                self.assertTrue((session.directory / "decoded.npy").exists())
                self.assertEqual(session.timeline.committed, 200 * SAMPLES_PER_FRAME)
            finally:
                pipe.close()

    def test_worker_wait_ready_concurrent_threads_single_handshake(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            worker = Worker(
                [sys.executable, "-c", _DELAYED_READY_WORKER_SCRIPT],
                root / "delayed_audio.log",
                name="audio",
                quiet=True,
            )
            try:
                read_calls = 0
                orig_read = worker.read

                def counted_read():
                    nonlocal read_calls
                    read_calls += 1
                    return orig_read()

                barrier = Barrier(2)
                results = [None, None]
                errors = []

                def run_wait(idx):
                    try:
                        barrier.wait(timeout=5)
                        results[idx] = worker.wait_ready()
                    except Exception as exc:
                        errors.append(exc)

                with patch.object(worker, "read", side_effect=counted_read):
                    t1 = Thread(target=run_wait, args=(0,))
                    t2 = Thread(target=run_wait, args=(1,))
                    t1.start()
                    t2.start()
                    t1.join(timeout=5)
                    t2.join(timeout=5)

                self.assertFalse(t1.is_alive())
                self.assertFalse(t2.is_alive())
                self.assertEqual(errors, [])
                self.assertEqual(read_calls, 1)
                self.assertIsNotNone(worker.ready)
                self.assertIs(results[0], worker.ready)
                self.assertIs(results[1], worker.ready)
                self.assertIs(worker.ready_info, worker.ready)
                with self.assertRaises(AttributeError):
                    worker.ready_info = {}
                self.assertEqual(worker.call({"ping": 42}), {"echo": 42})
            finally:
                worker.close()


if __name__ == "__main__":
    unittest.main()
