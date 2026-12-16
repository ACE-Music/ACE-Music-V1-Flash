"""Build the CLI sidecar and Tauri installers from the same checkout.

Developer prerequisites: Rust, the platform's Tauri build dependencies, and
`cargo install tauri-cli --version '^2' --locked`. End users need none of these.
"""

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[2]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", help="Rust target triple; defaults to the build host")
    parser.add_argument("--debug", action="store_true")
    parser.add_argument("--no-bundle", action="store_true", help="Compile only, without installers")
    parser.add_argument("--cli-binary", type=Path, help="Stage an existing CLI built for this target")
    parser.add_argument("--stage-only", action="store_true", help="Prepare the CLI for desktop tests")
    parser.add_argument("--bundles", help="Comma-separated Tauri formats, e.g. dmg or deb,rpm")
    parser.add_argument("--online-webview", action="store_true", help="Download missing WebView2 on Windows")
    parser.add_argument("--windows-sign-command", help="Command that signs the file given as %%1 (Windows)")
    parser.add_argument("--audiocpp-dir", type=Path, help="Bundle a verified pinned Apple silicon audio.cpp build")
    args = parser.parse_args()
    target = args.target or subprocess.check_output(["rustc", "--print", "host-tuple"], text=True).strip()
    suffix = ".exe" if "windows" in target else ""
    binary = args.cli_binary
    if binary is None:
        profile = "debug" if args.debug else "release"
        command = ["cargo", "build", "--locked", "-p", "acemusic", "--target", target]
        if not args.debug:
            command.append("--release")
        subprocess.run(command, cwd=ROOT, check=True)
        metadata = json.loads(
            subprocess.check_output(["cargo", "metadata", "--format-version", "1", "--no-deps"], cwd=ROOT, text=True)
        )
        binary = Path(metadata["target_directory"]) / target / profile / f"acemusic{suffix}"
    sidecar = ROOT / "src/desktop/src-tauri/binaries" / f"acemusic-{target}{suffix}"
    sidecar.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(binary, sidecar)
    if args.stage_only:
        return
    command = ["cargo", "tauri", "build", "--target", target]
    if args.debug:
        command.append("--debug")
    if args.no_bundle:
        command.append("--no-bundle")
    config = {}
    if args.audiocpp_dir:
        package = args.audiocpp_dir.resolve()
        metadata = json.loads((package / "build.json").read_text())
        if (target != "aarch64-apple-darwin" or metadata["backend"] != "metal"
                or metadata["revision"] != "97ec89001d49c9b51e4f15d659e5175195c04af7"):
            parser.error("Expected the pinned Metal build for Apple silicon")
        families = set(metadata["families"].split(","))
        if not {"ace_music", "supertonic", "moss_soundeffect"} <= families:
            parser.error("Missing an audio.cpp Setup model family")
        # Tauri signs each executable inside the app before sealing its resources.
        shutil.copy2(package / "audiocpp_server", sidecar.with_name(f"audiocpp_server-{target}"))
        resources = {}
        for item in ["build.json", "LICENSE.audio.cpp", *(f"model_specs/{f}.json" for f in sorted(families))]:
            if not (package / item).is_file():
                parser.error(f"Missing audio.cpp resource {item}")
            resources[str(package / item)] = f"audiocpp/{item}"
        config["bundle"] = {
            "externalBin": ["binaries/acemusic", "binaries/audiocpp_server"],
            "resources": resources,
        }
    bundles = args.bundles
    if os.environ.get("TAURI_SIGNING_PRIVATE_KEY"):
        # With the updater's signing key, each installer gets a .sig file and macOS an
        # .app.tar.gz, which write_update_manifest.py lists in the release's latest.json.
        # Without it (forks, pull requests) the installers are built as before.
        config.setdefault("bundle", {})["createUpdaterArtifacts"] = True
        if "apple-darwin" in target and bundles and "app" not in bundles.split(","):
            # macOS updates replace the .app, so it is archived beside the .dmg.
            bundles = "app," + bundles
    if args.debug:
        # A debug client may read a test manifest from http://localhost (ACEMUSIC_UPDATE_URL).
        config["plugins"] = {"updater": {"dangerousInsecureTransportProtocol": True}}
    if bundles:
        command.extend(["--bundles", bundles])
    windows = {}
    if args.online_webview:
        # Only the CI trial installer overrides the offline distribution default.
        windows["webviewInstallMode"] = {"type": "downloadBootstrapper"}
    if args.windows_sign_command:
        # Tauri runs this for the application, the sidecar and each installer.
        windows["signCommand"] = args.windows_sign_command
    if windows:
        config.setdefault("bundle", {})["windows"] = windows
    if config:
        command.extend(["--config", json.dumps(config)])
    # Pass Cargo's lock requirement through the Tauri CLI to its build invocation.
    command.extend(["--", "--locked"])
    subprocess.run(command, cwd=ROOT / "src/desktop", check=True)


if __name__ == "__main__":
    main()
