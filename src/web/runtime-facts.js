// Runtime and hardware: what this launch found, applied and loaded, from /api/launch,
// /api/info, /api/startup and /api/service/config. The choices below it change the next start.
import {$, store, stored} from "/dom.js";
import {serverText, t} from "/i18n.js";
import {LAUNCH_SWITCHES, launchPlan, planningGpu} from "/launch-settings.js";
import {modelOf, modelOptions} from "/song-options.js";

/** What the programs that run the models are called. */
export const BACKEND_NAMES={audiocpp:"audio.cpp",vllm:"vLLM",mlx:"MLX",pytorch:"PyTorch",cpp:"C++",nanovllm:"nano-vLLM",transformers:"Transformers"};

let page;
let runtimeStartup=null, runtimeConfig=null, runtimeRequest=null;
const gibText=(bytes)=>(bytes/2**30).toFixed(1);
const secondsText=(seconds)=>`${seconds.toFixed(1)} s`;
// Saved manual choices this start did not use: a flag, an ACEMUSIC_ variable or a missing
// model folder came first. Only the fields the launch reports can be compared.
function appliedChoices(found, config) {
  // Explicit CLI budgets are strings in /api/service/config. The launcher
  // omits them from "applied" because it did not supply those arguments.
  const applied={...found?.applied};
  for(const key of ["gpu_memory_utilization","kv_cache_memory_bytes"]) {
    const value=Number(config?.[key.replaceAll("_","-")]);
    if(Number.isFinite(value) && value>0) applied[key]=value;
  }
  return applied;
}
function overriddenChoices(found, applied) {
  const saved=found?.saved;
  if (saved?.mode!=="manual") return [];
  return ["precision","staged",...LAUNCH_SWITCHES,"audio_vram_gib","gpu_memory_utilization","kv_cache_memory_bytes","compile_audio"]
    .filter((key)=>key in saved && key in applied && saved[key]!==applied[key]);
}
function runtimeFacts() {
  const info=page.info()||{}, found=launchPlan||{}, startup=runtimeStartup||{};
  const applied=appliedChoices(found,runtimeConfig);
  const rows=[];
  const add=(key,value,state)=>{ if (value!=null && value!=="") rows.push({key,value,state}); };
  if (info.readiness) add("settings.runtime.status",t("model."+info.readiness),info.readiness);
  const gpu=planningGpu(found.hardware?.gpus);
  // The engine samples memory again when it starts; it names the GPU the same way.
  const sampledGpus=startup.hardware?.gpus||[];
  const sampled=sampledGpus.find((item)=>item.name===gpu?.name)||(sampledGpus.length===1||!gpu ? sampledGpus[0] : null);
  const name=gpu?.name||sampled?.name;
  if (name) add("settings.runtime.gpu",[name,gpu?.driver&&t("settings.runtime.driver",{version:gpu.driver}),
    found.hardware?.simulated&&t("settings.runtime.simulated")].filter(Boolean).join(" · "));
  const total=gpu?.total_bytes||sampled?.total_bytes;
  const free=gpu?.free_bytes ?? sampled?.available_bytes;
  const sampledFree=Boolean(total) && Number.isFinite(free);
  if (total) {
    const unified=found.hardware?.unified_memory ?? sampled?.memory_kind==="Unified memory";
    add(unified ? "settings.runtime.unified" : "settings.runtime.vram",
      sampledFree ? t("settings.runtime.free",{total:gibText(total),free:gibText(free)}) : `${gibText(total)} GiB`);
  }
  const lm=info.lm_backend||applied.language_model, audio=info.audio_backend||applied.audio;
  if (lm||audio) add("settings.runtime.backend",t("settings.runtime.backend.value",{
    lm:BACKEND_NAMES[lm]||lm||"—",
    audio:(BACKEND_NAMES[audio]||audio||"—")+(info.audio_device ? ` (${info.audio_device})` : "")}));
  const precision=info.lm_precision||info.flash_precision||applied.precision?.toUpperCase();
  add("settings.runtime.precision",precision);
  const model=page.named(info), options=modelOptions(info);
  if(model) add("settings.generation_model",model.label);
  add("settings.precision",info.step_lm);
  if(options.output) add("settings.loop_depth",found.loop_depth ?? info.loop_depth);
  // The options the service runs with say what this start did, also when nothing was planned.
  const staged=runtimeConfig?.staged!=null ? runtimeConfig.staged==="true" : applied.staged;
  const {profile}=modelOf(info);
  if (profile) add("settings.generation",options.streaming ? [t(profile),t("compose.streaming")].join(" / ") : t(profile));
  else if (staged!=null) add("settings.generation",t(staged ? "settings.staged.short" : "settings.streamed.short"));
  if (LAUNCH_SWITCHES.some((key)=>key in applied)) {
    const on=LAUNCH_SWITCHES.filter((key)=>applied[key]===true).map((key)=>t(`settings.${key}.short`));
    if (applied.audio_vram_gib) on.push(t("settings.runtime.audio_cap",{n:applied.audio_vram_gib}));
    add("settings.runtime.switches",on.length ? on.join(t("list.separator")) : t("settings.runtime.none"));
  }
  const memory=[];
  if (applied.gpu_memory_utilization) memory.push(t("settings.runtime.share",{percent:Math.round(applied.gpu_memory_utilization*100)}));
  if (applied.kv_cache_memory_bytes) memory.push(t("settings.runtime.kv",{n:Math.round(applied.kv_cache_memory_bytes/2**20)}));
  add("settings.runtime.vllm",memory.join(" · "));
  if (found.mode) {
    const chosen=found.mode==="off" ? "off" : found.applied ? found.mode : "unapplied";
    add("settings.runtime.config",[t(`settings.runtime.mode.${chosen}`),found.applied&&found.recommended?.tier].filter(Boolean).join(" · "));
  }
  const took=startup.seconds ?? info.warmup_seconds;
  if (Number.isFinite(took)) add("settings.runtime.startup",secondsText(took));
  const models=startup.models||[];
  if (models.length) add("settings.runtime.load",models.map((model)=>model.status==="failed"
    ? t("settings.runtime.load_failed",{name:model.name,error:serverText(model.error||"")})
    : `${model.name} ${model.status==="loaded"&&Number.isFinite(model.seconds) ? secondsText(model.seconds) : "…"}`).join(" · "),
    models.some((model)=>model.status==="failed") ? "failed" : "");
  const warmup=Object.entries(startup.warmup||{}).filter(([,item])=>item&&typeof item==="object");
  if (warmup.length) {
    const label={lm:"LM",dit:"DiT",decoder:t("settings.runtime.decoder")};
    add("settings.runtime.warmup",warmup.map(([component,item])=>`${label[component]||component} ${item.status==="warmed"&&Number.isFinite(item.seconds) ? secondsText(item.seconds) : "…"}`).join(" · "),
      warmup.some(([,item])=>item.status==="failed") ? "failed" : "");
  }
  const overridden=overriddenChoices(found,applied);
  return {rows,summary:[name,BACKEND_NAMES[lm]||lm,precision].filter(Boolean).join(" · "),sampledFree,overridden};
}
export function renderRuntime() {
  const {rows,summary,sampledFree,overridden}=runtimeFacts();
  $("runtime-settings").hidden=!rows.length;
  $("runtime-summary").textContent=summary;
  $("runtime-facts").replaceChildren(...rows.map(({key,value,state})=>{
    const row=document.createElement("div"), term=document.createElement("dt"), detail=document.createElement("dd");
    term.textContent=t(key);
    detail.textContent=value;
    if (state) detail.dataset.state=state;
    row.append(term,detail);
    return row;
  }));
  $("runtime-notes").replaceChildren(...(launchPlan?.notes||[]).map((note)=>{
    const item=document.createElement("li");
    item.textContent=serverText(note);
    return item;
  }));
  $("runtime-overridden").hidden=!overridden.length;
  $("runtime-overridden").textContent=overridden.length ? t("settings.runtime.overridden",{names:overridden.join(", ")}) : "";
  $("runtime-sampled").hidden=!sampledFree;
}
// The launch and its hardware are fixed for a run; readiness and loading change, and are read
// again whenever the readout is shown or asked for.
export function refreshRuntime() {
  runtimeRequest??=(async()=>{
    const read=(path)=>page.api(path).then((response)=>response.json()).catch(()=>null);
    const [info,startup,config]=await Promise.all([read("/api/info"),read("/api/startup"),runtimeConfig ?? read("/api/service/config")]);
    if (startup) runtimeStartup=startup;
    if (config) runtimeConfig=config;
    if (info && page.live()) page.ready(info);
    renderRuntime();
  })().finally(()=>{ runtimeRequest=null; });
  return runtimeRequest;
}

/** `of` is the page: how it asks the service, what it knows of the running model and calls it, and what it does with newer facts. */
export function setupRuntime(of) {
  page=of;
  $("runtime-refresh").onclick=()=>refreshRuntime();
  $("runtime-panel").addEventListener("toggle",()=>{
    store("runtime-open",String($("runtime-panel").open));
    if ($("runtime-panel").open) refreshRuntime();
  });
  if (stored("runtime-open")==="true") $("runtime-panel").open=true;
}
