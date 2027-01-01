// The window in which the running model is given a LoRA, or loses it.
import {$} from "/dom.js";
import {serverText, t} from "/i18n.js";
import {LoraSearch} from "/lora-search.js";
import {modelId, modelName, modelOf} from "/song-options.js";

let page, finder;

// The community opens externally. A local path is never part of the search.
async function openLora() {
  const running=page.info();
  const dialog=$("lora-dialog");
  const notice=$("lora-notice");
  const path=$("lora-path");
  const scale=$("lora-scale");
  const ditPath=$("dit-lora-path");
  const ditScale=$("dit-lora-scale");
  const load=$("lora-load");
  const remove=$("lora-remove");
  const cancel=$("lora-cancel");
  const model=modelId(running), {lora}=modelOf(running);
  $("lora-title").textContent=(modelName({...running,model},t)?.label||model)+" · LoRA";
  $("lora-community").href="https://huggingface.co/models?search="+encodeURIComponent(lora.search(running));
  // Flash takes one adapter for each of its two models. C++ audio cannot load the DiT one.
  const dit=Boolean(lora.dit?.(running));
  $("lora-lm").hidden=$("dit-lora").hidden=!dit;
  path.required=!dit;
  path.value=ditPath.value="";
  scale.value=running?.lora?.scale??1;
  ditScale.value=running?.dit_lora?.scale??1;
  notice.textContent="";
  remove.hidden=$("lora-find").hidden=true;
  const fields=[load,path,scale,ditPath,ditScale];
  for (const field of fields) field.disabled=true;
  cancel.disabled=false;
  cancel.onclick=()=>dialog.close();
  dialog.oncancel=event=>{ if (cancel.disabled) event.preventDefault(); };
  dialog.showModal();
  try {
    const launch=await (await page.api("/api/launch")).json();
    if (launch.model_source==="cli") {
      notice.textContent=t("settings.launch.restart");
      return;
    }
    const saved=launch.saved||{};
    path.value=saved.lora||"";
    scale.value=saved.lora_scale??1;
    ditPath.value=saved.dit_lora||"";
    ditScale.value=saved.dit_lora_scale??1;
    remove.hidden=!saved.lora && !saved.dit_lora;
    for (const field of [...fields,remove]) field.disabled=false;
    notice.textContent=page.info()?.lora_error || t("lora.restart");
    $("lora-find").hidden=false;
    void finder.start();
    path.focus();
    const apply=async(unload)=>{
      if (load.disabled) return;
      const next={mode:"auto",...saved};
      const set=(slot,input,strength)=>{
        // An empty path unloads that adapter. Explicit null reaches the service as an edit.
        next[slot]=unload ? null : input.value.trim()||null;
        if (next[slot]) next[slot+"_scale"]=Number(strength.value);
        else delete next[slot+"_scale"];
      };
      set("lora",path,scale);
      if (dit) set("dit_lora",ditPath,ditScale);
      load.disabled=remove.disabled=cancel.disabled=true;
      try {
        const {models,audio}=await (await page.api("/api/settings")).json();
        await page.api("/api/settings",{models,audio,launch:next});
        notice.textContent=t("settings.restarting");
        page.restart({waitForLoRA:true});
      } catch (failure) {
        notice.textContent=serverText(failure.message);
        load.disabled=remove.disabled=cancel.disabled=false;
      }
    };
    $("lora-form").onsubmit=event=>{ event.preventDefault(); return apply(false); };
    remove.onclick=()=>apply(true);
  } catch (failure) {
    notice.textContent=failure.status===404 ? t("settings.upstream") : serverText(failure.message);
  }
}

/** `of` is the page: how it asks the service, what it knows of the running model, and how it waits for a restart. */
export function setupLora(of) {
  page=of;
  finder=new LoraSearch({ask:async(path,body)=>(await page.api(path,body)).json(),
    use:({slot,path})=>{ $(slot==="dit_lora"?"dit-lora-path":"lora-path").value=path; }});
  $("lora-dialog").addEventListener("close",()=>finder.leave());
  $("lora-open").onclick=openLora;
}
