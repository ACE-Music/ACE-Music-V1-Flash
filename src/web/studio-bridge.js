// Synchronized LRC lyrics timeline, forced alignment, and calibration.
import { api, toast, showError } from "/core.js";
import { t } from "/i18n.js";

const $ = (id) => document.getElementById(id);

let currentVersion = null;
let audioPos = 0;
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

const lyricState = {
  sid: null,
  raw: "",
  items: [],
  hasLrc: false,
  syncMode: true,
  expanded: false,
  editOpen: false,
  activeIdx: -1,
  lastDur: 0,
};

function loadLyricCal(id) {
  try {
    const raw = localStorage.getItem(`acemusic_lrc_cal_${id}`);
    const parsed = raw ? JSON.parse(raw) : null;
    return {
      offset: Number(parsed?.offset) || 0,
      anchors: Array.isArray(parsed?.anchors)
        ? parsed.anchors.filter((a) => Number.isInteger(a?.idx) && Number.isFinite(a?.time))
        : [],
    };
  } catch {
    return { offset: 0, anchors: [] };
  }
}

function saveLyricCal(id, cal) {
  if (!id) return;
  try {
    if (!cal || (cal.offset === 0 && !cal.anchors?.length)) {
      localStorage.removeItem(`acemusic_lrc_cal_${id}`);
    } else {
      localStorage.setItem(`acemusic_lrc_cal_${id}`, JSON.stringify(cal));
    }
  } catch {}
}

function parseLyricsTimeline(rawLyrics, durationSec, cal = null) {
  const lines = String(rawLyrics || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (!lines.length) return [];

  const offset = Number(cal?.offset) || 0;
  const dur = durationSec > 0 ? durationSec : 180;
  const intro = Math.min(4, dur * 0.04);
  const outro = Math.min(4, dur * 0.04);
  const lrcRe = /^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/;
  const items = [];
  let hasAnyLrc = false;

  for (const line of lines) {
    const m = line.match(lrcRe);
    if (m) {
      const ms = m[3] ? Number(m[3].padEnd(3, "0")) / 1000 : 0;
      const text = (m[4] || "").trim();
      if (!text) continue;
      hasAnyLrc = true;
      const isTag = /^\[[^\]]+\]$/.test(text);
      items.push({
        time: Math.max(0, Number(m[1]) * 60 + Number(m[2]) + ms + offset),
        text,
        isTag,
        w: isTag ? 0.5 : Math.max(3, text.length + 3),
      });
    } else {
      const isTag = /^\[[^\]]+\]$/.test(line);
      items.push({ time: null, text: line, isTag, w: isTag ? 0.5 : Math.max(3, line.length + 3) });
    }
  }
  if (!items.length) return [];

  if (hasAnyLrc) {
    if (items.some((it) => it.time === null)) {
      const knots = [];
      if (items[0].time === null) knots.push({ idx: 0, time: 0 });
      items.forEach((it, idx) => {
        if (it.time !== null) knots.push({ idx, time: it.time });
      });
      if (items[items.length - 1].time === null) {
        const lastT = knots[knots.length - 1]?.time ?? 0;
        knots.push({ idx: items.length, time: Math.max(lastT + 1, dur - outro) });
      }
      for (let k = 0; k < knots.length - 1; k++) {
        const start = knots[k], end = knots[k + 1];
        if (end.idx - start.idx <= 1 && items[start.idx].time !== null) continue;
        let segW = 0;
        for (let i = start.idx; i < end.idx; i++) segW += items[i].w;
        segW = segW || 1;
        let acc = 0;
        const span = Math.max(0, end.time - start.time);
        for (let i = start.idx; i < end.idx; i++) {
          if (items[i].time === null) items[i].time = Math.max(0, start.time + (acc / segW) * span);
          acc += items[i].w;
        }
      }
    }
    return items
      .map((it) => ({ time: it.time, text: it.text, isTag: it.isTag, hasLrc: true }))
      .sort((a, b) => a.time - b.time);
  }

  const anchors = [...(cal?.anchors || [])]
    .filter((a) => a.idx >= 0 && a.idx < items.length)
    .sort((a, b) => a.idx - b.idx);

  const knots = [];
  if (!anchors.length || anchors[0].idx > 0) knots.push({ idx: 0, time: intro });
  for (const a of anchors) {
    if (knots.length && knots[knots.length - 1].idx === a.idx) knots[knots.length - 1] = a;
    else knots.push(a);
  }
  knots.push({ idx: items.length, time: Math.max(intro + 1, dur - outro) });

  const times = new Array(items.length).fill(0);
  for (let k = 0; k < knots.length - 1; k++) {
    const start = knots[k], end = knots[k + 1];
    let segW = 0;
    for (let i = start.idx; i < end.idx; i++) segW += items[i].w;
    segW = segW || 1;
    let acc = 0;
    const span = Math.max(0.5, end.time - start.time);
    for (let i = start.idx; i < end.idx; i++) {
      times[i] = Math.max(0, start.time + (acc / segW) * span + offset);
      acc += items[i].w;
    }
  }
  return items.map((it, i) => ({ time: times[i], text: it.text, isTag: it.isTag, hasLrc: false }));
}

function updateLyricControls() {
  const sid = lyricState.sid;
  const hasLines = lyricState.items.length > 0;
  const cal = sid ? loadLyricCal(sid) : { offset: 0, anchors: [] };
  const hasCal = Boolean(cal.offset !== 0 || cal.anchors.length);
  const off = cal.offset ? ` ${cal.offset > 0 ? "+" : ""}${cal.offset.toFixed(1)}s` : "";

  const badge = $("lrc-badge");
  if (badge) {
    badge.hidden = !hasLines || !lyricState.syncMode;
    badge.classList.toggle("aligned", lyricState.hasLrc);
    if (lyricState.hasLrc) badge.textContent = `${t("studio.lrc_aligned")}${off}`;
    else if (cal.anchors.length) badge.textContent = `${t("studio.lrc_cal")} (${cal.anchors.length})${off}`;
    else badge.textContent = off ? `${t("studio.lrc_est")}${off}` : t("studio.lrc_est");
  }

  const alignBtn = $("lyrics-align");
  if (alignBtn) {
    alignBtn.textContent = lyricState.hasLrc ? t("studio.align_done_btn") : t("studio.align_btn");
    alignBtn.classList.toggle("aligned", lyricState.hasLrc);
  }

  const showSyncTools = hasLines && lyricState.syncMode;
  $("lyrics-minus").hidden = !showSyncTools;
  $("lyrics-plus").hidden = !showSyncTools;
  $("lyrics-reset").hidden = !showSyncTools || !hasCal;
  $("lyrics-edit-toggle").hidden = !hasLines;
  $("lyrics-import-btn").hidden = !sid;
  $("lyrics-expand").hidden = !showSyncTools;
  $("lyrics-expand").textContent = lyricState.expanded ? t("studio.lrc_collapse") : t("studio.lrc_expand");

  const toggle = $("lyrics-lrc-toggle");
  toggle.hidden = !hasLines;
  toggle.textContent = lyricState.syncMode ? t("studio.lrc_raw") : t("studio.lrc_view");

  $("song-lyrics").hidden = hasLines && lyricState.syncMode;
  $("lrc-sync-view").hidden = !(hasLines && lyricState.syncMode);
  $("lrc-sync-view").classList.toggle("expanded", lyricState.expanded);
  $("lrc-editor-box").hidden = !lyricState.editOpen;
}

function highlightLyrics(pos) {
  const view = $("lrc-sync-view");
  if (!view || view.hidden || !lyricState.items.length) return;
  let idx = -1;
  for (let i = 0; i < lyricState.items.length; i++) {
    if (lyricState.items[i].time <= pos + 0.15) idx = i;
    else break;
  }
  if (idx === lyricState.activeIdx) return;
  lyricState.activeIdx = idx;
  const children = view.children;
  for (let i = 0; i < children.length; i++) {
    children[i].classList.toggle("active", i === idx);
    children[i].classList.toggle("past", idx >= 0 && i < idx);
  }
  if (idx >= 0 && children[idx]) {
    children[idx].scrollIntoView({ block: "center", behavior: "smooth" });
  }
}

function renderLyricsTimeline(rawText, dur = audioDuration) {
  lyricState.raw = (rawText || "").trim();
  lyricState.lastDur = dur || 0;
  lyricState.activeIdx = -1;

  const cal = lyricState.sid ? loadLyricCal(lyricState.sid) : { offset: 0, anchors: [] };
  lyricState.items = parseLyricsTimeline(lyricState.raw, dur, cal);
  lyricState.hasLrc = lyricState.items.some((it) => it.hasLrc);
  $("lrc-editor").value = lyricState.raw;

  const view = $("lrc-sync-view");
  view.replaceChildren();
  lyricState.items.forEach((item, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `lrc-line${item.isTag ? " tag" : ""}`;
    btn.textContent = item.text;
    btn.title = fmtClock(item.time);
    let clickTimer = null;
    btn.addEventListener("click", () => {
      clearTimeout(clickTimer);
      clickTimer = setTimeout(() => window.studioSeekAudio?.(item.time), 180);
    });
    btn.addEventListener("dblclick", (e) => {
      e.preventDefault();
      clearTimeout(clickTimer);
      if (!lyricState.sid) return;
      const curCal = loadLyricCal(lyricState.sid);
      if (lyricState.hasLrc) {
        const delta = audioPos - (item.time - curCal.offset);
        curCal.offset = Math.round(delta * 10) / 10;
      } else {
        curCal.anchors = curCal.anchors.filter((a) => a.idx !== idx);
        curCal.anchors.push({ idx, time: Math.max(0, audioPos) });
      }
      saveLyricCal(lyricState.sid, curCal);
      renderLyricsTimeline(lyricState.raw, audioDuration);
    });
    view.appendChild(btn);
  });

  updateLyricControls();
  highlightLyrics(audioPos);
}

$("lyrics-lrc-toggle")?.addEventListener("click", () => {
  lyricState.syncMode = !lyricState.syncMode;
  updateLyricControls();
  if (lyricState.syncMode) highlightLyrics(audioPos);
});

$("lyrics-expand")?.addEventListener("click", () => {
  lyricState.expanded = !lyricState.expanded;
  updateLyricControls();
});

$("lyrics-edit-toggle")?.addEventListener("click", () => {
  lyricState.editOpen = !lyricState.editOpen;
  updateLyricControls();
});

for (const [id, delta] of [["lyrics-minus", -0.5], ["lyrics-plus", 0.5]]) {
  $(id)?.addEventListener("click", () => {
    if (!lyricState.sid) return;
    const cal = loadLyricCal(lyricState.sid);
    cal.offset = Math.round((cal.offset + delta) * 10) / 10;
    saveLyricCal(lyricState.sid, cal);
    renderLyricsTimeline(lyricState.raw, audioDuration);
  });
}

$("lyrics-reset")?.addEventListener("click", () => {
  if (!lyricState.sid) return;
  saveLyricCal(lyricState.sid, null);
  renderLyricsTimeline(lyricState.raw, audioDuration);
});

$("lyrics-import-btn")?.addEventListener("click", () => {
  $("lyrics-import-file").value = "";
  $("lyrics-import-file").click();
});

$("lyrics-import-file")?.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  const sid = activeId();
  if (!file || !sid) return;
  try {
    const text = await file.text();
    await api("/api/studio/save-lyrics", { method: "POST", json: { id: sid, lrc: text } });
    lyricState.syncMode = true;
    renderLyricsTimeline(text, audioDuration);
    toast(t("studio.lrc_saved"));
  } catch (err) {
    showError(err);
  }
});

$("lyrics-align")?.addEventListener("click", async () => {
  const sid = activeId();
  if (!sid) return;
  const btn = $("lyrics-align");
  btn.disabled = true;
  try {
    toast(t("studio.align_running"));
    const rawLyrics =
      lyricState.raw ||
      currentVersion?.options?.lyrics?.trim() ||
      document.querySelector('#form textarea[name="lyrics"]')?.value?.trim() ||
      undefined;
    const res = await api("/api/studio/align-lyrics", { method: "POST", json: { id: sid, lyrics: rawLyrics } });
    saveLyricCal(sid, null);
    lyricState.syncMode = true;
    renderLyricsTimeline(res.lrc || rawLyrics || "", audioDuration);
    toast(t("studio.align_done"));
  } catch (err) {
    showError(err);
  } finally {
    btn.disabled = !activeId();
  }
});

$("lrc-save")?.addEventListener("click", async () => {
  const sid = activeId();
  if (!sid) return;
  try {
    const lrc = $("lrc-editor").value;
    await api("/api/studio/save-lyrics", { method: "POST", json: { id: sid, lrc } });
    lyricState.editOpen = false;
    lyricState.syncMode = true;
    renderLyricsTimeline(lrc, audioDuration);
    toast(t("studio.lrc_saved"));
  } catch (err) {
    showError(err);
  }
});

window.addEventListener("studio:audio", (e) => {
  audioPos = Number(e.detail?.position || 0);
  const frontier = Number(e.detail?.frontier || 0);
  if (frontier > 0) {
    const durChanged = Math.abs(frontier - audioDuration) > 2;
    audioDuration = frontier;
    if (durChanged && lyricState.raw && !lyricState.hasLrc) {
      renderLyricsTimeline(lyricState.raw, audioDuration);
    }
  }
  highlightLyrics(audioPos);
});

window.addEventListener("studio:session", async (e) => {
  currentVersion = e.detail || null;
  const sid = activeId();
  const disabled = !sid || isPlanOnly(currentVersion) || isNonMusic(currentVersion);
  audioPos = 0;
  audioDuration = Number(currentVersion?.options?.duration || 0);

  $("lyrics-align").disabled = disabled;
  lyricState.sid = sid;
  lyricState.editOpen = false;
  lyricState.syncMode = !Boolean(currentVersion?.options?.upload);
  const baseLyrics = (currentVersion?.options?.lyrics || "").trim();
  renderLyricsTimeline(disabled ? "" : baseLyrics, audioDuration);

  if (!sid || disabled) return;
  try {
    const s = await api(`/api/studio/session/${encodeURIComponent(sid)}`);
    if (activeId() !== sid) return;
    if (s.lrc) renderLyricsTimeline(s.lrc, audioDuration);
  } catch {}
});

window.addEventListener("acemusic:language", () => {
  updateLyricControls();
});
