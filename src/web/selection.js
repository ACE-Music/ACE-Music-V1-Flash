// Several songs of the library at once: checkboxes, Shift+click ranges, one download and one deletion.
import {$, give} from "/dom.js";
import {t} from "/i18n.js";

export const rendered=new Map();          // id -> song item of every row currently listed
let page;                          // what the choice needs of its page
const selection=new Map();         // id -> song item chosen by the user
let selecting=false;               // in this mode a row click toggles instead of opening
let selectAnchor=null;             // index of the last plain click, for Shift+click ranges

export function resetRendered() { rendered.clear(); selectAnchor=null; }
export function noteRendered(item) {
  rendered.set(item.id,item);
  if(selection.has(item.id)) selection.set(item.id,item);
}
function songRows() { return [...$("history-list").querySelectorAll("li.song")]; }
function selectedSongs() { return [...selection.values()]; }

function setSelecting(on) {
  selecting=on;
  if(!on) { selection.clear(); selectAnchor=null; }
  $("select-mode").setAttribute("aria-pressed",String(on));
  $("history-list").classList.toggle("selecting",on);
  $("bulk-bar").hidden=!on;
  syncSelectionUI();
}

function toggleSong(item, shift, row) {
  const rows=songRows();
  const index=rows.indexOf(row);
  if(shift && selectAnchor!==null && index>=0) {
    const [from,to]=selectAnchor<=index?[selectAnchor,index]:[index,selectAnchor];
    for(let i=from;i<=to;i++) {
      const listed=rendered.get(rows[i].dataset.session);
      if(listed) selection.set(listed.id,listed);
    }
  } else if(selection.has(item.id)) {
    selection.delete(item.id);
    selectAnchor=index;
  } else {
    selection.set(item.id,item);
    selectAnchor=index;
  }
  syncSelectionUI();
}

export function syncSelectionUI() {
  // Songs that left the list (filter, sort or a new page) leave the choice with them.
  for(const id of [...selection.keys()]) if(!rendered.has(id)) selection.delete(id);
  for(const row of songRows()) {
    const on=selection.has(row.dataset.session);
    row.classList.toggle("selected",on);
    const check=row.querySelector(".song-check");
    if(check) check.checked=on;
  }
  updateBulkBar();
}

function updateBulkBar() {
  const songs=selectedSongs();
  $("bulk-count").textContent=t("library.selected_count",{n:songs.length});
  $("bulk-delete").textContent=t("library.delete_selected",{n:songs.length});
  $("bulk-delete").disabled=!songs.length;
  $("bulk-download").textContent=packing?t("library.packing"):t("library.download_selected",{n:songs.length});
  $("bulk-download").disabled=packing||!songs.length;
}

export function refreshBulkLabels() { if(selecting) updateBulkBar(); }

// One ZIP in the format chosen beside the song's own download link.
let packing=false;
async function bulkDownload() {
  packing=true;
  updateBulkBar();
  try {
    const packed=await (await page.api("/api/archives",{ids:selectedSongs().map(item=>item.id),format:$("download-format").value})).json();
    give(packed.url,"ACE Music.zip");
    if(packed.skipped) page.error(t("library.bulk_download_partial",{done:packed.songs,skipped:packed.skipped}));
  } catch(e) { page.error(e.message); }
  packing=false;
  updateBulkBar();
}

/** Remove the chosen songs, after the person has agreed to it. */
export async function deleteSelected() {
  const songs=selectedSongs();
  // The service refuses a song that is still being made, so never offer it.
  const deletable=songs.filter(page.settled);
  let done=0;
  for(const item of deletable) if(await page.remove(item.id)) done++;
  setSelecting(false);
  await page.reload();
  const failed=songs.length-done;
  if(failed) page.error(t("library.bulk_delete_partial",{done,failed}));
}

/** `of` is the page: how it asks the service, tells an error, removes a song, reads the list again and knows that one is settled. */
export function setupSelection(of) {
  page=of;
  $("select-mode").onclick=()=>setSelecting(!selecting);
  $("bulk-exit").onclick=()=>setSelecting(false);
  $("bulk-select-all").onclick=()=>{ for(const item of rendered.values()) selection.set(item.id,item); selectAnchor=null; syncSelectionUI(); };
  $("bulk-deselect").onclick=()=>{ selection.clear(); selectAnchor=null; syncSelectionUI(); };
  $("bulk-download").onclick=()=>bulkDownload();
  $("bulk-delete").onclick=()=>{
    const songs=selectedSongs();
    if(!songs.length) return;
    $("delete-song-title").textContent=t("library.delete_selected",{n:songs.length});
    $("delete-song-message").textContent=t("library.bulk_delete_confirm",{n:songs.length});
    $("delete-song-dialog").dataset.source="bulk";
    $("delete-song-dialog").showModal();
  };
  $("history-list").addEventListener("click",(event)=>{
    if(!selecting) return;
    const row=event.target.closest?.("li.song");
    if(!row) return;
    if(!event.target.matches?.(".song-check")) event.preventDefault();
    event.stopPropagation();
    const item=rendered.get(row.dataset.session);
    if(item) toggleSong(item,event.shiftKey,row);
  },true);
  window.addEventListener("keydown",(event)=>{
    if(!selecting||document.querySelector("dialog[open]")) return;
    if(event.key==="Escape") setSelecting(false);
    else if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="a") {
      if(event.target?.matches?.("input:not([type=checkbox]),textarea,select")||event.target?.isContentEditable) return;
      event.preventDefault();
      for(const item of rendered.values()) selection.set(item.id,item);
      selectAnchor=null;
      syncSelectionUI();
    }
  });
}
