// Stem separation mixer & partial audio patching inside #retake-panel.
import { api, toast, showError, triggerDownload } from "/core.js";
import { t } from "/i18n.js";

const $ = (id) => document.getElementById(id);

const SVG_PLAY = `<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path fill="currentColor" d="M5 3.2v9.6L12.8 8z"/></svg>`;
const SVG_PAUSE = `<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path fill="currentColor" d="M4.2 3.2h2.6v9.6H4.2zm5 0h2.6v9.6H9.2z"/></svg>`;

let currentVersion = null;
let audioDuration = 0;

function activeId() {
  return currentVersion?.id || $("download")?.dataset.session || null;
}

function isPlanOnly(v) {
  return v?.options && v.options.audio === false;
}

function isNonMusic(v) {
  return ["tts", "sfx"].includes(v?.options?.audio_kind);
}

function fmtClock(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function makeWaveBars(seedStr, count = 96) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const bars = [];
  for (let i = 0; i < count; i++) {
    h ^= h << 13; h >>>= 0;
    h ^= h >>> 17; h >>>= 0;
    h ^= h << 5; h >>>= 0;
    const v = 0.16 + ((h % 1000) / 1000) * 0.78;
    const env = Math.sin((i / count) * Math.PI) * 0.25 + 0.75;
    bars.push(Math.min(0.98, v * env));
  }
  return bars;
}

function drawBarsCanvas(canvas, bars, progressRatio = 0, active = true) {
  if (!canvas || !bars?.length) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const n = bars.length;
  const step = w / n;
  const barW = Math.max(1.5, step * 0.56);
  const styles = getComputedStyle(document.documentElement);
  const accent = styles.getPropertyValue("--accent").trim() || "#10b981";
  const muted = styles.getPropertyValue("--line-strong").trim() || "rgba(128,128,128,0.28)";
  for (let i = 0; i < n; i++) {
    const bh = Math.max(4, bars[i] * (h - 6));
    const x = i * step + (step - barW) / 2;
    const y = (h - bh) / 2;
    const played = active && i / n <= progressRatio;
    ctx.fillStyle = played ? accent : muted;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, barW, bh, Math.min(2, barW / 2));
    else ctx.rect(x, y, barW, bh);
    ctx.fill();
  }
}

const stemsState = {
  sid: null,
  mode: "vocals_inst",
  stems: [],
  bars: {},
  players: new Map(),
  muted: new Set(),
  soloed: new Set(),
  volumes: {},
  playing: false,
  time: 0,
  duration: 0,
  raf: 0,
};

function visibleStemIds() {
  return stemsState.mode === "vocals_inst"
    ? ["vocals", "instrumental"]
    : ["vocals", "drums", "bass", "other"];
}

function stopStemMixer() {
  stemsState.playing = false;
  cancelAnimationFrame(stemsState.raf);
  for (const a of stemsState.players.values()) a.pause();
  updateStemsHeader();
}

function resetStemMixer(sid) {
  stopStemMixer();
  for (const a of stemsState.players.values()) a.src = "";
  stemsState.players.clear();
  stemsState.muted.clear();
  stemsState.soloed.clear();
  stemsState.volumes = {};
  stemsState.sid = sid;
  stemsState.stems = [];
  stemsState.bars = {};
  stemsState.time = 0;
  stemsState.duration = 0;
}

function applyStemMixGains() {
  const hasSolo = stemsState.soloed.size > 0;
  for (const [id, audio] of stemsState.players.entries()) {
    const audible = hasSolo ? stemsState.soloed.has(id) : !stemsState.muted.has(id);
    audio.muted = !audible;
    audio.volume = stemsState.volumes[id] ?? 1;
    const row = document.querySelector(`.stem-row[data-stem="${id}"]`);
    if (row) {
      row.classList.toggle("muted", !audible);
      row.classList.toggle("active", stemsState.playing && audible);
      const mBtn = row.querySelector(".stem-m-btn");
      const sBtn = row.querySelector(".stem-s-btn");
      const pBtn = row.querySelector(".stem-play-btn");
      if (mBtn) mBtn.classList.toggle("on-mute", stemsState.muted.has(id));
      if (sBtn) sBtn.classList.toggle("on-solo", stemsState.soloed.has(id));
      if (pBtn) pBtn.innerHTML = stemsState.playing && audible ? SVG_PAUSE : SVG_PLAY;
    }
  }
}

function updateStemsHeader() {
  const timeEl = $("stems-time");
  if (timeEl) timeEl.textContent = `${fmtClock(stemsState.time)} / ${fmtClock(stemsState.duration)}`;
  const playBtn = $("stems-play-toggle");
  if (playBtn) {
    playBtn.hidden = stemsState.stems.length === 0;
    playBtn.textContent = stemsState.playing ? t("player.paused") : t("now.play");
  }
}

function tickStemWaveforms() {
  const leader = [...stemsState.players.values()][0];
  if (leader) {
    if (Number.isFinite(leader.duration) && leader.duration > 0) stemsState.duration = leader.duration;
    stemsState.time = leader.currentTime || 0;
    if (leader.ended) {
      stopStemMixer();
      applyStemMixGains();
      return;
    }
  }
  const ratio = stemsState.duration > 0 ? stemsState.time / stemsState.duration : 0;
  for (const id of visibleStemIds()) {
    const canvas = document.querySelector(`.stem-row[data-stem="${id}"] canvas`);
    if (canvas) drawBarsCanvas(canvas, stemsState.bars[id], ratio, true);
  }
  updateStemsHeader();
  if (stemsState.playing) stemsState.raf = requestAnimationFrame(tickStemWaveforms);
}

function ensureVisibleStemPlayers() {
  const allowed = new Set(visibleStemIds());
  for (const [id, audio] of [...stemsState.players.entries()]) {
    if (!allowed.has(id)) {
      audio.pause();
      audio.src = "";
      stemsState.players.delete(id);
    }
  }
  for (const st of stemsState.stems) {
    const id = typeof st === "string" ? st : st.id;
    if (!allowed.has(id) || stemsState.players.has(id)) continue;
    const url = `/api/studio/stems/${encodeURIComponent(stemsState.sid)}/${encodeURIComponent(id)}`;
    const audio = new Audio(url);
    audio.preload = "auto";
    audio.addEventListener("loadedmetadata", () => {
      if (Number.isFinite(audio.duration) && audio.duration > stemsState.duration) {
        stemsState.duration = audio.duration;
        updateStemsHeader();
      }
    });
    stemsState.players.set(id, audio);
  }
}

async function startStemMixer(seekSec = null) {
  if (!stemsState.stems.length) return;
  window.studioPauseAudio?.();
  ensureVisibleStemPlayers();
  const target = seekSec !== null ? Math.max(0, seekSec) : stemsState.time;
  applyStemMixGains();
  for (const audio of stemsState.players.values()) {
    try {
      if (Math.abs((audio.currentTime || 0) - target) > 0.08) audio.currentTime = target;
    } catch {}
  }
  stemsState.playing = true;
  await Promise.all([...stemsState.players.values()].map((a) => a.play().catch(() => {})));
  applyStemMixGains();
  updateStemsHeader();
  cancelAnimationFrame(stemsState.raf);
  stemsState.raf = requestAnimationFrame(tickStemWaveforms);
}

function seekStemMixer(sec) {
  stemsState.time = Math.max(0, Math.min(stemsState.duration || sec, sec));
  for (const audio of stemsState.players.values()) {
    try { audio.currentTime = stemsState.time; } catch {}
  }
  tickStemWaveforms();
}

function renderStemsUI() {
  const hasStems = stemsState.stems.length > 0;
  $("stems-empty-preview").hidden = hasStems;
  $("stems-list").hidden = !hasStems;
  $("stems-extract-btn").hidden = hasStems;

  if (!hasStems) {
    const previewBars = makeWaveBars(stemsState.sid || "preview", 110);
    requestAnimationFrame(() => drawBarsCanvas($("stems-preview-wave"), previewBars, 0, false));
    updateStemsHeader();
    return;
  }

  ensureVisibleStemPlayers();
  const list = $("stems-list");
  list.replaceChildren();
  const allowed = new Set(visibleStemIds());
  const filtered = stemsState.stems.filter((st) => allowed.has(typeof st === "string" ? st : st.id));
  const titleBase = (currentVersion?.title || stemsState.sid || "song").replace(/[\\/:*?"<>|]+/g, "_");

  for (const st of filtered) {
    const id = typeof st === "string" ? st : st.id;
    const label = t(`studio.stem.${id}`) || id;
    const url = `/api/studio/stems/${encodeURIComponent(stemsState.sid)}/${encodeURIComponent(id)}`;
    stemsState.bars[id] = stemsState.bars[id] || makeWaveBars(`${stemsState.sid}-${id}`, 84);

    const row = document.createElement("div");
    row.className = "stem-row";
    row.dataset.stem = id;

    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "quiet stem-play-btn";
    playBtn.innerHTML = SVG_PLAY;
    playBtn.addEventListener("click", () => {
      const onlyThis = stemsState.soloed.size === 1 && stemsState.soloed.has(id);
      if (stemsState.playing && onlyThis) {
        stopStemMixer();
        applyStemMixGains();
      } else {
        stemsState.soloed.clear();
        stemsState.soloed.add(id);
        startStemMixer();
      }
    });

    const nameEl = document.createElement("span");
    nameEl.className = "stem-name";
    nameEl.textContent = label;

    const waveWrap = document.createElement("div");
    waveWrap.className = "stem-wave-wrap";
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 36;
    waveWrap.appendChild(canvas);
    waveWrap.addEventListener("click", (e) => {
      const r = waveWrap.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      const dur = stemsState.duration || audioDuration || 60;
      const target = frac * dur;
      if (!stemsState.playing) {
        stemsState.soloed.clear();
        stemsState.soloed.add(id);
        startStemMixer(target);
      } else {
        seekStemMixer(target);
      }
    });

    const msWrap = document.createElement("div");
    msWrap.className = "stem-ms";
    const mBtn = document.createElement("button");
    mBtn.type = "button";
    mBtn.className = "quiet stem-m-btn";
    mBtn.textContent = "M";
    mBtn.title = "Mute";
    mBtn.addEventListener("click", () => {
      if (stemsState.muted.has(id)) stemsState.muted.delete(id);
      else stemsState.muted.add(id);
      applyStemMixGains();
    });
    const sBtn = document.createElement("button");
    sBtn.type = "button";
    sBtn.className = "quiet stem-s-btn";
    sBtn.textContent = "S";
    sBtn.title = "Solo";
    sBtn.addEventListener("click", () => {
      if (stemsState.soloed.has(id)) stemsState.soloed.delete(id);
      else stemsState.soloed.add(id);
      applyStemMixGains();
    });
    msWrap.append(mBtn, sBtn);

    const vol = document.createElement("input");
    vol.type = "range";
    vol.className = "stem-vol";
    vol.min = "0";
    vol.max = "100";
    vol.value = String(Math.round((stemsState.volumes[id] ?? 1) * 100));
    vol.addEventListener("input", () => {
      stemsState.volumes[id] = Number(vol.value) / 100;
      applyStemMixGains();
    });

    const dl = document.createElement("a");
    dl.className = "link";
    dl.href = url;
    dl.download = `${titleBase}-${label}.wav`;
    dl.textContent = "WAV";
    dl.addEventListener("click", (e) => {
      e.preventDefault();
      triggerDownload(url, dl.download);
    });

    row.append(playBtn, nameEl, waveWrap, msWrap, vol, dl);
    list.appendChild(row);
  }

  applyStemMixGains();
  requestAnimationFrame(tickStemWaveforms);
}

async function runStemExtraction() {
  const sid = activeId();
  if (!sid) return;
  $("stems-panel").hidden = false;
  $("stems-panel").open = true;
  if (stemsState.stems.length) {
    $("stems-panel").scrollIntoView({ behavior: "smooth", block: "nearest" });
    return;
  }
  const btnA = $("stems-separate");
  const btnB = $("stems-extract-btn");
  btnA.disabled = true;
  btnB.disabled = true;
  $("stems-status").textContent = t("studio.stems_running");
  try {
    toast(t("studio.stems_running"));
    const res = await api("/api/studio/stems", { method: "POST", json: { id: sid } });
    if (activeId() !== sid) return;
    stemsState.stems = res.stems || [];
    renderStemsUI();
    toast(t("studio.stems_done"));
  } catch (err) {
    $("stems-status").textContent = t("studio.stems_empty");
    showError(err);
  } finally {
    btnA.disabled = !activeId();
    btnB.disabled = false;
  }
}

$("stems-separate")?.addEventListener("click", runStemExtraction);
$("stems-extract-btn")?.addEventListener("click", runStemExtraction);

$("stems-play-toggle")?.addEventListener("click", () => {
  if (stemsState.playing) {
    stopStemMixer();
    applyStemMixGains();
  } else {
    stemsState.soloed.clear();
    startStemMixer();
  }
});

document.querySelectorAll(".stems-mode-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    const wasPlaying = stemsState.playing;
    stopStemMixer();
    stemsState.mode = tab.dataset.stemMode;
    stemsState.soloed.clear();
    document.querySelectorAll(".stems-mode-tab").forEach((other) => {
      other.setAttribute("aria-selected", String(other === tab));
    });
    renderStemsUI();
    if (wasPlaying && stemsState.stems.length) startStemMixer();
  });
});

$("patch-run")?.addEventListener("click", async () => {
  const sid = activeId();
  if (!sid) return;
  const btn = $("patch-run");
  btn.disabled = true;
  try {
    const res = await api("/api/studio/audio/patch", {
      method: "POST",
      json: {
        dst_id: sid,
        src_id: $("patch-src").value.trim() || sid,
        mode: $("patch-mode").value,
        dst_start: Number($("cut")?.value || 0),
        dst_end: Number($("patch-end")?.value || 10),
      },
    });
    const preview = $("patch-preview");
    preview.src = res.url;
    preview.hidden = false;
    preview.play().catch(() => {});
    toast(t("studio.patch_done"));
  } catch (err) {
    showError(err);
  } finally {
    btn.disabled = !activeId();
  }
});

window.addEventListener("studio:session", async (e) => {
  currentVersion = e.detail || null;
  const sid = activeId();
  const disabled = !sid || isPlanOnly(currentVersion) || isNonMusic(currentVersion);
  audioDuration = Number(currentVersion?.options?.duration || 0);

  $("stems-separate").disabled = disabled;
  $("patch-run").disabled = disabled;
  const patchPreview = $("patch-preview");
  if (patchPreview) {
    patchPreview.pause();
    patchPreview.removeAttribute("src");
    patchPreview.hidden = true;
  }
  if ($("patch-src") && sid) $("patch-src").value = sid;

  resetStemMixer(sid);
  $("stems-panel").hidden = disabled;
  $("stems-panel").open = false;
  renderStemsUI();

  if (!sid || disabled) return;
  try {
    const s = await api(`/api/studio/session/${encodeURIComponent(sid)}`);
    if (activeId() !== sid) return;
    if (Array.isArray(s.stems) && s.stems.length) {
      stemsState.stems = s.stems;
      renderStemsUI();
      $("stems-panel").open = true;
    }
  } catch {}
});

window.addEventListener("acemusic:language", () => {
  updateStemsHeader();
  if (stemsState.sid) renderStemsUI();
});
