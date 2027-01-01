// The inputs of a song as a file, and small text files for the listener.
// A portable input file is deliberately separate from session checkpoints and
// local references. Import fills Create; it never starts a model or submits a job.
import {DESKTOP, give} from "/dom.js";
import {t} from "/i18n.js";
import {modelId, modelOf} from "/song-options.js";

const INPUT_FILE_FORMAT="acemusic-generation-inputs";
/** Whether a song was made from nothing but what a file of inputs holds. */
export function directInputs(source) {
  return source && typeof source==="object" && !Array.isArray(source) &&
    Boolean(modelOf(source).inputs) && !source.upload && !source.score && !source.reference_id && !source.voice && !source.style;
}

export function portableInputs(source) {
  if(!directInputs(source)) throw new Error(t("inputs.direct_only"));
  const invalid=()=>{ throw new Error(t("inputs.invalid")); };
  const out={};
  for(const key of ["caption","lyrics","keyscale","timesignature","sampler"]) {
    if(!Object.hasOwn(source,key)) continue;
    const value=source[key];
    if(value!==null&&typeof value!=="string") invalid();
    out[key]=value;
  }
  if(typeof out.caption!=="string"||!out.caption.trim()||
     typeof out.lyrics!=="string"||[...out.caption,...out.lyrics].length>4096) invalid();
  for(const key of ["timesignature","keyscale"]) {
    if(out[key] && /[\r\n]|<\/?think>|<\|[^|]*\|>/.test(out[key])) invalid();
  }
  if(Object.hasOwn(source,"language")) {
    if(typeof source.language!=="string"||!/^[a-z]{2,3}$/i.test(source.language)) invalid();
    out.language=source.language.toLowerCase();
  }
  if(Object.hasOwn(source,"plan_caption")) {
    if(typeof source.plan_caption!=="string") invalid();
    const caption=source.plan_caption.trim().replace(/\s+/g," ");
    if(!caption||[...caption].length>2048||/^(n\/a|none|null)$/i.test(caption)||
       /<\/?think>|<\|[^|]*\|>/.test(caption)) invalid();
    out.plan_caption=caption;
  }
  if(Object.hasOwn(source,"plan_caption_prompt")) {
    if(typeof source.plan_caption_prompt!=="boolean"||(source.plan_caption_prompt&&!out.plan_caption)) invalid();
    out.plan_caption_prompt=source.plan_caption_prompt;
  }
  for(const key of ["abc","music","streaming"]) {
    if(!Object.hasOwn(source,key)||typeof source[key]!=="boolean") invalid();
    out[key]=source[key];
  }
  if(!out.abc&&!out.music) invalid();
  const ranges={seed:[0,Number.MAX_SAFE_INTEGER],concurrency:[1,4],duration:[.08,600],
    max_duration:[.08,600],bpm:[.08,300],steps:[1,100],cfg_scale:[1,20],hissyfilter:[0,1],frame_filter:[0,1],
    redo:[12,32],score_batch:[4,8]};
  for(const [key,[min,max]] of Object.entries(ranges)) {
    if(!Object.hasOwn(source,key)) continue;
    const value=source[key];
    if(value===null&&["duration","max_duration","bpm"].includes(key)) { out[key]=null; continue; }
    if(!Number.isFinite(value)||value<min||value>max||
       (["seed","concurrency","steps","redo","score_batch"].includes(key)&&!Number.isInteger(value))) invalid();
    out[key]=value;
  }
  if(out.plan_caption_prompt) {
    // The model's prompt limit includes both headings. Trim lyric lines as the service does.
    const lyrics=out.lyrics.split(/\r?\n/).map(line=>line.trim()).join("\n");
    const prompt="# Caption\n"+out.plan_caption+"\n\n# Lyric\n"+lyrics+"\n";
    if([...prompt].length>4096) invalid();
  }
  if(!Number.isSafeInteger(out.seed)||
     (out.redo!==undefined&&![12,16,32].includes(out.redo))||
     (out.score_batch!==undefined&&![4,8].includes(out.score_batch))||
     (out.sampler!==undefined&&!["midpoint","ab3","euler","euler50","euler16"].includes(out.sampler))) invalid();
  if(Object.hasOwn(source,"sampling")) {
    const ranges={temperature:[.05,2],top_k:[1,1000],top_p:[.01,1],penalty:[1,2],window:[0,100]};
    out.sampling={};
    for(const stage of ["plan","abc","music"]) {
      const given=source.sampling?.[stage];
      if(!given||typeof given!=="object"||Array.isArray(given)) invalid();
      out.sampling[stage]={};
      for(const [key,[min,max]] of Object.entries(ranges)) {
        const value=given[key];
        if(!Number.isFinite(value)||value<min||value>max||
           (["top_k","window"].includes(key)&&!Number.isInteger(value))) invalid();
        out.sampling[stage][key]=value;
      }
    }
  }
  return out;
}

// Only portable identity goes in JSON. Never load an adapter from an imported path.
function adapterIdentity(adapter) {
  if(adapter==null) return null;
  const {name,scale,sha256}=adapter;
  if(typeof name!=="string"||!name.trim()||/[\\/\x00-\x1f]/.test(name)||
     typeof sha256!=="string"||!/^[a-f0-9]{64}$/i.test(sha256)||
     !Number.isFinite(scale)||scale<=0||scale>2) throw new Error(t("inputs.invalid"));
  return {name,scale,sha256:sha256.toLowerCase()};
}

export function generationInputFile(source) {
  const runtime={model:modelId(source),lora:adapterIdentity(source?.lora)};
  if(source?.dit_lora) runtime.dit_lora=adapterIdentity(source.dit_lora);
  if(["4-bit","8-bit","BF16","FP8","MXFP8"].includes(source?.flash_precision)) runtime.flash_precision=source.flash_precision;
  if([1,2,3].includes(source?.loop_depth)) runtime.loop_depth=source.loop_depth;
  if(typeof source?.fixed_window==="boolean") runtime.fixed_window=source.fixed_window;
  return {format:INPUT_FILE_FORMAT,version:1,options:portableInputs(source),runtime};
}

export function readGenerationInputFile(text,currentLora=null,currentDitLora=null) {
  let file;
  try { file=JSON.parse(text); } catch { throw new Error(t("inputs.invalid")); }
  if(file?.format!==INPUT_FILE_FORMAT||file.version!==1||!file.runtime?.model||!modelOf(file.runtime).inputs) throw new Error(t("inputs.invalid"));
  const options=portableInputs(file.options);
  for(const [saved,current] of [[file.runtime.lora,currentLora],[file.runtime.dit_lora,currentDitLora]]) {
    const adapter=adapterIdentity(saved);
    if(adapter?.sha256!==current?.sha256||adapter?.scale!==current?.scale) {
      throw new Error(adapter?t("inputs.lora",adapter):t("inputs.remove_lora"));
    }
  }
  return options;
}

/** A generation that stopped at its plan, to be looked at first. */
export function planOnly(version) {
  const options=version?.options;
  return options?.abc===false && options.music===false && !options.upload;
}

// A saved preview contains no audio. Reuse it as an editable request for a song.
export function versionInputs(version) {
  const {options,plan}=version;
  if(!planOnly(version)||!plan) return options;
  return {...options,...planFields(plan),music:true};
}

export function planFields(plan) {
  const language=typeof plan.language==="string"?plan.language.split(",")[0].trim().toLowerCase():"";
  const fields={};
  if(/^[a-z]{2,3}$/.test(language)) fields.language=language;
  if(plan.caption) fields.plan_caption=plan.caption;
  for(const key of ["bpm","duration","keyscale","timesignature"]) {
    if(plan[key]!=null) fields[key]=plan[key];
  }
  return fields;
}

const fileName=(title)=>title.replace(/[\\/:*?"<>|]/g,"_");

export function saveGenerationInputs(options,title) {
  const data=generationInputFile(options);
  const json=JSON.stringify(data,null,2)+"\n";
  const file=new Blob([json],{type:"application/json"});
  // A blob URL belongs to this WebView. A compatible desktop shell saves the
  // JSON directly, without an HTTP request or native IPC access for the page.
  if (DESKTOP && new URLSearchParams(location.search).get("save_inputs")==="1") {
    if (file.size>65536) throw new Error(t("inputs.invalid"));
    const fragment=new URLSearchParams({title:Array.from(title).slice(0,60).join(""),json});
    location.assign("/__desktop/inputs#"+fragment);
    return;
  }
  give(URL.createObjectURL(file),fileName(title)+".json");
}

// Save a small text file. A compatible desktop shell receives it in the fragment of an
// intercepted navigation and asks where to save it; browsers download a blob.
export function saveText(text,title,format,type) {
  if (DESKTOP && new URLSearchParams(location.search).get("save_score")==="1") {
    if (text.length>1_000_000) throw new Error(t("score.too_large"));
    const fragment=new URLSearchParams({title:Array.from(title).slice(0,60).join(""),format,text});
    location.assign("/__desktop/score#"+fragment);
    return;
  }
  give(URL.createObjectURL(new Blob([text],{type})),fileName(title)+"."+format);
}
