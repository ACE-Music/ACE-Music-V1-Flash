import { t } from "/i18n.js";

const LIMIT = 4096;
const TITLE_KEY = "compose_pending_title";
const TAGS = ["[Intro]", "[Verse]", "[Pre-Chorus]", "[Chorus]", "[Instrumental Solo]", "[Bridge]", "[Outro]"];
const ICONS = {
  copy: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5" y="5" width="8.5" height="9" rx="1.5"/><path d="M3.5 11H3a1.5 1.5 0 0 1-1.5-1.5V3A1.5 1.5 0 0 1 3 1.5h6A1.5 1.5 0 0 1 10.5 3v.5"/></svg>',
  paste: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="3" width="10" height="11.5" rx="1.5"/><path d="M6 2h4v2.2H6zM5.5 8h5M5.5 11h3.5"/></svg>',
  clear: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"/></svg>',
  expand: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6.5V3h3.5M13 9.5V13H9.5M3 3l4 4M13 13l-4-4"/></svg>',
  collapse: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M7 3.5V7H3.5M9 12.5V9h3.5M7 7 3 3M9 9l4 4"/></svg>',
  undo: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3 3 6l3 3M3 6h6a4 4 0 0 1 0 8H7"/></svg>',
  ok: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg>'
};

function setupComposeTools() {
  const form = document.getElementById("form");
  const caption = document.getElementById("caption");
  const lyrics = document.getElementById("lyrics");
  if (!form || !caption || !lyrics) return;

  const captionField = caption.closest(".field");
  const lyricsField = lyrics.closest(".field");
  if (!captionField || !lyricsField || document.getElementById("compose-title-row")) return;

  // --- A) Sarki Adi (Song title) alani + Tumunu Sifirla ---
  const titleRow = document.createElement("div");
  titleRow.id = "compose-title-row";
  titleRow.className = "field compose-title-field";
  titleRow.innerHTML = `
    <div class="field-head">
      <label for="compose-song-title" data-i18n="compose.song_title"></label>
      <button type="button" id="compose-reset-undo" class="quiet" hidden>${ICONS.undo}<span data-i18n="compose.undo_clear"></span></button>
      <button type="button" id="compose-reset-all" class="quiet">${ICONS.clear}<span data-i18n="compose.reset_all"></span></button>
    </div>
    <input id="compose-song-title" type="text" dir="auto" maxlength="120" data-i18n-attr="placeholder:compose.song_title_placeholder">
  `;
  captionField.parentNode.insertBefore(titleRow, captionField);

  const titleInput = document.getElementById("compose-song-title");
  try { titleInput.value = localStorage.getItem(TITLE_KEY) || ""; } catch {}
  titleInput.addEventListener("input", () => {
    try { localStorage.setItem(TITLE_KEY, titleInput.value); } catch {}
  });

  // --- B) Kopyala / Yapistir / Temizle / Geri Al / Genislet yardimcilari ---
  const undoMem = { caption: null, lyrics: null, all: null };

  function makeBtn(id, icon, key) {
    const b = document.createElement("button");
    b.type = "button";
    b.id = id;
    b.className = "quiet glyph compose-tool-btn";
    b.innerHTML = icon;
    b.setAttribute("data-i18n-attr", `title:${key};aria-label:${key}`);
    return b;
  }

  function flashIcon(btn, tempIcon) {
    const prev = btn.innerHTML;
    btn.innerHTML = tempIcon;
    btn.classList.add("is-ok");
    setTimeout(() => { btn.innerHTML = prev; btn.classList.remove("is-ok"); }, 1200);
  }

  function attachTools(name, textarea, field) {
    const head = field.querySelector(".field-head");
    if (!head) return;
    const bar = document.createElement("span");
    bar.className = "compose-mini-bar";

    const bUndo = makeBtn(`${name}-tool-undo`, ICONS.undo, "compose.undo_clear");
    bUndo.hidden = true;
    const bCopy = makeBtn(`${name}-tool-copy`, ICONS.copy, "compose.copy");
    const bPaste = makeBtn(`${name}-tool-paste`, ICONS.paste, "compose.paste");
    const bClear = makeBtn(`${name}-tool-clear`, ICONS.clear, "compose.clear");
    const bFit = makeBtn(`${name}-tool-fit`, ICONS.expand, "compose.expand");

    bar.append(bUndo, bCopy, bPaste, bClear, bFit);
    head.appendChild(bar);

    bCopy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(textarea.value);
        flashIcon(bCopy, ICONS.ok);
      } catch {
        textarea.select();
        document.execCommand("copy");
        flashIcon(bCopy, ICONS.ok);
      }
    });

    bPaste.addEventListener("click", async () => {
      try {
        const text = await navigator.clipboard.readText();
        if (typeof text !== "string") return;
        undoMem[name] = textarea.value;
        textarea.value = text;
        bUndo.hidden = false;
        textarea.dispatchEvent(new Event("input", { bubbles: true }));
        if (textarea.classList.contains("is-expanded")) autoFit(textarea);
        flashIcon(bPaste, ICONS.ok);
      } catch {}
    });

    bClear.addEventListener("click", () => {
      if (!textarea.value) return;
      undoMem[name] = textarea.value;
      textarea.value = "";
      bUndo.hidden = false;
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
      if (textarea.classList.contains("is-expanded")) autoFit(textarea);
      textarea.focus();
    });

    bUndo.addEventListener("click", () => {
      if (undoMem[name] === null) return;
      textarea.value = undoMem[name];
      undoMem[name] = null;
      bUndo.hidden = true;
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
      if (textarea.classList.contains("is-expanded")) autoFit(textarea);
    });

    bFit.addEventListener("click", () => {
      const expanded = textarea.classList.toggle("is-expanded");
      if (expanded) {
        autoFit(textarea);
        bFit.innerHTML = ICONS.collapse;
        bFit.setAttribute("data-i18n-attr", "title:compose.collapse;aria-label:compose.collapse");
      } else {
        textarea.style.height = "";
        bFit.innerHTML = ICONS.expand;
        bFit.setAttribute("data-i18n-attr", "title:compose.expand;aria-label:compose.expand");
      }
      refreshLabels();
    });

    textarea.addEventListener("input", () => {
      if (textarea.classList.contains("is-expanded")) autoFit(textarea);
      updateCounter();
    });
  }

  function autoFit(el) {
    el.style.height = "auto";
    el.style.height = Math.max(el.scrollHeight + 4, 110) + "px";
  }

  attachTools("caption", caption, captionField);
  attachTools("lyrics", lyrics, lyricsField);

  // --- C) Tumunu Sifirla + Geri Al ---
  const bResetAll = document.getElementById("compose-reset-all");
  const bResetUndo = document.getElementById("compose-reset-undo");
  bResetAll.addEventListener("click", () => {
    if (!titleInput.value && !caption.value && !lyrics.value) return;
    undoMem.all = { title: titleInput.value, caption: caption.value, lyrics: lyrics.value };
    titleInput.value = "";
    caption.value = "";
    lyrics.value = "";
    try { localStorage.removeItem(TITLE_KEY); } catch {}
    caption.dispatchEvent(new Event("input", { bubbles: true }));
    lyrics.dispatchEvent(new Event("input", { bubbles: true }));
    bResetUndo.hidden = false;
  });
  bResetUndo.addEventListener("click", () => {
    if (!undoMem.all) return;
    titleInput.value = undoMem.all.title;
    caption.value = undoMem.all.caption;
    lyrics.value = undoMem.all.lyrics;
    undoMem.all = null;
    try { localStorage.setItem(TITLE_KEY, titleInput.value); } catch {}
    caption.dispatchEvent(new Event("input", { bubbles: true }));
    lyrics.dispatchEvent(new Event("input", { bubbles: true }));
    bResetUndo.hidden = true;
  });

  // --- D) Tek Tik Bolum Etiketi Cubugu + 4.096 Canli Karakter Sayaci ---
  const tagBar = document.createElement("div");
  tagBar.className = "compose-tag-bar";
  tagBar.setAttribute("role", "group");
  tagBar.setAttribute("data-i18n-attr", "aria-label:compose.sections");
  for (const tag of TAGS) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "quiet compose-tag-chip";
    chip.textContent = tag;
    chip.addEventListener("click", () => {
      const start = lyrics.selectionStart ?? lyrics.value.length;
      const end = lyrics.selectionEnd ?? lyrics.value.length;
      const before = lyrics.value.slice(0, start);
      const after = lyrics.value.slice(end);
      const lead = before.length && !before.endsWith("\n\n") ? (before.endsWith("\n") ? "\n" : "\n\n") : "";
      const trail = after.length && !after.startsWith("\n") ? "\n" : "\n";
      const insert = lead + tag + trail;
      lyrics.value = before + insert + after;
      const caret = (before + insert).length;
      lyrics.focus();
      lyrics.setSelectionRange(caret, caret);
      lyrics.dispatchEvent(new Event("input", { bubbles: true }));
      if (lyrics.classList.contains("is-expanded")) autoFit(lyrics);
    });
    tagBar.appendChild(chip);
  }

  const counter = document.createElement("div");
  counter.id = "compose-char-counter";
  counter.className = "compose-counter hint";

  const lyricsNote = document.getElementById("lyrics-note");
  lyricsField.insertBefore(tagBar, lyricsNote || null);
  lyricsField.insertBefore(counter, lyricsNote || null);

  function updateCounter() {
    const used = caption.value.length + lyrics.value.length;
    counter.textContent = `${used} / ${LIMIT}`;
    counter.classList.toggle("is-warn", used >= 3600 && used <= LIMIT);
    counter.classList.toggle("is-over", used > LIMIT);
    counter.title = t("compose.counter", { used, limit: LIMIT });
  }

  function refreshLabels() {
    titleRow.querySelectorAll("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll("#compose-title-row [data-i18n-attr], .compose-mini-bar [data-i18n-attr], .compose-tag-bar[data-i18n-attr]").forEach(el => {
      for (const pair of el.dataset.i18nAttr.split(";")) {
        const [attr, key] = pair.split(":");
        el.setAttribute(attr, t(key));
      }
    });
    updateCounter();
  }

  // --- E) Sarki olustugunda girilen Sarki Adini otomatik uygula ---
  form.addEventListener("submit", async () => {
    const desired = titleInput.value.trim();
    if (!desired) return;
    let beforeIds = new Set();
    try {
      const r = await fetch("/api/sessions?limit=30");
      if (r.ok) {
        const data = await r.json();
        for (const s of (data.sessions || [])) beforeIds.add(s.id);
      }
    } catch { return; }

    for (let i = 0; i < 12; i++) {
      await new Promise(res => setTimeout(res, 1000));
      try {
        const r = await fetch("/api/sessions?limit=30");
        if (!r.ok) continue;
        const data = await r.json();
        const fresh = (data.sessions || []).find(s => !beforeIds.has(s.id));
        if (fresh) {
          await fetch(`/api/sessions/${encodeURIComponent(fresh.id)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title: desired })
          });
          break;
        }
      } catch {}
    }
  });

  refreshLabels();
  new MutationObserver(() => refreshLabels()).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", setupComposeTools);
} else {
  setupComposeTools();
}
