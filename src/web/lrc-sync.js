const CAL_PREFIX = "acemusic_lrc_cal_";
const LRC_LINE_RE = /^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/;
const TAG_LINE_RE = /^\[[^\]]+\]$/;

export function loadLyricCal(id) {
  if (!id || typeof localStorage === "undefined") return { offset: 0, anchors: [] };
  try {
    const raw = JSON.parse(localStorage.getItem(`${CAL_PREFIX}${id}`) || "null");
    if (!raw || typeof raw !== "object") return { offset: 0, anchors: [] };
    return {
      offset: Number.isFinite(Number(raw.offset)) ? Number(raw.offset) : 0,
      anchors: Array.isArray(raw.anchors)
        ? raw.anchors.filter(
            (a) => a && Number.isInteger(a.idx) && Number.isFinite(Number(a.time)) && Number(a.time) >= 0,
          )
        : [],
    };
  } catch {
    return { offset: 0, anchors: [] };
  }
}

export function saveLyricCal(id, cal) {
  if (!id || typeof localStorage === "undefined") return;
  try {
    if (!cal || (cal.offset === 0 && !cal.anchors?.length)) {
      localStorage.removeItem(`${CAL_PREFIX}${id}`);
    } else {
      localStorage.setItem(`${CAL_PREFIX}${id}`, JSON.stringify(cal));
    }
  } catch {}
}

export function parseLyricsTimeline(rawLyrics, durationSec, cal = null) {
  const lines = String(rawLyrics || "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!lines.length) return [];

  const offset = Number(cal?.offset) || 0;
  const dur = durationSec > 0 ? durationSec : 180;
  const intro = Math.min(4, dur * 0.04);
  const outro = Math.min(4, dur * 0.04);
  const items = [];
  let hasAnyLrc = false;

  for (const line of lines) {
    const m = line.match(LRC_LINE_RE);
    if (m) {
      const ms = m[3] ? Number(m[3].padEnd(3, "0")) / 1000 : 0;
      const text = (m[4] || "").trim();
      if (!text) continue;
      hasAnyLrc = true;
      const isTag = TAG_LINE_RE.test(text);
      items.push({
        time: Math.max(0, Number(m[1]) * 60 + Number(m[2]) + ms + offset),
        text,
        isTag,
        w: isTag ? 0.5 : Math.max(3, text.length + 3),
      });
    } else {
      const isTag = TAG_LINE_RE.test(line);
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
        const start = knots[k];
        const end = knots[k + 1];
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
    const start = knots[k];
    const end = knots[k + 1];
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

export function findActiveLyricIndex(items, posSec) {
  if (!Array.isArray(items) || !items.length) return -1;
  let idx = -1;
  for (let i = 0; i < items.length; i++) {
    if (items[i].time <= posSec + 0.15) idx = i;
    else break;
  }
  return idx;
}

export function initLrcSync({ $, t, api, error, clock, getActiveId, getPosition, getDuration, seekTo }) {
  const state = {
    sid: null,
    raw: "",
    savedLrc: null,
    items: [],
    hasLrc: false,
    syncMode: false,
    editOpen: false,
    expanded: false,
    activeIdx: -1,
  };

  function updateControls() {
    const sid = state.sid;
    const hasLines = state.items.length > 0;
    const cal = sid ? loadLyricCal(sid) : { offset: 0, anchors: [] };
    const hasCal = Boolean(cal.offset !== 0 || cal.anchors.length);
    const off = cal.offset ? ` ${cal.offset > 0 ? "+" : ""}${cal.offset.toFixed(1)}s` : "";

    const badge = $("lrc-badge");
    if (badge) {
      badge.hidden = !hasLines || !state.syncMode;
      badge.classList.toggle("aligned", state.hasLrc);
      if (state.hasLrc) badge.textContent = `${t("lrc.aligned")}${off}`;
      else if (cal.anchors.length) badge.textContent = `${t("lrc.cal")} (${cal.anchors.length})${off}`;
      else badge.textContent = off ? `${t("lrc.est")}${off}` : t("lrc.est");
    }

    const showSyncTools = hasLines && state.syncMode;
    $("lrc-toolbar").hidden = !sid;
    $("lyrics-minus").hidden = !showSyncTools;
    $("lyrics-plus").hidden = !showSyncTools;
    $("lyrics-reset").hidden = !showSyncTools || !hasCal;
    $("lyrics-edit-toggle").hidden = !hasLines;
    $("lyrics-import-btn").hidden = !sid;
    $("lyrics-expand").hidden = !showSyncTools;
    $("lyrics-expand").textContent = state.expanded ? t("lrc.collapse") : t("lrc.expand");

    const toggle = $("lyrics-lrc-toggle");
    toggle.hidden = !hasLines;
    toggle.textContent = state.syncMode ? t("lrc.raw") : t("lrc.view");

    $("song-lyrics").hidden = hasLines && state.syncMode;
    $("lrc-sync-view").hidden = !(hasLines && state.syncMode);
    $("lrc-sync-view").classList.toggle("expanded", state.expanded);
    $("lrc-editor-box").hidden = !state.editOpen;
  }

  function highlight(pos) {
    const view = $("lrc-sync-view");
    if (!view || view.hidden || !state.items.length) return;
    const idx = findActiveLyricIndex(state.items, pos);
    if (idx === state.activeIdx) return;
    state.activeIdx = idx;
    const children = view.children;
    for (let i = 0; i < children.length; i++) {
      children[i].classList.toggle("active", i === idx);
      children[i].classList.toggle("past", idx >= 0 && i < idx);
    }
    if (idx >= 0 && children[idx]) {
      children[idx].scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }

  function render(rawText, dur = getDuration()) {
    state.raw = (rawText || "").trim();
    state.activeIdx = -1;
    const cal = state.sid ? loadLyricCal(state.sid) : { offset: 0, anchors: [] };
    state.items = parseLyricsTimeline(state.raw, dur, cal);
    state.hasLrc = state.items.some((it) => it.hasLrc);
    $("lrc-editor").value = state.raw;

    const view = $("lrc-sync-view");
    view.replaceChildren();
    state.items.forEach((item, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `lrc-line${item.isTag ? " tag" : ""}`;
      btn.textContent = item.text;
      btn.title = clock(item.time);
      let clickTimer = null;
      btn.addEventListener("click", () => {
        clearTimeout(clickTimer);
        clickTimer = setTimeout(() => seekTo(item.time), 180);
      });
      btn.addEventListener("dblclick", (e) => {
        e.preventDefault();
        clearTimeout(clickTimer);
        if (!state.sid) return;
        const pos = getPosition();
        const curCal = loadLyricCal(state.sid);
        if (state.hasLrc) {
          const delta = pos - (item.time - curCal.offset);
          curCal.offset = Math.round(delta * 10) / 10;
        } else {
          curCal.anchors = curCal.anchors.filter((a) => a.idx !== idx);
          curCal.anchors.push({ idx, time: Math.max(0, pos) });
        }
        saveLyricCal(state.sid, curCal);
        render(state.raw, getDuration());
      });
      view.appendChild(btn);
    });

    updateControls();
    highlight(getPosition());
  }

  async function saveLrc(sid, text) {
    await api(`/api/sessions/${encodeURIComponent(sid)}/lrc`, { lrc: text });
    state.savedLrc = text.trim() ? text : null;
  }

  $("lyrics-lrc-toggle")?.addEventListener("click", () => {
    state.syncMode = !state.syncMode;
    updateControls();
    if (state.syncMode) highlight(getPosition());
  });

  $("lyrics-expand")?.addEventListener("click", () => {
    state.expanded = !state.expanded;
    updateControls();
  });

  $("lyrics-edit-toggle")?.addEventListener("click", () => {
    state.editOpen = !state.editOpen;
    updateControls();
  });

  for (const [id, delta] of [["lyrics-minus", -0.5], ["lyrics-plus", 0.5]]) {
    $(id)?.addEventListener("click", () => {
      if (!state.sid) return;
      const cal = loadLyricCal(state.sid);
      cal.offset = Math.round((cal.offset + delta) * 10) / 10;
      saveLyricCal(state.sid, cal);
      render(state.raw, getDuration());
    });
  }

  $("lyrics-reset")?.addEventListener("click", () => {
    if (!state.sid) return;
    saveLyricCal(state.sid, null);
    render(state.raw, getDuration());
  });

  $("lyrics-import-btn")?.addEventListener("click", () => {
    $("lyrics-import-file").value = "";
    $("lyrics-import-file").click();
  });

  $("lyrics-import-file")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    const sid = getActiveId();
    if (!file || !sid) return;
    try {
      const text = await file.text();
      await saveLrc(sid, text);
      state.syncMode = true;
      render(text, getDuration());
      error("");
    } catch (err) {
      error(err.message);
    }
  });

  $("lrc-save")?.addEventListener("click", async () => {
    const sid = getActiveId();
    if (!sid) return;
    try {
      const text = $("lrc-editor").value;
      await saveLrc(sid, text);
      state.editOpen = false;
      state.syncMode = Boolean(text.trim());
      render(text, getDuration());
      error("");
    } catch (err) {
      error(err.message);
    }
  });

  return {
    onSession(sid, rawLyrics, dur) {
      const changed = sid !== state.sid;
      if (changed) {
        state.sid = sid || null;
        state.savedLrc = null;
        state.syncMode = false;
        state.editOpen = false;
        state.expanded = false;
        if (sid) {
          api(`/api/sessions/${encodeURIComponent(sid)}/lrc`)
            .then((r) => r.json())
            .then((data) => {
              if (getActiveId() !== sid || !data?.lrc) return;
              state.savedLrc = data.lrc;
              state.syncMode = true;
              render(data.lrc, getDuration());
            })
            .catch(() => {});
        }
      }
      const effective = state.savedLrc || rawLyrics || "";
      if (changed || effective.trim() !== state.raw) {
        render(effective, dur);
      }
    },
    onPosition(pos) {
      highlight(pos);
    },
  };
}
