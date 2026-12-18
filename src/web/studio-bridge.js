// Native Studio bindings: synced scrolling lyrics, 5-stem mixer, inline AI writing, and tools.
import { api, toast, showError, triggerDownload } from "/core.js";
import { t } from "/i18n.js";
import { parseMidiToAbc, parseMusicXmlToAbc, midiPitchToAbc } from "/score-import.js";
const $ = (id) => document.getElementById(id);

// ============================================================================
// 2. Native Score Import (MIDI / MusicXML / MXL)
// ============================================================================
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


loadAiProfiles();

// ============================================================================
// 8. Static Dialogs: Audio Input (Mic/MIDI), Mashup
// ============================================================================
document.querySelectorAll(".studio-dlg-close").forEach((btn) => {
  btn.addEventListener("click", () => btn.closest("dialog")?.close());
});

function initLedMeter(el, rows = 8) {
  if (!el || el.childElementCount) return;
  for (let i = 0; i < rows * 2; i++) {
    const cell = document.createElement("span");
    cell.className = "led-cell";
    el.appendChild(cell);
  }
}

function updateLedMeter(el, level01) {
  if (!el) return;
  initLedMeter(el);
  const cells = el.children;
  const rows = Math.floor(cells.length / 2);
  const lit = Math.round(Math.max(0, Math.min(1, level01)) * rows);
  for (let r = 0; r < rows; r++) {
    const fromBottom = rows - 1 - r;
    const on = fromBottom < lit;
    const peak = on && fromBottom >= rows - 2;
    for (let c = 0; c < 2; c++) {
      const cell = cells[r * 2 + c];
      cell.classList.toggle("on", on && !peak);
      cell.classList.toggle("peak", peak);
    }
  }
}

// --- Studio Microphone Recorder (1:1 ACE-Music) ---
const recState = {
  recorder: null, stream: null, chunks: [], blob: null, timer: null, startedAt: 0,
  audioCtx: null, analyser: null, monitorGain: null, monitorOn: false, rafId: null,
};

function stopRecorderStream() {
  if (recState.timer) { clearInterval(recState.timer); recState.timer = null; }
  if (recState.rafId) { cancelAnimationFrame(recState.rafId); recState.rafId = null; }
  if (recState.stream) { recState.stream.getTracks().forEach((tr) => tr.stop()); recState.stream = null; }
  if (recState.audioCtx) { recState.audioCtx.close().catch(() => {}); recState.audioCtx = null; }
  recState.analyser = null;
  recState.monitorGain = null;
  recState.recorder = null;
  $("btn-rec-toggle")?.classList.remove("recording");
  updateLedMeter($("rec-meter-l"), 0);
  updateLedMeter($("rec-meter-r"), 0);
}

async function populateMicDevices() {
  const sel = $("rec-device-select");
  if (!sel || !navigator.mediaDevices?.enumerateDevices) return;
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const mics = devices.filter((d) => d.kind === "audioinput");
    const prev = sel.value;
    sel.innerHTML = `<option value="">${t("studio.mic_default_dev")}</option>`;
    mics.forEach((d, i) => {
      const opt = document.createElement("option");
      opt.value = d.deviceId;
      opt.textContent = d.label || t("studio.mic_dev_n", { n: i + 1 });
      sel.appendChild(opt);
    });
    if (prev && mics.some((m) => m.deviceId === prev)) sel.value = prev;
  } catch { /* ignore */ }
}

function resetRecordModalUI() {
  stopRecorderStream();
  recState.blob = null;
  recState.chunks = [];
  if ($("record-timer")) { $("record-timer").hidden = true; $("record-timer").textContent = "00:00"; }
  if ($("record-status")) { $("record-status").hidden = false; $("record-status").textContent = t("studio.mic_press_r", { key: "R" }); }
  if ($("record-preview")) { $("record-preview").hidden = true; $("record-preview").src = ""; }
  if ($("btn-rec-use")) $("btn-rec-use").hidden = true;
  initLedMeter($("rec-meter-l"));
  initLedMeter($("rec-meter-r"));
}

async function toggleMicRecording() {
  if (recState.recorder && recState.recorder.state === "recording") {
    recState.recorder.stop();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    if ($("record-status")) $("record-status").textContent = t("studio.mic_unsupported");
    return;
  }
  try {
    const devId = $("rec-device-select")?.value;
    const constraints = {
      audio: devId ? { deviceId: { exact: devId }, echoCancellation: false } : { echoCancellation: false },
    };
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    populateMicDevices();
    recState.stream = stream;
    recState.chunks = [];
    recState.blob = null;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      const gain = ctx.createGain();
      gain.gain.value = recState.monitorOn ? 0.85 : 0;
      src.connect(analyser);
      src.connect(gain);
      gain.connect(ctx.destination);
      recState.audioCtx = ctx;
      recState.analyser = analyser;
      recState.monitorGain = gain;
      const buf = new Uint8Array(analyser.frequencyBinCount);
      const tickMeter = () => {
        if (!recState.analyser) return;
        recState.analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.min(1, Math.sqrt(sum / buf.length) * 3.4);
        updateLedMeter($("rec-meter-l"), rms);
        updateLedMeter($("rec-meter-r"), rms * 0.94);
        recState.rafId = requestAnimationFrame(tickMeter);
      };
      recState.rafId = requestAnimationFrame(tickMeter);
    }

    const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "";
    const mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    recState.recorder = mr;
    mr.ondataavailable = (ev) => { if (ev.data?.size) recState.chunks.push(ev.data); };
    mr.onstop = () => {
      stopRecorderStream();
      recState.blob = new Blob(recState.chunks, { type: mr.mimeType || "audio/webm" });
      $("record-preview").src = URL.createObjectURL(recState.blob);
      $("record-preview").hidden = false;
      $("btn-rec-use").hidden = false;
      $("record-status").hidden = false;
      $("record-status").textContent = t("studio.mic_done");
    };
    mr.start();
    recState.startedAt = Date.now();
    $("record-preview").hidden = true;
    $("btn-rec-use").hidden = true;
    $("record-status").hidden = true;
    $("record-timer").hidden = false;
    $("btn-rec-toggle")?.classList.add("recording");
    recState.timer = setInterval(() => {
      const sec = Math.floor((Date.now() - recState.startedAt) / 1000);
      $("record-timer").textContent = `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
    }, 200);
  } catch (err) {
    $("record-status").hidden = false;
    $("record-status").textContent = t("studio.mic_open_err", { error: err.message || err });
  }
}

$("record-open")?.addEventListener("click", () => {
  resetRecordModalUI();
  $("record-dialog")?.showModal();
  populateMicDevices();
});
$("record-dialog")?.addEventListener("close", stopRecorderStream);
$("btn-rec-toggle")?.addEventListener("click", toggleMicRecording);
$("btn-rec-reset")?.addEventListener("click", resetRecordModalUI);
$("btn-rec-monitor")?.addEventListener("click", () => {
  recState.monitorOn = !recState.monitorOn;
  $("btn-rec-monitor").classList.toggle("active", recState.monitorOn);
  if (recState.monitorGain) recState.monitorGain.gain.value = recState.monitorOn ? 0.85 : 0;
});
$("btn-rec-use")?.addEventListener("click", async () => {
  if (!recState.blob) return;
  const btn = $("btn-rec-use");
  btn.disabled = true;
  try {
    const ext = (recState.blob.type || "").includes("ogg") ? "ogg" : "webm";
    const res = await fetch("/api/library/upload", {
      method: "POST",
      headers: { "X-Filename": `mic-${Date.now()}.${ext}` },
      body: recState.blob,
    });
    if (!res.ok) throw new Error(await res.text());
    $("record-dialog")?.close();
    toast(t("library.uploaded"));
  } catch (err) {
    showError(err);
  } finally {
    btn.disabled = false;
  }
});

// --- Virtual Keyboard & MIDI Recorder (1:1 ACE-Music) ---
const KB_KEY_SEMI = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, ";": 16 };
const kbRecState = {
  octave: 4, isRecording: false, startedAt: 0, timer: null,
  notes: [], activeOsc: new Map(), activeRec: new Map(), audioCtx: null, midiReady: false,
};

function ensureKbAudio() {
  if (!kbRecState.audioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) kbRecState.audioCtx = new AudioCtx();
  }
  if (kbRecState.audioCtx?.state === "suspended") kbRecState.audioCtx.resume().catch(() => {});
  return kbRecState.audioCtx;
}

function kbNotesToAbc(notes) {
  if (!notes.length) return "";
  const sorted = [...notes].sort((a, b) => a.startMs - b.startMs);
  const eighthMs = 250;
  let cursor = 0;
  const tokens = [];
  for (const n of sorted) {
    const startStep = Math.round(n.startMs / eighthMs);
    if (startStep > cursor) {
      const rest = Math.min(16, startStep - cursor);
      tokens.push(rest === 1 ? "z" : `z${rest}`);
      cursor += rest;
    }
    const durSteps = Math.max(1, Math.min(16, Math.round(n.durMs / eighthMs)));
    tokens.push(`${midiPitchToAbc(n.midi)}${durSteps === 1 ? "" : durSteps}`);
    cursor += durSteps;
  }
  const bars = [];
  for (let i = 0; i < tokens.length; i += 8) bars.push(tokens.slice(i, i + 8).join(" "));
  return `X:1\nT:${t("studio.kbd_default_title")}\nM:4/4\nL:1/8\nQ:1/4=120\nK:C\n${bars.join(" | ")} |]`;
}

function kbNoteOn(midi, keyChar = null) {
  if (midi < 24 || midi > 108 || kbRecState.activeOsc.has(midi)) return;
  const ctx = ensureKbAudio();
  if (ctx) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.015);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    kbRecState.activeOsc.set(midi, { osc, gain });
  }
  if (keyChar) document.querySelector(`.kb-piano-wrap [data-kb-key="${keyChar}"]`)?.classList.add("active");
  updateLedMeter($("kb-meter-l"), 0.72);
  updateLedMeter($("kb-meter-r"), 0.68);
  if (kbRecState.isRecording) {
    kbRecState.activeRec.set(midi, { midi, startMs: Date.now() - kbRecState.startedAt });
  }
}

function kbNoteOff(midi, keyChar = null) {
  const voice = kbRecState.activeOsc.get(midi);
  if (voice && kbRecState.audioCtx) {
    const now = kbRecState.audioCtx.currentTime;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setValueAtTime(Math.max(0.001, voice.gain.gain.value), now);
    voice.gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    voice.osc.stop(now + 0.09);
    kbRecState.activeOsc.delete(midi);
  }
  if (keyChar) document.querySelector(`.kb-piano-wrap [data-kb-key="${keyChar}"]`)?.classList.remove("active");
  if (!kbRecState.activeOsc.size) {
    updateLedMeter($("kb-meter-l"), 0);
    updateLedMeter($("kb-meter-r"), 0);
  }
  if (kbRecState.isRecording && kbRecState.activeRec.has(midi)) {
    const rec = kbRecState.activeRec.get(midi);
    kbRecState.activeRec.delete(midi);
    kbRecState.notes.push({ midi: rec.midi, startMs: rec.startMs, durMs: Math.max(120, (Date.now() - kbRecState.startedAt) - rec.startMs) });
    if ($("kb-rec-notes-info")) $("kb-rec-notes-info").textContent = t("studio.kbd_notes_count", { n: kbRecState.notes.length });
  }
}

function stopKbRecorder() {
  if (kbRecState.timer) { clearInterval(kbRecState.timer); kbRecState.timer = null; }
  for (const midi of [...kbRecState.activeOsc.keys()]) kbNoteOff(midi);
  kbRecState.isRecording = false;
  $("btn-kb-rec")?.classList.remove("recording");
  updateLedMeter($("kb-meter-l"), 0);
  updateLedMeter($("kb-meter-r"), 0);
}

function resetKbModalUI() {
  stopKbRecorder();
  kbRecState.notes = [];
  kbRecState.activeRec.clear();
  if ($("kb-rec-timer")) { $("kb-rec-timer").hidden = true; $("kb-rec-timer").textContent = "00:00"; }
  if ($("kb-rec-status")) { $("kb-rec-status").hidden = false; $("kb-rec-status").textContent = t("studio.mic_press_r", { key: "R" }); }
  if ($("kb-rec-notes-info")) $("kb-rec-notes-info").textContent = t("studio.kbd_hint");
  if ($("btn-kb-play")) $("btn-kb-play").hidden = true;
  if ($("btn-kb-use")) $("btn-kb-use").hidden = true;
  initLedMeter($("kb-meter-l"));
  initLedMeter($("kb-meter-r"));
}

async function initKbWebMidi() {
  if (kbRecState.midiReady || !navigator.requestMIDIAccess) return;
  try {
    const access = await navigator.requestMIDIAccess();
    kbRecState.midiReady = true;
    const bind = () => {
      const inputs = Array.from(access.inputs.values());
      if ($("kb-midi-status")) $("kb-midi-status").textContent = inputs.length ? `MIDI: ${inputs[0].name}` : t("studio.kbd_no_midi");
      inputs.forEach((inp) => {
        inp.onmidimessage = (msg) => {
          if (!$("keyboard-dialog")?.open) return;
          const [st, d1, d2] = msg.data;
          const cmd = st & 0xf0;
          if (cmd === 0x90 && d2 > 0) kbNoteOn(d1);
          else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) kbNoteOff(d1);
        };
      });
    };
    bind();
    access.onstatechange = bind;
  } catch { /* ignore */ }
}

function toggleKbRecording() {
  if (kbRecState.isRecording) {
    for (const midi of [...kbRecState.activeRec.keys()]) kbNoteOff(midi);
    stopKbRecorder();
    $("kb-rec-status").hidden = false;
    $("kb-rec-status").textContent = kbRecState.notes.length ? t("studio.kbd_rec_done") : t("studio.kbd_rec_empty");
    $("btn-kb-play").hidden = !kbRecState.notes.length;
    $("btn-kb-use").hidden = !kbRecState.notes.length;
    return;
  }
  kbRecState.notes = [];
  kbRecState.activeRec.clear();
  kbRecState.isRecording = true;
  kbRecState.startedAt = Date.now();
  $("kb-rec-status").hidden = true;
  $("kb-rec-timer").hidden = false;
  $("btn-kb-play").hidden = true;
  $("btn-kb-use").hidden = true;
  $("kb-rec-notes-info").textContent = t("studio.kbd_recording");
  $("btn-kb-rec")?.classList.add("recording");
  kbRecState.timer = setInterval(() => {
    const sec = Math.floor((Date.now() - kbRecState.startedAt) / 1000);
    $("kb-rec-timer").textContent = `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
  }, 200);
}

$("keyboard-open")?.addEventListener("click", () => {
  resetKbModalUI();
  if ($("kb-oct-val")) $("kb-oct-val").textContent = String(kbRecState.octave);
  $("keyboard-dialog")?.showModal();
  initKbWebMidi();
});
$("keyboard-dialog")?.addEventListener("close", stopKbRecorder);
$("kb-oct-down")?.addEventListener("click", () => {
  kbRecState.octave = Math.max(2, kbRecState.octave - 1);
  $("kb-oct-val").textContent = String(kbRecState.octave);
});
$("kb-oct-up")?.addEventListener("click", () => {
  kbRecState.octave = Math.min(6, kbRecState.octave + 1);
  $("kb-oct-val").textContent = String(kbRecState.octave);
});
$("btn-kb-rec")?.addEventListener("click", toggleKbRecording);
$("btn-kb-reset")?.addEventListener("click", resetKbModalUI);
$("btn-kb-play")?.addEventListener("click", () => {
  if (!kbRecState.notes.length) return;
  const ctx = ensureKbAudio();
  if (!ctx) return;
  const t0 = ctx.currentTime + 0.04;
  for (const n of kbRecState.notes) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = 440 * Math.pow(2, (n.midi - 69) / 12);
    const s = t0 + n.startMs / 1000;
    const d = Math.max(0.08, n.durMs / 1000);
    g.gain.setValueAtTime(0.001, s);
    g.gain.exponentialRampToValueAtTime(0.16, s + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, s + d);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(s);
    osc.stop(s + d + 0.02);
  }
});
$("btn-kb-use")?.addEventListener("click", () => {
  const abc = kbNotesToAbc(kbRecState.notes);
  if (!abc) return;
  $("abc-source").value = abc;
  $("apply-abc")?.click();
  $("keyboard-dialog")?.close();
});

document.querySelectorAll("#kb-piano-wrap [data-kb-key]").forEach((btn) => {
  const key = btn.dataset.kbKey;
  const semi = Number(btn.dataset.semi);
  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    kbNoteOn((kbRecState.octave + 1) * 12 + semi, key);
  });
  const off = () => kbNoteOff((kbRecState.octave + 1) * 12 + semi, key);
  btn.addEventListener("pointerup", off);
  btn.addEventListener("pointerleave", off);
});
document.querySelectorAll("#kb-piano-wrap [data-kb-shift]").forEach((btn) => {
  btn.addEventListener("click", () => {
    kbRecState.octave = Math.max(2, Math.min(6, kbRecState.octave + Number(btn.dataset.kbShift)));
    $("kb-oct-val").textContent = String(kbRecState.octave);
  });
});

document.addEventListener("keydown", (e) => {
  if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
  const k = e.key.toLowerCase();
  if ($("record-dialog")?.open && k === "r" && !e.repeat) {
    e.preventDefault();
    toggleMicRecording();
    return;
  }
  if ($("keyboard-dialog")?.open) {
    if (k === "r" && !e.repeat) { e.preventDefault(); toggleKbRecording(); return; }
    if (k === "z" && !e.repeat) { kbRecState.octave = Math.max(2, kbRecState.octave - 1); $("kb-oct-val").textContent = String(kbRecState.octave); return; }
    if (k === "x" && !e.repeat) { kbRecState.octave = Math.min(6, kbRecState.octave + 1); $("kb-oct-val").textContent = String(kbRecState.octave); return; }
    if (k in KB_KEY_SEMI && !e.repeat) {
      e.preventDefault();
      kbNoteOn((kbRecState.octave + 1) * 12 + KB_KEY_SEMI[k], k);
    }
  }
});
document.addEventListener("keyup", (e) => {
  if (!$("keyboard-dialog")?.open) return;
  const k = e.key.toLowerCase();
  if (k in KB_KEY_SEMI) kbNoteOff((kbRecState.octave + 1) * 12 + KB_KEY_SEMI[k], k);
});

$("mashup-open")?.addEventListener("click", () => {
  if (!$("mashup-abc-a").value && $("abc-source").value) {
    $("mashup-abc-a").value = $("abc-source").value;
  }
  $("mashup-dialog")?.showModal();
});

$("mashup-merge")?.addEventListener("click", () => {
  const splitBars = (raw) => {
    const hdr = [];
    const bars = [];
    for (const ln of String(raw || "").split(/\r?\n/)) {
      if (/^[A-Za-z]:/.test(ln.trim())) hdr.push(ln.trim());
      else if (ln.trim()) bars.push(...ln.split("|").map((s) => s.trim()).filter(Boolean));
    }
    return { hdr, bars };
  };
  const a = splitBars($("mashup-abc-a").value);
  const b = splitBars($("mashup-abc-b").value);
  if (!a.bars.length || !b.bars.length) return showError(new Error(t("score.unparsed")));
  const merged = [];
  const maxLen = Math.max(a.bars.length, b.bars.length);
  for (let i = 0; i < maxLen; i += 4) {
    if (i < a.bars.length) merged.push(a.bars.slice(i, i + 4).join(" | "));
