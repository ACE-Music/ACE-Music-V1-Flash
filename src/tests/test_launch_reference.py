"""With what the service starts each music model, compared with what was recorded.

The real program runs with stand-ins for everything around it: the graphics card, the weights
(empty files of the right size) and the model program, which writes down its arguments and its
environment. So the code that decides on them can be built anew behind it. The harness may follow
the code; the recorded files may not, unless something changes on purpose, and then the commit
says why. Linux and macOS have a file each, as they run the models in different programs.

Run after `cargo build --locked`. Write this system's file anew with
    PYTHONPATH=src python -m tests.test_launch_reference --write
"""

from concurrent.futures import ThreadPoolExecutor
import itertools
import json
import os
from pathlib import Path
import platform
import re
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parents[2]
BINARY = ROOT / "target/debug/acemusic"
MAC = sys.platform == "darwin"
RECORDED = Path(__file__).parent / "reference" / f"launch-{'macos' if MAC else 'linux'}.json"

# Python runs this at its start. What it checks of an environment is there, and the model program
# notes how it was started and then does what cli/fake_engine.py does.
ENGINE = f"""import json, os, runpy, sys
if sys.orig_argv[1:2] == ["-c"]:
    os._exit(0)
if "acemusic.engine" in sys.orig_argv:
    sys.argv = sys.orig_argv[sys.orig_argv.index("acemusic.engine"):]
    names = [name for name in os.environ if name.startswith(("ACEMUSIC_", "CUDA_", "VLLM_"))]
    line = json.dumps(dict(arguments=sys.argv[1:], environment={{name: os.environ[name] for name in sorted(names)}}))
    with open(os.environ["STARTS"], "a") as starts:
        starts.write(line + "\\n")
    runpy.run_path({str(ROOT / "src/tests/cli/fake_engine.py")!r}, run_name="__main__")
    raise SystemExit
"""

GIB = 2**30
# Below the ports a system gives to outgoing connections, of which this opens thousands.
PORTS = itertools.count(20000 + os.getpid() % 10000)
# As nvidia-smi writes them: index, name, memory, free, driver, UUID, and where the driver knows it
# the compute capability and the place on the bus.
GTX_1050 = "0, NVIDIA GeForce GTX 1050, 2048, 1900, 580.10, GPU-00000000-0000-4000-8000-000000001050, 6.1, 00000000:01:00.0"
RTX_2060 = "0, NVIDIA GeForce RTX 2060, 6144, 5900, 580.10, GPU-00000000-0000-4000-8000-000000002060"
RTX_4060 = "0, NVIDIA GeForce RTX 4060, 8188, 7900, 580.10, GPU-00000000-0000-4000-8000-000000004060"
RTX_3060 = "0, NVIDIA GeForce RTX 3060, 12288, 12000, 580.10, GPU-00000000-0000-4000-8000-000000003060"
RTX_4090 = "0, NVIDIA GeForce RTX 4090, 24564, 24000, 580.10, GPU-00000000-0000-4000-8000-000000004090"
V100 = "1, Tesla V100-SXM2-32GB, 32768, 32000, 580.10, GPU-00000000-0000-4000-8000-000000000100, 7.0, 00000000:65:00.0"
CARDS = {
    "RTX 2060 6 GB": [RTX_2060],
    "RTX 4060 8 GB": [RTX_4060],
    "RTX 3060 12 GB": [RTX_3060],
    "RTX 4090 24 GB": [RTX_4090],
    "RTX 3060 and RTX 4090": [RTX_3060, RTX_4090.replace("0", "1", 1)],
    "GTX 1050 and Tesla V100": [GTX_1050, V100],
    # A driver that does not tell the UUID.
    "RTX 3060 and RTX 4090, older driver": [RTX_3060.rsplit(",", 1)[0], RTX_4090.replace("0", "1", 1).rsplit(",", 1)[0]],
    "no card": [],
}
CHIPS = {"M1 8 GB": 8, "M2 16 GB": 16, "M1 Max 32 GB": 32, "M4 Pro 24 GB": 24, "M4 Max 64 GB": 64}
COMPUTERS = CHIPS if MAC else CARDS
TWO = "GTX 1050 and Tesla V100"
USUAL = "M4 Max 64 GB" if MAC else "RTX 4090 24 GB"

STEP = dict(model="ace-step-1.5", step_lm="4B", step_dit="xl-sft", step_vae="official")
SMALL_STEP = dict(model="ace-step-1.5", step_lm="0.6B", step_dit="turbo", step_vae="scragvae")
SAVED = {
    "flash": {},
    "flash by hand": dict(mode="manual", precision="int8", staged=True, with_drafter=False, kv_cache_memory_bytes=GIB),
    "flash without tuning": dict(mode="off"),
    "ace-step-1.5": STEP,
    "ace-step-1.5 small": SMALL_STEP,
    "ace-step-1.0": dict(model="ace-step-1.0"),
    "yue2": dict(model="yue2"),
    "audiocpp": dict(model="audiocpp", audiocpp="tunes"),
    "acemusic-api": dict(model="acemusic-api", api_model="acemusic1.1-preview"),
}
MODELS = [name for name in SAVED if " " not in name]
LORA = dict(lora="{root}/warm.safetensors", lora_scale=0.75)
FLAGS = {
    "precision": ["--precision", "int8"],
    "bits": ["--bits", "8"],
    "turns": ["--staged"],
    "depth": ["--loop-depth", "3"],
    "MLX": ["--backend", "mlx"],
    "PyTorch": ["--backend", "pytorch"],
    "vLLM": ["--lm-backend", "vllm"],
    "Transformers": ["--lm-backend", "transformers"],
    "cache": ["--kv-cache-memory-bytes", str(GIB)],
    "share": ["--gpu-memory-utilization", "0.5"],
    "device": ["--audio-device", "cpu"],
    "adapter": ["--lora", "{root}/warm.safetensors", "--lora-scale", "0.5"],
    "second adapter": ["--dit-lora", "{root}/warm.safetensors"],
    "flash": ["--model", "flash"],
    "yue2": ["--model", "yue2"],
    "step": ["--step-dit", "turbo"],
    "api": ["--model", "acemusic-api"],
}
# What a service with Flash is asked to change to.
SWITCHES = {
    **{name: SAVED[name] for name in MODELS if name != "flash"},
    "adapter": LORA,
    "two adapters": {**LORA, "dit_lora": "{root}/warm.safetensors"},
    "adapter of ace-step-1.5": {**STEP, **LORA},
    "second adapter of yue2": dict(model="yue2", dit_lora="{root}/warm.safetensors"),
    "adapter of audiocpp": {**SAVED["audiocpp"], **LORA},
    "adapter of acemusic-api": {**SAVED["acemusic-api"], **LORA},
    "strength without adapter": dict(lora_scale=1),
    "too strong": {**LORA, "lora_scale": 3},
    "unknown model": dict(model="next"),
    "unknown recipe": {**STEP, "step_dit": "huge"},
    "audiocpp without name": dict(model="audiocpp"),
    "audiocpp that is not here": dict(model="audiocpp", audiocpp="nothing"),
}
FULL = "torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 722.00 MiB."


def cases():
    """Every start by what it is called: the computer, the saved choices, the flags and what goes wrong."""
    for computer in COMPUTERS:
        for name, launch in SAVED.items():
            yield f"{computer} · {name}", dict(computer=computer, launch=launch)
        # The width on a Mac is chosen on the page and kept beside the launch options.
        yield f"{computer} · flash in 8 bits", dict(computer=computer, launch={}, settings=dict(mlx_bits=8))
    for name in MODELS:
        for flag, flags in FLAGS.items():
            yield f"{name} · --{flag}", dict(launch=SAVED[name], flags=flags)
        yield f"{name} · with a saved adapter", dict(launch={**SAVED[name], **LORA})
        yield f"{name} · without weights", dict(launch=SAVED[name], installed=False)
        yield f"{name} · does not fit", dict(launch=SAVED[name], failures=5)
    for name, launch in SWITCHES.items():
        yield f"to {name}", dict(launch={}, switch=launch)
    if not MAC:
        for name in ("flash", "flash without tuning", "ace-step-1.5", "audiocpp", "acemusic-api"):
            card = dict(gpu="GPU-00000000-0000-4000-8000-000000001050")
            yield f"{TWO} · {name} on the chosen card", dict(computer=TWO, launch=SAVED[name], settings=card)
        yield f"{TWO} · a card that is gone", dict(computer=TWO, launch={}, settings=dict(gpu="GPU-00000000-0000-4000-8000-000000009999"))
        yield f"{TWO} · to the other card", dict(computer=TWO, launch={}, switch={}, card=0)
        yield f"{TWO} · to a card that is not there", dict(computer=TWO, launch={}, switch={}, card=2)


class Start:
    """One service in a folder of its own."""

    def __init__(self, shared, *, launch, computer=USUAL, flags=(), installed=True, failures=0, switch=None, card=None, settings=None):
        self.shared, self.launch, self.computer, self.flags = shared, launch, computer, flags
        self.settings = settings or {}
        self.more = {} if card is None else dict(gpu=card)
        self.installed, self.failures, self.switch = installed, failures, switch

    def run(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
            self.root = Path(folder).resolve()
            self.prepare()
            log = (self.root / "service.log").open("wb")
            flags = [flag.replace("{root}", str(self.root)) for flag in self.flags]
            models = self.shared / ("models" if self.installed else "empty")
            self.service = subprocess.Popen(
                [str(BINARY), "serve", "--out", str(self.root / "audio"), "--port", str(self.port), "--models", str(models), *flags],
                env=self.env, cwd=self.root, stdout=log, stderr=log,
            )
            try:
                return self.told()
            finally:
                self.end()
                log.close()

    def prepare(self):
        for self.port in PORTS:
            with socket.socket() as free:
                if free.connect_ex(("127.0.0.1", self.port)):
                    break
        config = self.root / "config/acemusic"
        for place in (config, self.root / "engine", self.root / "tools"):
            place.mkdir(parents=True)
        (self.root / "engine/sitecustomize.py").write_text(ENGINE, encoding="utf-8")
        (self.root / "warm.safetensors").touch()
        config.joinpath("settings.json").write_text(json.dumps(dict(self.settings, launch=self.placed(self.launch))), encoding="utf-8")
        config.joinpath("keys.json").write_text('{"acemusic": "a key"}', encoding="utf-8")
        if self.failures:
            (self.root / "warmup-failures.json").write_text(json.dumps([dict(cause=FULL)] * self.failures))
        if MAC:
            chip = self.computer.rsplit(" ", 2)[0]
            self.tool("sysctl", f'case "$2" in hw.memsize) echo {CHIPS[self.computer] * GIB};; *) echo "Apple {chip}";; esac')
        else:
            # Without a card the real program may still be installed.
            lines = "\n".join(CARDS[self.computer])
            self.tool("nvidia-smi", f"cat <<'END'\n{lines}\nEND" if lines else "exit 1")
        kept = {name: value for name, value in os.environ.items() if not name.startswith(("ACEMUSIC_", "ACE_", "CUDA_", "VLLM_", "HF_"))}
        self.env = dict(
            kept,
            PATH=os.pathsep.join([str(self.root / "tools"), kept["PATH"]]),
            PYTHONPATH=os.pathsep.join([str(self.root / "engine"), str(ROOT)]),
            STARTS=str(self.root / "starts.jsonl"),
            ACEMUSIC_PYTHON=sys.executable,
            ACEMUSIC_RUNTIME_DIR=str(self.root / "runtime"),
            ACEMUSIC_UV=str(self.root / "no-uv"),
            ACEMUSIC_AUDIOCPP_SERVER=str(self.shared / "audiocpp_server"),
            XDG_CONFIG_HOME=str(self.root / "config"),
            HOME=str(self.root),
        )

    def tool(self, name, script):
        path = self.root / "tools" / name
        path.write_text(f"#!/bin/sh\n{script}\n")
        path.chmod(0o755)

    def placed(self, launch):
        return {name: value.replace("{root}", str(self.root)) if isinstance(value, str) else value for name, value in launch.items()}

    def call(self, path, data=None):
        body = None if data is None else json.dumps(data).encode()
        request = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", body, {"Content-Type": "application/json"})
        with urllib.request.urlopen(request, timeout=10) as reply:
            return json.load(reply)

    def starts(self):
        path = Path(self.env["STARTS"])
        return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []

    def settled(self, least):
        """The state of the service once the model program of start ``least`` is ready or has failed for good."""
        until = time.monotonic() + 60
        while time.monotonic() < until and self.service.poll() is None:
            try:
                info = self.call("/api/info")
                if info["readiness"] in ("ready", "failed") and len(self.starts()) >= least:
                    return info
            except (OSError, ValueError):
                pass
            time.sleep(0.03)
        if self.service.poll() is None:
            raise TimeoutError((self.root / "service.log").read_text())

    def told(self):
        """What the program was started with, or why it was not."""
        info = self.settled(1)
        if info is None:
            return dict(refused=self.plain((self.root / "service.log").read_text().strip().splitlines()[-1]))
        result = {}
        if self.switch is not None:
            try:
                self.call("/api/settings", dict(models=str(self.shared / "models"), audio=str(self.root / "audio"), launch=self.placed(self.switch), **self.more))
            except urllib.error.HTTPError as error:
                with error:
                    return dict(refused=self.plain(json.load(error)))
            self.settled(2)
            saved = json.loads((self.root / "config/acemusic/settings.json").read_text())
            result["saved"] = self.plain(saved["launch"])
        report = self.call("/api/launch")
        if info["readiness"] == "failed":
            result["failed"] = True
        for name in ("hardware", "recommended", "log", "saved"):
            report.pop(name, None)
        starts = [self.plain(self.start(one)) for one in self.starts()]
        return dict(result, start=starts[-1], report=self.plain(report), **(dict(before=starts[:-1]) if self.failures else {}))

    def start(self, one):
        """The line of a start without what the harness and every start have."""
        arguments, environment = one["arguments"], one["environment"]
        for name in ("--out", "--models"):
            at = arguments.index(name)
            del arguments[at : at + 2]
        for name in ("ACEMUSIC_SUPERVISOR_PID", "ACEMUSIC_PYTHON", "ACEMUSIC_RUNTIME_DIR", "ACEMUSIC_UV"):
            environment.pop(name, None)
        return [" ".join(arguments), *(f"{name}={value}" for name, value in environment.items())]

    def plain(self, value):
        if isinstance(value, dict):
            return {name: self.plain(one) for name, one in value.items()}
        if isinstance(value, list):
            return [self.plain(one) for one in value]
        if not isinstance(value, str):
            return value
        for path, name in ((self.root, "ROOT"), (self.shared, "SHARED")):
            value = value.replace(str(path), name)
        return re.sub(r"\x1b\[[0-9;]*m", "", value)

    def end(self):
        if self.service.poll() is None:
            self.service.terminate()
            try:
                self.service.wait(timeout=10)
            except subprocess.TimeoutExpired:
                self.service.kill()
                self.service.wait()


def weights(shared):
    """Files that look like every model to a check of names and sizes. They take no room on the disk."""
    models = shared / "models"
    for component in json.loads((ROOT / "acemusic/data/addons.json").read_text()):
        for item in component["files"]:
            path = models / component["directory"] / item["path"]
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("wb") as stream:
                stream.truncate(item["size"])
    for folder in ("lm", "lm-int8", "lm-int4", "lm-mlx-8bit", "lm-mlx-4bit", "dit", "decoder", "drafter"):
        (models / folder).mkdir(parents=True, exist_ok=True)
        (models / folder / "config.json").write_text("{}")
        (models / folder / "model.safetensors").touch()
    (models / "audio.cpp").mkdir()
    (models / "audio.cpp/tunes.gguf").touch()
    (models / "audio.cpp/tunes.json").write_text(json.dumps(dict(family="heartmula", path="tunes.gguf", backend="cpu")))
    (shared / "empty").mkdir()
    (shared / "audiocpp_server").touch()
    (shared / "audiocpp_server").chmod(0o755)


def found(names=None):
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        shared = Path(folder).resolve()
        weights(shared)
        chosen = {name: case for name, case in cases() if names is None or name in names}
        with ThreadPoolExecutor(max_workers=6) as pool:
            return dict(zip(chosen, pool.map(lambda case: Start(shared, **case).run(), chosen.values())))


@unittest.skipUnless((sys.platform, platform.machine()) in {("darwin", "arm64"), ("linux", "x86_64")}, "not recorded")
@unittest.skipUnless(BINARY.exists(), "run cargo build --locked first")
class LaunchReferenceTest(unittest.TestCase):
    maxDiff = 4000

    def test_every_model_starts_as_recorded(self):
        expected = json.loads(RECORDED.read_text(encoding="utf-8"))
        starts = found()
        self.assertEqual(list(starts), list(expected))
        for name, one in expected.items():
            with self.subTest(name):
                self.assertEqual(starts[name], one)


if __name__ == "__main__":
    if "--write" in sys.argv:
        # A line for each start, so that a change of one is a change of one line.
        rows = ",\n".join(f" {json.dumps(name, ensure_ascii=False)}: {json.dumps(one, ensure_ascii=False)}" for name, one in found().items())
        RECORDED.write_text(f"{{\n{rows}\n}}\n", encoding="utf-8")
    else:
        unittest.main()
