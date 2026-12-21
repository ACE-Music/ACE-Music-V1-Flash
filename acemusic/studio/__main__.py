"""CLI entrypoint for Studio MXL extraction helper."""

from __future__ import annotations

import base64
import io
import json
import sys
import xml.etree.ElementTree as ET
import zipfile


def _extract_mxl(data_b64: str) -> dict:
    raw = base64.b64decode(data_b64)
    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        rootfile = None
        if "META-INF/container.xml" in zf.namelist():
            container = ET.fromstring(zf.read("META-INF/container.xml"))
            for elem in container.iter():
                if elem.tag.endswith("rootfile") and elem.attrib.get("full-path"):
                    rootfile = elem.attrib["full-path"]
                    break
        if not rootfile:
            xml_names = [n for n in zf.namelist() if n.lower().endswith((".xml", ".musicxml")) and not n.startswith("META-INF/")]
            if not xml_names:
                raise ValueError("MXL archive contains no MusicXML file")
            rootfile = xml_names[0]
        return {"xml": zf.read(rootfile).decode("utf-8", errors="replace")}


def main() -> int:
    if len(sys.argv) < 2:
        sys.stderr.write(json.dumps({"error": "Missing studio operation"}))
        return 2
    op = sys.argv[1]
    payload = json.loads(sys.stdin.read() or "{}")
    try:
        if op == "extract_mxl":
            result = _extract_mxl(payload["data_b64"])
        else:
            raise ValueError(f"Unknown studio op: {op}")
        sys.stdout.write(json.dumps(result, ensure_ascii=False))
        sys.stdout.flush()
        return 0
    except Exception as exc:
        sys.stderr.write(json.dumps({"error": str(exc)}, ensure_ascii=False))
        sys.stderr.flush()
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
