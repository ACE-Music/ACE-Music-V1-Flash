// MIDI / MusicXML / MXL score import bridge.
import { api } from "/core.js";
import { parseMidiToAbc, parseMusicXmlToAbc } from "/score-import.js";

window.studioImportScoreFile = async (file) => {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".mid") || lower.endsWith(".midi")) {
    return parseMidiToAbc(await file.arrayBuffer(), file.name);
  }
  if (lower.endsWith(".mxl")) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const res = await api("/api/studio/extract-mxl", { method: "POST", json: { data_b64: btoa(bin) } });
    return parseMusicXmlToAbc(res.xml, file.name);
  }
  return parseMusicXmlToAbc(await file.text(), file.name);
};
