// Partial audio patching inside #retake-panel.
import { api, toast, showError } from "/core.js";
import { t } from "/i18n.js";

const $ = (id) => document.getElementById(id);

let currentVersion = null;

function activeId() {
  return currentVersion?.id || $("download")?.dataset.session || null;
}

function isPlanOnly(v) {
  return v?.options && v.options.audio === false;
}

function isNonMusic(v) {
  return ["tts", "sfx"].includes(v?.options?.audio_kind);
}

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

window.addEventListener("studio:session", (e) => {
  currentVersion = e.detail || null;
  const sid = activeId();
  const disabled = !sid || isPlanOnly(currentVersion) || isNonMusic(currentVersion);
  if ($("patch-run")) $("patch-run").disabled = disabled;
  const patchPreview = $("patch-preview");
  if (patchPreview) {
    patchPreview.pause();
    patchPreview.removeAttribute("src");
    patchPreview.hidden = true;
  }
  if ($("patch-src") && sid) $("patch-src").value = sid;
});
