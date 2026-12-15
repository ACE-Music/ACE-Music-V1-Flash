"""Exercise the installed desktop sidecar, CLI and real storage with a model-free worker."""

from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import plistlib
import shutil
import socket
import subprocess
import sys
import time
import urllib.request


ROOT = Path.cwd()
WINDOWS = sys.platform == "win32"
MAC = sys.platform == "darwin"
EXE = "acemusic.exe" if WINDOWS else "acemusic"
INSTALL = ROOT / "src/tools"


def version(binary, expected):
    result = subprocess.check_output([binary, "--version"], text=True, timeout=20)
    print(binary, result.strip(), flush=True)
    assert f"acemusic {expected} " in result, result


def install_cli(folder, prefix, expected):
    glob = "acemusic-*.zip" if WINDOWS else "acemusic-*.tar.gz"
    archive, = folder.glob(glob)
    if WINDOWS:
        cmd = ["pwsh", "-NoProfile", "-File", INSTALL / "install.ps1", "-Archive", archive, "-Prefix", prefix]
    else:
        cmd = ["sh", INSTALL / "install.sh", "--archive", archive, "--prefix", prefix]
    subprocess.run(cmd, check=True, timeout=90)
    version(prefix / EXE, expected)
    return prefix / EXE


def install_desktop(folder, dest, expected):
    if MAC:
        dmg, = folder.glob("*.dmg")
        mount = dest.parent / "volume"
        subprocess.run(["hdiutil", "attach", "-nobrowse", "-readonly", "-mountpoint", mount, dmg], check=True)
        try:
            source, = mount.glob("*.app")
            app = dest / source.name
            # Move the old bundle aside so an upgrade never combines two app trees.
            if app.exists():
                app.rename(dest.parent / "old.app")
            subprocess.run(["ditto", source, app], check=True)
        finally:
            subprocess.run(["hdiutil", "detach", mount], check=True)
        meta = plistlib.loads((app / "Contents/Info.plist").read_bytes())
        assert meta["CFBundleShortVersionString"] == expected
        subprocess.run(["codesign", "-dv", app], check=False)
        desktop = app / "Contents/MacOS" / meta["CFBundleExecutable"]
        sidecar = desktop.parent / EXE
    elif WINDOWS:
        setup, = folder.glob("*.msi" if os.environ.get("MSI") else "*-setup.exe")
        subprocess.run(["pwsh", "-NoProfile", "-Command",
                        "Get-AuthenticodeSignature -FilePath $env:SETUP | Select-Object Status,Path"],
                       env=dict(os.environ, SETUP=str(setup)), check=True)
        # NSIS requires /D last, without quotes. The runner's temp path has no spaces.
        if os.environ.get("MSI"):
            report = dest.parent / f"msi-{expected}.log"
            result = subprocess.run(
                ["msiexec.exe", "/i", setup, "/qn", "/norestart", "/L*v", report, f"INSTALLDIR={dest}"],
                timeout=300,
            )
            if result.returncode not in (0, 3010):
                print(report.read_text(encoding="utf-16", errors="replace")[-2000:])
                result.check_returncode()
            if not (dest / EXE).exists():
                dest = Path(os.environ["ProgramFiles"]) / "ACE Music"
        else:
            subprocess.run([setup, "/S", f"/D={dest}"], check=True, timeout=240)
        sidecar = dest / EXE
        desktop = dest / "acemusic-desktop.exe"
        if not desktop.exists():
            desktop, = [p for p in dest.glob("*.exe") if p.name.lower() not in (EXE, "uninstall.exe")]
    elif os.environ.get("PACKAGE") == "appimage":
        image, = folder.glob("*.AppImage")
        dest.mkdir(exist_ok=True)
        desktop = dest / "ACE-Music.AppImage"
        shutil.copyfile(image, desktop)
        desktop.chmod(0o755)
        extracted = dest / expected
        extracted.mkdir()
        # Inspect the embedded CLI separately from launching the original image.
        subprocess.run([desktop, "--appimage-extract"], cwd=extracted,
                       check=True, stdout=subprocess.DEVNULL)
        sidecar = extracted / "squashfs-root/usr/bin/acemusic"
        if not Path("/dev/fuse").exists():
            os.environ["APPIMAGE_EXTRACT_AND_RUN"] = "1"
            print("Using AppImage extract-and-run mode")
    elif os.environ.get("PACKAGE") == "rpm":
        rpm, = folder.glob("*.rpm")
        # Some hosted runners download the large WebKit dependency slowly.
        subprocess.run(["dnf", "-y", "--setopt=install_weak_deps=False",
                        "--setopt=max_parallel_downloads=15", "install", rpm], check=True, timeout=1020)
        package = subprocess.check_output(["rpm", "-qp", "--qf", "%{NAME}", rpm], text=True).strip()
        installed = subprocess.check_output(["rpm", "-q", "--qf", "%{VERSION}", package], text=True)
        assert installed == expected, installed
        sidecar = Path("/usr/bin/acemusic")
        desktop = Path("/usr/bin/acemusic-desktop")
    else:
        deb, = folder.glob("*.deb")
        subprocess.run(["sudo", "apt-get", "install", "-y", deb], check=True, timeout=300)
        package = subprocess.check_output(["dpkg-deb", "-f", deb, "Package"], text=True).strip()
        installed = subprocess.check_output(["dpkg-query", "-W", "-f=${Version}", package], text=True)
        assert installed.startswith(expected), installed
        files = subprocess.check_output(["dpkg-query", "-L", package], text=True).splitlines()
        sidecar, = [Path(p) for p in files if p.endswith("/acemusic") and Path(p).is_file()]
        desktop, = [Path(p) for p in files if p.endswith("/acemusic-desktop")]
    assert desktop.is_file(), desktop
    version(sidecar, expected)
    return desktop, sidecar


def wait_for(test, seconds=25):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        try:
            if test():
                return
        except OSError:
            pass
        time.sleep(0.2)
    raise RuntimeError("Readiness or session deadline exceeded")


@contextmanager
def service(binary, root, env):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    def api(path, body=None):
        request = urllib.request.Request(
            f"http://127.0.0.1:{port}/api/{path}",
            data=json.dumps(body).encode() if body is not None else None,
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(request, timeout=5) as response:
            return json.load(response)

    cmd = [binary, "serve", "--out", root / "audio", "--models", root / "models", "--port", str(port)]
    proc = subprocess.Popen(cmd, cwd=root, env=env)
    try:
        wait_for(lambda: api("info")["readiness"] == "ready")
        yield api
    finally:
        if proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=20)


def exercise(binary, root, env, snapshot):
    with service(binary, root, env) as api:
        assert api("models/installed")["flash"]
        if snapshot:
            key, events, checkpoint, digest = snapshot
            assert api(f"sessions/{key}/events") == events
            assert any(item["title"] == "Harbor" for item in api("sessions?q=Harbor")["sessions"])
            assert len(api("prompts")["prompts"]) == 1
            assert api("desktop")["close_to_tray"] is True
            assert hashlib.sha256(checkpoint.read_bytes()).digest() == digest
            print("PASS saved events, song title, prompt, desktop setting, checkpoint", flush=True)
        else:
            assert not api("sessions")["sessions"]
            api("desktop", {"close_to_tray": True})
            api("prompts", {"action": "save", "caption": "Ocean", "lyrics": "Wind"})
        key = api("sessions", {"caption": "Ocean", "duration": 0.1})["id"]
        path = f"sessions/{key}"
        wait_for(lambda: api(path)["status"] == "complete")
        api(path + "/song", {"title": "Harbor", "rating": 1})
        event_log = api(path + "/events")
        checkpoint, = (root / "audio/versions" / key).glob("compute-*.npz")
        print("PASS new session and persistence via", binary, flush=True)
        return key, event_log, checkpoint, hashlib.sha256(checkpoint.read_bytes()).digest()


def smoke_desktop(desktop, root, env):
    """Detect packaging/startup failures. No claim about interaction or model readiness."""
    if "APPIMAGE_EXTRACT_AND_RUN" in os.environ:
        env["APPIMAGE_EXTRACT_AND_RUN"] = "1"
    process = subprocess.Popen([desktop], cwd=root, env=env)
    try:
        time.sleep(8)
        assert process.poll() is None, f"Desktop exited with {process.returncode}"
        print("PASS desktop process alive after eight seconds", flush=True)
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


def main():
    root = Path(os.environ["RUNNER_TEMP"]) / "flash-case"
    root.mkdir()
    peer = root / "acemusic"
    peer.mkdir()
    (peer / "__init__.py").touch()
    # The Windows supervisor sends a notification before the request loop.
    # Read it in the disposable runner only, then use the original fixture unchanged.
    fixture = ROOT / "src/tests/cli/fake_engine.py"
    (peer / "engine.py").write_text(
        "import json, runpy, sys\n"
        "if sys.platform == 'win32':\n"
        "    assert json.loads(sys.stdin.readline())['op'] == 'supervised'\n"
        f"runpy.run_path({str(fixture)!r}, run_name='__main__')\n",
        encoding="utf-8",
    )
    env = dict(os.environ, ACEMUSIC_PYTHON=sys.executable, PYTHONPATH=str(root),
               ACEMUSIC_RUNTIME_DIR=str(root / "runtime"), XDG_CONFIG_HOME=str(root / "config"),
               ACEMUSIC_UV=str(root / "offline-uv"))
    for part in ("lm", "dit", "decoder", "drafter"):
        config = root / "models" / part / "config.json"
        config.parent.mkdir(parents=True)
        config.write_text("{}")
    snapshot = None
    versions = [("candidate", "0.2.1")]
    if sys.argv[1] == "upgrade":
        versions.insert(0, ("baseline", "0.2.0"))
    for folder, expected in versions:
        files = ROOT / folder
        cli = install_cli(files, root / "CLI Tools", expected)
        desktop, sidecar = install_desktop(files, root / "Desktop", expected)
        print("Desktop executable", desktop, flush=True)
        snapshot = exercise(sidecar, root, env, snapshot)
        smoke_desktop(desktop, root, env)
    exercise(cli, root, env, snapshot)
    print("PASS", sys.platform, sys.argv[1], "with a simulated model engine")


if __name__ == "__main__":
    main()
