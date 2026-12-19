// External LLM assistant: inline lyrics expansion, media-to-song, and API profiles.
import { api, toast, showError } from "/core.js";
import { t } from "/i18n.js";

const $ = (id) => document.getElementById(id);

function activeId() {
  return document.getElementById("download")?.dataset.session || null;
}

  }
});

// ============================================================================
// 7. Inline AI Songwriting + Settings LLM Multi-Profile Config (1:1 ACE-Music)
// ============================================================================
const LLM_DEFAULTS = {
  ollama: { baseUrl: "http://127.0.0.1:11434/v1", model: "qwen2.5:7b", keyLabelKey: "studio.llm_api_key_ollama" },
  openai: { baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", keyLabel: "API Key" },
  anthropic: { baseUrl: "https://api.anthropic.com", model: "claude-sonnet-4-20250514", keyLabel: "API Key" },
};

let llmConfigState = { activeProfileId: "", profiles: [] };
const llmUi = { editingId: null, editingMaskedKey: "", fetchSeq: 0 };
const lyricsAi = { undo: [], redo: [], abort: null };

function getComposerField(name) {
  return document.querySelector(`#form [name="${name}"]`);
}

function resolveLlmSubmitKey(raw) {
  const s = (raw || "").trim();
  return llmUi.editingId && llmUi.editingMaskedKey && s === llmUi.editingMaskedKey ? "" : s;
}

function showLlmTestResult(res) {
  const el = $("llm-test-result");
  if (!el) return;
  if (!res) { el.hidden = true; return; }
  el.hidden = false;
  el.className = `llm-test-banner ${res.ok ? "ok" : "err"}`;
  el.textContent = res.ok
    ? `${res.message || t("studio.llm_conn_ok")}${res.latencyMs != null ? ` (${res.latencyMs}ms)` : ""}`
    : t("studio.llm_conn_fail", { error: res.error || t("studio.llm_unknown_err") });
}

function syncLlmSummaryUI() {
  const active = (llmConfigState.profiles || []).find((p) => p.id === llmConfigState.activeProfileId) || null;
  if ($("llm-settings-summary")) {
    $("llm-settings-summary").textContent = active ? `${active.model || active.name} (${active.provider})` : t("studio.llm_unconfigured");
  }
  const fab = $("btn-lyrics-ai");
  if (fab) {
    fab.title = active ? `${t("studio.ai_fab_title")} (${active.model || active.name})` : t("studio.ai_fab_unconfigured");
  }
}

function resetLlmModelSelect() {
  const sel = $("llm-model-select");
  const inp = $("llm-model");
  if (sel) { sel.replaceChildren(); sel.hidden = true; }
  if (inp) inp.hidden = false;
}

function closeLlmForm() {
  llmUi.editingId = null;
  llmUi.editingMaskedKey = "";
  if ($("llm-form")) $("llm-form").hidden = true;
  if ($("llm-models-error")) $("llm-models-error").hidden = true;
}

let llmAutoFetchTimer = null;
function scheduleAutoFetchModels(delayMs = 450) {
  clearTimeout(llmAutoFetchTimer);
  llmAutoFetchTimer = setTimeout(() => {
    if ($("llm-form")?.hidden) return;
    const baseUrl = $("llm-base-url")?.value.trim() || "";
    const provider = $("llm-provider")?.value || "openai";
    const key = resolveLlmSubmitKey($("llm-api-key")?.value || "");
    if (!/^https?:\/\/.+/i.test(baseUrl)) return;
    if (provider !== "ollama" && !key && !llmUi.editingId) return;
    fetchLlmModels({ silent: true });
  }, delayMs);
}

async function fetchLlmModels(opts = {}) {
  const baseUrl = $("llm-base-url")?.value.trim() || "";
  if (!/^https?:\/\/.+/i.test(baseUrl)) {
    if (!opts.silent && $("llm-models-error")) {
      $("llm-models-error").textContent = t("studio.llm_invalid_url");
      $("llm-models-error").hidden = false;
    }
    return;
  }
  const seq = ++llmUi.fetchSeq;
  const btn = $("btn-llm-fetch-models");
  if (btn) { btn.disabled = true; btn.textContent = t("studio.llm_fetching"); }
  if ($("llm-models-error")) $("llm-models-error").hidden = true;
  try {
    const data = await api("/api/studio/llm/models", {
      method: "POST",
      json: {
        ...(llmUi.editingId ? { id: llmUi.editingId } : {}),
        provider: $("llm-provider").value,
        baseUrl,
        apiKey: resolveLlmSubmitKey($("llm-api-key").value),
      },
    });
    if (seq !== llmUi.fetchSeq) return;
    const models = Array.isArray(data.models) ? data.models : [];
    const sel = $("llm-model-select");
    const inp = $("llm-model");
    if (models.length && sel && inp) {
      sel.replaceChildren();
      for (const m of models) {
        const opt = document.createElement("option");
        opt.value = m;
        opt.textContent = m;
        sel.appendChild(opt);
      }
      const customOpt = document.createElement("option");
      customOpt.value = "__custom__";
      customOpt.textContent = t("studio.llm_custom_model");
      sel.appendChild(customOpt);
      const cur = inp.value.trim();
      const picked = cur && models.includes(cur) ? cur : models[0];
      sel.value = picked;
      inp.value = picked;
      sel.hidden = false;
      inp.hidden = true;
    } else {
      resetLlmModelSelect();
      if (!opts.silent && $("llm-models-error")) {
        $("llm-models-error").textContent = t("studio.llm_no_models");
        $("llm-models-error").hidden = false;
      }
    }
  } catch (err) {
    if (seq !== llmUi.fetchSeq) return;
    resetLlmModelSelect();
    if (!opts.silent && $("llm-models-error")) {
      $("llm-models-error").textContent = err.message || String(err);
      $("llm-models-error").hidden = false;
    }
  } finally {
    if (seq === llmUi.fetchSeq && btn) {
      btn.disabled = false;
      btn.textContent = t("studio.llm_refresh");
    }
  }
}

function openLlmForm(profile = null) {
  showLlmTestResult(null);
  if ($("llm-models-error")) $("llm-models-error").hidden = true;
  resetLlmModelSelect();
  if (profile) {
    llmUi.editingId = profile.id;
    llmUi.editingMaskedKey = profile.apiKeyMasked || "";
    $("llm-form-title").textContent = t("studio.llm_edit_title");
    $("llm-name").value = profile.name || "";
    $("llm-provider").value = profile.provider || "openai";
    $("llm-base-url").value = profile.baseUrl || "";
    $("llm-api-key").type = profile.apiKeyMasked ? "text" : "password";
    $("llm-api-key").value = profile.apiKeyMasked || "";
    $("llm-api-key-label").textContent = t("studio.llm_api_key_keep");
    $("llm-model").value = profile.model || "";
  } else {
    llmUi.editingId = null;
    llmUi.editingMaskedKey = "";
    $("llm-form-title").textContent = t("studio.llm_add_title");
    $("llm-name").value = "";
    $("llm-provider").value = "ollama";
    $("llm-base-url").value = LLM_DEFAULTS.ollama.baseUrl;
    $("llm-api-key").type = "password";
    $("llm-api-key").value = "";
    $("llm-api-key-label").textContent = t(LLM_DEFAULTS.ollama.keyLabelKey);
    $("llm-model").value = LLM_DEFAULTS.ollama.model;
  }
  $("llm-form").hidden = false;
  scheduleAutoFetchModels(60);
}

async function runLlmTest(payload) {
  showLlmTestResult({ ok: true, message: t("studio.llm_testing") });
  try {
    const res = await api("/api/studio/llm/test", { method: "POST", json: payload });
    showLlmTestResult(res);
  } catch (err) {
    showLlmTestResult({ ok: false, error: err.message || String(err) });
  }
}

function renderLlmProfiles() {
  const list = $("llm-profile-list");
  if (!list) return;
  list.replaceChildren();
  if (!llmConfigState.profiles?.length) {
    const empty = document.createElement("div");
    empty.className = "hint";
    empty.style.cssText = "font-size:11.5px;padding:6px 2px;";
    empty.textContent = t("studio.llm_empty");
    list.appendChild(empty);
    return;
  }
  for (const p of llmConfigState.profiles) {
    const active = p.id === llmConfigState.activeProfileId;
    const card = document.createElement("div");
    card.className = `llm-profile-card${active ? " active" : ""}`;
    const main = document.createElement("div");
    main.className = "llm-profile-main";
    const row = document.createElement("div");
    row.className = "llm-profile-title-row";
    const title = document.createElement("span");
    title.className = "llm-profile-title";
    title.textContent = p.model || p.name;
    const provTag = document.createElement("span");
    provTag.className = "llm-tag";
    provTag.textContent = p.provider;
    row.append(title, provTag);
    if (active) {
      const cur = document.createElement("span");
      cur.className = "llm-tag current";
      cur.textContent = t("studio.llm_current");
      row.appendChild(cur);
    }
    const sub = document.createElement("div");
    sub.className = "llm-profile-sub";
    sub.textContent = `${p.name && p.name !== p.model ? `${p.name} · ` : ""}${p.baseUrl}${p.hasApiKey ? ` · ${p.apiKeyMasked}` : ""}`;
    main.append(row, sub);

    const acts = document.createElement("div");
    acts.className = "llm-profile-actions";
    const btnTest = document.createElement("button");
    btnTest.type = "button";
    btnTest.className = "llm-mini-btn";
    btnTest.textContent = t("studio.llm_btn_test");
    btnTest.onclick = () => runLlmTest({ id: p.id, provider: p.provider });
    acts.appendChild(btnTest);

    if (!active) {
      const btnUse = document.createElement("button");
      btnUse.type = "button";
      btnUse.className = "llm-mini-btn use";
      btnUse.textContent = t("studio.llm_btn_use");
      btnUse.onclick = async () => {
        try {
          llmConfigState = await api("/api/studio/llm/config/activate", { method: "POST", json: { id: p.id } });
          syncLlmSummaryUI();
          renderLlmProfiles();
        } catch (err) { showLlmTestResult({ ok: false, error: err.message }); }
      };
      acts.appendChild(btnUse);
    }

    const btnEdit = document.createElement("button");
    btnEdit.type = "button";
    btnEdit.className = "llm-mini-btn";
    btnEdit.textContent = t("studio.llm_btn_edit");
    btnEdit.onclick = () => openLlmForm(p);

    const btnDel = document.createElement("button");
    btnDel.type = "button";
    btnDel.className = "llm-mini-btn danger";
    btnDel.textContent = t("studio.ai_delete");
    btnDel.onclick = async () => {
      try {
        llmConfigState = await api("/api/studio/llm/config/delete", { method: "POST", json: { id: p.id } });
        if (llmUi.editingId === p.id) closeLlmForm();
        syncLlmSummaryUI();
        renderLlmProfiles();
      } catch (err) { showLlmTestResult({ ok: false, error: err.message }); }
    };
    acts.append(btnEdit, btnDel);
    card.append(main, acts);
    list.appendChild(card);
  }
}

async function loadAiProfiles() {
  try {
    llmConfigState = await api("/api/studio/llm/config");
    syncLlmSummaryUI();
    renderLlmProfiles();
  } catch { /* ignore if unavailable */ }
}

function openLlmSettings(openFormIfEmpty = false) {
  $("ai-dialog")?.close();
  $("settings-open")?.click();
  if ($("llm-settings-details")) $("llm-settings-details").open = true;
  loadAiProfiles().then(() => {
    if (openFormIfEmpty && !llmConfigState.profiles?.length) openLlmForm(null);
  });
  requestAnimationFrame(() => $("llm-settings")?.scrollIntoView({ behavior: "smooth", block: "start" }));
}

function syncLyricsHistoryBtns() {
  if ($("btn-lyrics-undo")) $("btn-lyrics-undo").hidden = lyricsAi.undo.length === 0;
  if ($("btn-lyrics-redo")) $("btn-lyrics-redo").hidden = lyricsAi.redo.length === 0;
}

function setLyricsAiLoading(loading) {
  if ($("lyrics-ai-skeleton")) $("lyrics-ai-skeleton").hidden = !loading;
  if ($("btn-lyrics-ai-send")) $("btn-lyrics-ai-send").classList.toggle("loading", loading);
}

function applyComposerDraft(res, { overwriteCaption = false } = {}) {
  const lyr = getComposerField("lyrics");
  const cap = getComposerField("caption");
  const bpm = getComposerField("bpm");
  const key = getComposerField("keyscale");
  const lang = getComposerField("language");
  if (lyr && res.lyrics) {
    if (lyr.value !== res.lyrics) {
      lyricsAi.undo.push(lyr.value);
      if (lyricsAi.undo.length > 20) lyricsAi.undo.shift();
      lyricsAi.redo = [];
      syncLyricsHistoryBtns();
    }
    lyr.value = res.lyrics;
    lyr.dispatchEvent(new Event("input", { bubbles: true }));
  }
  if (cap && res.caption && (overwriteCaption || !cap.value.trim())) {
    cap.value = res.caption;
    cap.dispatchEvent(new Event("input", { bubbles: true }));
  }
  if (bpm && !bpm.value && res.bpm) {
    bpm.value = String(res.bpm);
    bpm.dispatchEvent(new Event("input", { bubbles: true }));
  }
  if (key && !key.value && res.keyscale) {
    key.value = res.keyscale;
    key.dispatchEvent(new Event("change", { bubbles: true }));
  }
  if (lang && !lang.value && res.language) {
    lang.value = res.language;
    lang.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

async function toggleLyricsAiBar(forceOpen) {
  const bar = $("lyrics-ai-bar");
  const fab = $("btn-lyrics-ai");
  if (!bar || !fab) return;
  const open = typeof forceOpen === "boolean" ? forceOpen : bar.hidden;
  if (open && !llmConfigState.activeProfileId) {
    await loadAiProfiles();
    if (!llmConfigState.activeProfileId) {
      openLlmSettings(true);
      showLlmTestResult({ ok: false, error: t("studio.llm_need_profile") });
      return;
    }
  }
  bar.hidden = !open;
  fab.classList.toggle("active", open);
  if (open) $("lyrics-ai-prompt")?.focus();
}

async function runInlineLyricsAi(customPrompt) {
  if (lyricsAi.abort) {
    lyricsAi.abort.abort();
    return;
  }
  const promptEl = $("lyrics-ai-prompt");
  const idea = (customPrompt ?? promptEl?.value ?? "").trim();
  if (!idea) {
    promptEl?.focus();
    return;
  }
  if (promptEl && customPrompt !== undefined) promptEl.value = customPrompt;
  if (!llmConfigState.activeProfileId) {
    await toggleLyricsAiBar(true);
    return;
  }
  const ac = new AbortController();
  lyricsAi.abort = ac;
  setLyricsAiLoading(true);
  try {
    const res = await api("/api/studio/llm/inspire", {
      method: "POST",
      signal: ac.signal,
      json: {
        prompt: idea,
        instrumental: false,
        style_hint: getComposerField("caption")?.value.trim() || "",
        existing_lyrics: getComposerField("lyrics")?.value.trim() || "",
      },
    });
    applyComposerDraft(res);
    toggleLyricsAiBar(false);
  } catch (err) {
    if (err?.name !== "AbortError") showError(err);
  } finally {
    if (lyricsAi.abort === ac) lyricsAi.abort = null;
    setLyricsAiLoading(false);
  }
}

$("btn-lyrics-ai")?.addEventListener("click", () => toggleLyricsAiBar());
$("btn-lyrics-ai-send")?.addEventListener("click", () => runInlineLyricsAi());
$("lyrics-ai-prompt")?.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    runInlineLyricsAi();
  }
});
document.querySelectorAll(".lyrics-ai-chip").forEach((btn) => {
  btn.addEventListener("click", () => runInlineLyricsAi(btn.dataset.prompt || btn.textContent.trim()));
});
$("btn-lyrics-undo")?.addEventListener("click", () => {
  const lyr = getComposerField("lyrics");
  if (!lyricsAi.undo.length || !lyr) return;
  lyricsAi.redo.push(lyr.value);
  lyr.value = lyricsAi.undo.pop();
  lyr.dispatchEvent(new Event("input", { bubbles: true }));
  syncLyricsHistoryBtns();
});
$("btn-lyrics-redo")?.addEventListener("click", () => {
  const lyr = getComposerField("lyrics");
  if (!lyricsAi.redo.length || !lyr) return;
  lyricsAi.undo.push(lyr.value);
  lyr.value = lyricsAi.redo.pop();
  lyr.dispatchEvent(new Event("input", { bubbles: true }));
  syncLyricsHistoryBtns();
});

let mediaThemeIdx = 0;

function openMediaSongModal() {
  const themes = t("studio.media_theme_list").split("|");
  mediaThemeIdx = (mediaThemeIdx + 1) % themes.length;
  const themeEl = $("media-theme-word");
  if (themeEl) {
    const preset = themes[mediaThemeIdx] || t("studio.media_theme_default");
    themeEl.placeholder = preset;
    if (!themeEl.dataset.custom) themeEl.value = preset;
  }
  if ($("media-upload-status")) $("media-upload-status").textContent = t("studio.media_drop");
  $("media-upload-dropzone")?.classList.remove("loading");
  $("ai-dialog")?.showModal();
}

function imageFileToDataUrl(file, maxSide = 1024) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(t("studio.media_img_err", { name: file.name }))); };
    img.src = url;
  });
}

function videoFileToKeyframes(file, maxFrames = 3) {
  return new Promise((resolve, reject) => {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    const url = URL.createObjectURL(file);
    v.onloadedmetadata = async () => {
      const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 1;
      const ratios = maxFrames === 1 ? [0.2] : [0.15, 0.5, 0.85].slice(0, maxFrames);
      const frames = [];
      for (const r of ratios) {
        await new Promise((resSeek) => {
          v.onseeked = () => resSeek();
          v.currentTime = Math.min(dur - 0.05, Math.max(0, dur * r));
        });
        const scale = Math.min(1, 960 / Math.max(v.videoWidth || 640, v.videoHeight || 360));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round((v.videoWidth || 640) * scale));
        c.height = Math.max(1, Math.round((v.videoHeight || 360) * scale));
        c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
        frames.push(c.toDataURL("image/jpeg", 0.82));
      }
      URL.revokeObjectURL(url);
      resolve(frames);
    };
    v.onerror = () => { URL.revokeObjectURL(url); reject(new Error(t("studio.media_vid_err", { name: file.name }))); };
    v.src = url;
  });
}

async function handleMediaUploadFiles(fileList) {
  const files = Array.from(fileList || []).slice(0, 4);
  if (!files.length) return;
  const dz = $("media-upload-dropzone");
  const statusEl = $("media-upload-status");
  try {
    dz?.classList.add("loading");
    if (statusEl) statusEl.textContent = t("studio.media_analyzing");
    const images = [];
    for (const f of files) {
      if (f.type.startsWith("video/")) {
        const frames = await videoFileToKeyframes(f, files.length === 1 ? 3 : 1);
        images.push(...frames);
      } else if (f.type.startsWith("image/")) {
        images.push(await imageFileToDataUrl(f));
      }
    }
    if (!images.length) throw new Error(t("studio.media_need_file"));
    const res = await api("/api/studio/llm/analyze-media", {
      method: "POST",
      json: {
        images: images.slice(0, 4),
        hint: ($("media-theme-word")?.value || "").trim() || $("media-theme-word")?.placeholder || "",
      },
    });
    $("ai-dialog")?.close();
    applyComposerDraft(res, { overwriteCaption: true });
    getComposerField("caption")?.focus();
  } catch (err) {
    if (statusEl) statusEl.textContent = t("studio.media_drop");
    showError(err);
  } finally {
    dz?.classList.remove("loading");
  }
}

$("ai-media-cfg-link")?.addEventListener("click", () => openLlmSettings(true));
$("lyrics-ai-media-open")?.addEventListener("click", openMediaSongModal);
$("media-theme-word")?.addEventListener("input", (e) => {
  e.target.dataset.custom = e.target.value.trim() ? "1" : "";
});
$("media-theme-word")?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); e.target.blur(); }
});
{
  const dz = $("media-upload-dropzone");
  if (dz) {
    dz.addEventListener("click", () => $("media-upload-input")?.click());
    dz.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("media-upload-input")?.click(); } });
    dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("dragover"); });
    dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
    dz.addEventListener("drop", (e) => {
      e.preventDefault();
      dz.classList.remove("dragover");
      handleMediaUploadFiles(e.dataTransfer?.files);
    });
  }
  $("media-upload-input")?.addEventListener("change", (e) => {
    const files = e.target.files;
    handleMediaUploadFiles(files);
    e.target.value = "";
  });
}

$("settings-open")?.addEventListener("click", () => loadAiProfiles());
$("btn-llm-add")?.addEventListener("click", () => openLlmForm(null));
$("btn-llm-cancel")?.addEventListener("click", closeLlmForm);
$("llm-model-select")?.addEventListener("change", () => {
  const val = $("llm-model-select").value;
  if (val === "__custom__") {
    $("llm-model-select").hidden = true;
    $("llm-model").hidden = false;
    $("llm-model").focus();
  } else {
    $("llm-model").value = val;
  }
});
$("llm-provider")?.addEventListener("change", () => {
  const p = $("llm-provider").value;
  const def = LLM_DEFAULTS[p] || LLM_DEFAULTS.openai;
  resetLlmModelSelect();
  if (!llmUi.editingId) {
    $("llm-base-url").value = def.baseUrl;
    $("llm-model").value = def.model;
    $("llm-api-key-label").textContent = def.keyLabel;
  }
  scheduleAutoFetchModels(120);
});
$("llm-base-url")?.addEventListener("input", () => scheduleAutoFetchModels(500));
$("llm-base-url")?.addEventListener("change", () => scheduleAutoFetchModels(50));
$("llm-api-key")?.addEventListener("input", () => {
  if (llmUi.editingMaskedKey && $("llm-api-key").value !== llmUi.editingMaskedKey) {
    $("llm-api-key").type = "password";
  }
  scheduleAutoFetchModels(500);
});
$("llm-api-key")?.addEventListener("change", () => scheduleAutoFetchModels(50));
$("btn-llm-fetch-models")?.addEventListener("click", () => fetchLlmModels({ silent: false }));
$("btn-llm-test")?.addEventListener("click", () => runLlmTest({
  ...(llmUi.editingId ? { id: llmUi.editingId } : {}),
  provider: $("llm-provider").value,
  baseUrl: $("llm-base-url").value.trim(),
  apiKey: resolveLlmSubmitKey($("llm-api-key").value),
  model: $("llm-model").value.trim(),
}));
$("btn-llm-save")?.addEventListener("click", async () => {
  const btn = $("btn-llm-save");
  btn.disabled = true;
  try {
    llmConfigState = await api("/api/studio/llm/config/save", {
      method: "POST",
      json: {
        ...(llmUi.editingId ? { id: llmUi.editingId } : {}),
        name: $("llm-name").value.trim(),
        provider: $("llm-provider").value,
        baseUrl: $("llm-base-url").value.trim(),
        apiKey: resolveLlmSubmitKey($("llm-api-key").value),
        model: $("llm-model").value.trim(),
        activate: true,
      },
    });
    closeLlmForm();
    syncLlmSummaryUI();
    renderLlmProfiles();
    showLlmTestResult({ ok: true, message: t("studio.llm_saved_active") });
  } catch (err) {
    showLlmTestResult({ ok: false, error: err.message || String(err) });
  } finally {
    btn.disabled = false;
  }
});

// Preload LLM config on page boot so clicking the sparkle FAB knows immediately if a model is ready

document.querySelectorAll(".studio-dlg-close").forEach((btn) => {
  btn.addEventListener("click", () => btn.closest("dialog")?.close());
});

window.addEventListener("acemusic:language", () => {
  renderLlmProfiles();
});
