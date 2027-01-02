// Settings › Models: how the models run. Saving restarts the service with them; the page
// reloads once it answers again.
import {$, DESKTOP} from "/dom.js";
import {t} from "/i18n.js";
import {MODELS, modelId, modelOf} from "/song-options.js";

let page;
export let launchPlan=null;         // how the service was started, once it is known

/** The file a background service writes to; a service run in a terminal writes there instead. */
export const showServiceLog=()=>{
  const line=$("service-log"), path=launchPlan?.log;
  line.hidden=!path;
  line.textContent=path ? t("model.failed.log",{path}) : "";
};

export const LAUNCH_SWITCHES=["low_vram","split_vocab","decoder_half"];
// The cap only applies while the audio models take turns.
const showAudioBudget=()=>{
  $("launch-audio_vram_gib").disabled=!$("launch-low_vram").checked;
};
export const launchMode=()=>document.querySelector('input[name="launch-mode"]:checked')?.value;
// On Apple silicon only streamed or staged is chosen; the precision has its own switch.
const launchMlx=()=>launchPlan?.recommended?.runtime==="mlx";
// An empty precision, memory share or cache size keeps the recommendation's. The cache is
// entered in MiB; a byte count divided by a power of two converts back exactly.
const fillLaunch=(choices)=>{
  $("launch-precision").value=choices.precision ?? "";
  $("launch-staged").value=String(Boolean(choices.staged));
  LAUNCH_SWITCHES.forEach((name)=>{ $(`launch-${name}`).checked=Boolean(choices[name]); });
  $("launch-audio_vram_gib").value=choices.audio_vram_gib ?? "";
  $("launch-gpu_memory_utilization").value=choices.gpu_memory_utilization ?? "";
  $("launch-kv_cache_mib").value=choices.kv_cache_memory_bytes ? String(choices.kv_cache_memory_bytes/2**20) : "";
  showAudioBudget();
};
const recommendedChoices=()=>({...launchPlan.recommended,precision:"",gpu_memory_utilization:null,kv_cache_memory_bytes:null});
// The form edits what was saved; the runtime readout above it shows what this launch applied.
const savedChoices=(found)=>{
  const saved=found.saved||{};
  return {...found.recommended,...saved,precision:saved.precision,
    gpu_memory_utilization:saved.gpu_memory_utilization,kv_cache_memory_bytes:saved.kv_cache_memory_bytes};
};
const showLaunchMode=()=>{
  const manual=launchMode()==="manual";
  // The recommendation is shown, greyed, while it is the one in use.
  if (!manual && launchPlan?.recommended) fillLaunch(recommendedChoices());
  $("launch-manual").disabled=!manual;
};
// The GPU the models run on, as the service picks it: the first whose vendor has a plan.
// Windows lists an integrated adapter before the discrete one.
export const planningGpu=(gpus=[])=>gpus.find((gpu)=>["nvidia","apple","amd","musa"].includes(gpu.vendor))||gpus[0];
// Where there are several cards, the one that all models of this computer run on.
function showCards({gpu,hardware}) {
  const list=$("launch-gpu");
  $("launch-gpu-row").hidden=!gpu;
  if (!gpu) return;
  const auto=new Option(t("settings.gpu.auto"),"");
  auto.dataset.i18n="settings.gpu.auto";
  const cards=[...hardware.gpus].sort((a,b)=>a.index-b.index).map((one)=>new Option(
    [one.name,`${(one.total_bytes/2**30).toFixed(0)} GiB`,one.outdated&&t("settings.gpu.outdated")].filter(Boolean).join(" · "),one.index));
  list.replaceChildren(auto,...cards);
  list.value=gpu.fixed ? hardware.gpus[0].index : gpu.chosen??"";
  list.disabled=gpu.fixed;
}
/** The card to save, where it can be chosen: its number, or null to leave it to the service. */
export const launchCard=()=>{
  const list=$("launch-gpu");
  return !launchPlan?.gpu||list.disabled ? {} : {gpu:list.value==="" ? null : Number(list.value)};
};
function showGenerationModel(found) {
  const model=$("launch-model"), models=Object.values(MODELS);
  model.value=modelId(found);
  const inputs=[model];
  for(const {panel,show} of models) {
    if(!show) continue;
    show($,found);
    inputs.push(...$(panel).querySelectorAll("select"));
  }
  const update=()=>{
    const chosen=modelOf({model:model.value});
    for(const one of models) {
      const {panel,install}=one;
      if(panel) $(panel).hidden=one!==chosen;
      if(!install) continue;
      const line=$(install.line), recipe=one.recipe($);
      line.hidden=DESKTOP||Boolean(install.done(found,recipe));
      if(install.command) line.textContent=install.command(recipe);
    }
    const note=$("directories-note");
    if(note.dataset.i18n!=="settings.upstream") {
      if(chosen.note) {
        delete note.dataset.i18n;
        note.textContent=chosen.note($,t);
      } else {
        note.dataset.i18n="settings.hint";
        note.textContent=t("settings.hint");
      }
    }
  };
  // Mirror the native radio group into the same launch value used for saving and Setup.
  for (const radio of document.querySelectorAll('input[name="generation-model"]')) {
    radio.checked=radio.value===model.value;
    radio.disabled=found.model_source==="cli";
    radio.onchange=()=>{
      if (!radio.checked) return;
      model.value=radio.value;
      update();
    };
  }
  for (const input of inputs) {
    input.disabled=found.model_source==="cli";
    input.onchange=update;
  }
  update();
}
export const showLaunch=(found)=>{
  launchPlan=found;
  if (found.lora_error) page.error(t("lora.failed")+" "+found.lora_error);
  if (found.model_restored) {
    const log = found.log ? " " + t("model.failed.log", {path: found.log}) : "";
    page.error(t("model.restored") + log);
  }
  showGenerationModel(found);
  showCards(found);
  showServiceLog();
  const depth=$("launch-loop-depth");
  depth.value=String(found.loop_depth ?? 2);
  depth.disabled=["cli","env"].includes(found.loop_depth_source);
  $("launch-settings").hidden=false;
  // Depth still applies to runtimes without a hardware recommendation.
  if (!found.recommended) {
    document.querySelectorAll('input[name="launch-mode"]').forEach((input)=>{ input.closest("label").hidden=true; });
    $("launch-manual").hidden=true;
    return;
  }
  const plan=found.recommended;
  const gpu=planningGpu(found.hardware?.gpus);
  $("launch-device").textContent=gpu?.total_bytes ? `${gpu.name} · ${(gpu.total_bytes/2**30).toFixed(1)} GiB` : gpu?.name||"";
  const mlx=launchMlx();
  const parts=[...(mlx?[]:[plan.precision.toUpperCase()]),t(plan.staged?"settings.staged.short":"settings.streamed.short"),
    ...LAUNCH_SWITCHES.filter((name)=>plan[name]).map((name)=>t(`settings.${name}.short`))];
  $("launch-precision").closest("label").hidden=mlx;
  LAUNCH_SWITCHES.forEach((name)=>{ $(`launch-${name}`).closest("label").hidden=mlx; });
  $("launch-audio_vram_gib").closest("label").hidden=mlx;
  $("launch-vllm").hidden=mlx;
  $("launch-recommended").textContent=parts.join(" · ");
  // "Recommended" names the precision it stands for; the empty memory fields show theirs.
  const recommended=$("launch-precision").options[0];
  recommended.dataset.i18nValues=JSON.stringify({value:plan.precision.toUpperCase()});
  recommended.textContent=t("settings.precision.auto",{value:plan.precision.toUpperCase()});
  $("launch-gpu_memory_utilization").placeholder=plan.gpu_memory_utilization ? String(plan.gpu_memory_utilization) : "";
  $("launch-kv_cache_mib").placeholder=plan.kv_cache_memory_bytes ? String(plan.kv_cache_memory_bytes/2**20) : "";
  const saved=["manual","off"].includes(found.mode) ? found.mode : "auto";
  document.querySelector(`input[name="launch-mode"][value="${saved}"]`).checked=true;
  fillLaunch(saved==="manual" ? savedChoices(found) : recommendedChoices());
  showLaunchMode();
};
export const launchChoices=()=>{
  if (!launchPlan) return undefined;
  const select=$("launch-loop-depth");
  const depth=select.disabled ? launchPlan.saved?.loop_depth : Number(select.value);
  const shared={loop_depth:depth};
  const model=$("launch-model");
  if (!model.disabled && model.value) {
    shared.model=model.value;
    const {recipe}=modelOf(shared);
    // Flash tuning remains untouched while another model is active.
    if(recipe) return {mode:"auto",...launchPlan.saved,...shared,...recipe($)};
  }
  if (!launchPlan.recommended) return {...launchPlan.saved,mode:launchPlan.mode,...shared};
  const chosen=launchMode()||"auto";
  if (chosen!=="manual") return {mode:chosen,...shared};
  // Saving replaces the whole launch object. Keep manual settings that
  // have no controls here, including an explicit false for the drafter.
  const manual={mode:"manual",...shared,staged:$("launch-staged").value==="true"};
  for(const key of ["with_drafter","compile_audio"]) {
    const value=launchPlan.saved?.[key];
    if(typeof value==="boolean") manual[key]=value;
  }
  if (launchMlx()) return manual;
  const precision=$("launch-precision").value;
  const budget=Number($("launch-audio_vram_gib").value);
  const share=Number($("launch-gpu_memory_utilization").value);
  const cache=Number($("launch-kv_cache_mib").value);
  return {...manual,...(precision ? {precision} : {}),
    ...Object.fromEntries(LAUNCH_SWITCHES.map((name)=>[name,$(`launch-${name}`).checked])),
    ...($("launch-low_vram").checked && budget>0 ? {audio_vram_gib:budget} : {}),
    ...(share>0 ? {gpu_memory_utilization:share} : {}),
    ...(cache>0 ? {kv_cache_memory_bytes:Math.round(cache*2**20)} : {})};
};

// Builds are managed independently of ACE Music. Never select a newly
// installed engine automatically or change the backend on an inventory refresh.
export async function showAudioEngines() {
  const launch=launchPlan;
  const engine=$("audio-backend"), recipe=$("audio-recipe"), build=$("audio-build");
  const model=$("launch-model");
  if(!launch) return;
  const inventory=await (await page.api("/api/models/installed")).json();
  const {versions=[],models={},supported={},recommended}=inventory.audiocpp||{};
  const version=build.value||launch.audiocpp_version||launch.saved?.audiocpp_version||recommended;
  function listRecipes() {
    const selection=recipe.value||launch.audiocpp||launch.saved?.audiocpp;
    const available=supported[build.value]||[];
    recipe.replaceChildren();
    for(const kind of ["music","tts","sfx"]) {
      const group=document.createElement("optgroup");
      group.label=t("task."+kind);
      for(const id of available) {
        if(kind===models[id]) group.append(new Option(id,id));
      }
      if(group.childElementCount) recipe.append(group);
    }
    if(available.includes(selection)) recipe.value=selection;
  }
  build.replaceChildren();
  for(const id of versions) {
    build.add(new Option(id===recommended?id+" · "+t("settings.runtime.mode.auto"):id,id));
  }
  build.value=versions.includes("external")?"external":version;
  engine.value=model.value==="audiocpp"?"audiocpp":"auto";
  engine.disabled=recipe.disabled=build.disabled=launch.model_source==="cli";
  function changeEngine() {
    const custom=engine.value==="audiocpp";
    const available=Boolean(recipe.value&&build.value);
    $("audio-missing").hidden=!custom||available;
    $("audio-guide").hidden=!custom;
    $("audio-recipe-row").hidden=!custom||!recipe.value;
    $("audio-builds").hidden=!custom||!versions.length;
    for(const element of document.querySelectorAll("#model-picker-label,.model-picker,.model-guide")) {
      element.hidden=custom;
    }
    if(custom) model.value="audiocpp";
    else if(model.value==="audiocpp") model.value="flash";
    for(const radio of document.querySelectorAll('input[name="generation-model"]')) radio.checked=radio.value===model.value;
    model.onchange();
  }
  listRecipes();
  build.onchange=()=>{
    listRecipes();
    changeEngine();
  };
  recipe.onchange=()=>model.onchange();
  engine.onchange=changeEngine;
  changeEngine();
}

/** `of` is the page: how it asks the service and tells an error. */
export function setupLaunch(of) {
  page=of;
  document.querySelectorAll('input[name="launch-mode"]').forEach((input)=>{ input.onchange=showLaunchMode; });
  $("launch-low_vram").addEventListener("change",showAudioBudget);
}
