// The music page's side of the desktop client's small window (mini.html): it tells the window what
// the play bar shows and does what the window's buttons ask. The song plays here all the time.
// The client opens the window when the main one is minimized, and has the page confirm it first
// (the "desktop-mini" event), so that a page without this file is never left with an empty window.

import {PET_IDS, LEVELS, anyPet, drawLook, eggImage, isShiny, levelOf, petCard, petImage, petLabel, petNow, petOfTaste, rarity, readTimes, saveTimes, unseen} from "/pets.js";
import {setupPetWindow} from "/pet-window.js";

export const CHANNEL = "acemusic-mini";

const ENOUGH = 12 * 48000;     // samples in which beats can be found
const PIECE = 30 * 48000;

/** `read` gives what the window shows; `act` holds what its buttons do; `ask` opens an address of the
    client; `listen` finds the beats of a song in its first so many samples. */
export function startMini({read, act, ask, listen, channel = new BroadcastChannel(CHANNEL), events = globalThis}) {
  let open = false, told = "", listening = false;
  const heard = new Map();       // song: {sound, rhythm}
  const say = (message) => channel.postMessage(JSON.stringify(message));
  const send = () => {
    if (!open) return;
    const state = read(), now = JSON.stringify(state);
    if (now === told) return;
    told = now;
    channel.postMessage(now);
    follow(state);
  };
  // The pet dances to the beats. A song still being made is listened to again as it grows.
  const follow = async ({playing, song, sound, whole}) => {
    if (!listen || listening || !playing || !song || !(sound >= ENOUGH)) return;
    const before = heard.get(song)?.sound || 0;
    if (whole ? before === sound : sound < 1.6 * before) return;
    listening = true;
    heard.set(song, {...heard.get(song), sound});
    try {
      const rhythm = {song, ...await listen(song, sound)};
      heard.set(song, {sound, rhythm});
      if (open) say({rhythm});
    } catch (failure) { console.warn("No beats were found", failure); }
    listening = false;
  };
  channel.onmessage = ({data}) => {
    if (data.do === "hello") {
      open = true;
      told = "";
      const {rhythm} = heard.get(read().song) || {};
      if (rhythm) say({rhythm});
      send();
    }
    else if (data.do === "bye") open = false;
    else if (Object.hasOwn(act, data.do)) act[data.do](data.to);
  };
  events.addEventListener("desktop-mini", (event) => ask(`/__desktop/mini?look=${event.detail}`));
  return {send};
}

/** The beats of the first `sound` samples of a song: `all`, and the `strong` ones that begin a bar. */
export async function rhythmOf(song, sound, {get = fetch, find = async (...given) => (await import("/project-beats.js")).findBeats(...given)} = {}) {
  const mono = new Float32Array(sound >> 1);          // half of the samples are enough
  for (let from = 0; from < sound; from += PIECE) {
    const response = await get(`/api/sessions/${song}/pcm?start=${from}&end=${Math.min(sound, from + PIECE)}`);
    if (!response.ok) throw new Error(response.statusText);
    const both = new Float32Array(await response.arrayBuffer());
    for (let i = 0, at = from >> 1; i + 3 < both.length && at < mono.length; i += 4) mono[at++] = (both[i] + both[i + 1] + both[i + 2] + both[i + 3]) / 4;
  }
  return find(mono, 24000);
}

/** The song's place in beats, counted from the first of a bar. Between and beyond the beats that
    were found it goes on at their speed. */
export function beatAt({all, strong}, seconds) {
  const usual = (all.at(-1) - all[0]) / (all.length - 1);
  let i = all.length - 1;
  while (i >= 0 && all[i] > seconds) i--;
  const from = i < 0 ? all[0] : all[i], gap = i < 0 || i + 1 === all.length ? usual : all[i + 1] - from;
  return {tempo: usual, beat: Math.max(i, 0) + (seconds - from) / gap - Math.max(0, all.indexOf(strong[0]))};
}

/** The pet of this person. It comes out of its egg when it is first on the desktop: the one of the
    music in the library, or any while there is none. Another one can only be drawn, and `left` says
    how often still; the service counts. What is chosen for it in its window (pet-window.js) is kept
    beside it. The row in the settings shows it. `save` keeps both and gives what is kept. */
export function startPet({$, t, songs, save, styles, changed = () => {}, locale = () => undefined, still = () => false, chance = Math.random, after = setTimeout}) {
  let pet = null, choices = {}, css = "", drawing = null, asked = 0, unsaved = null, saving = false;
  const level = () => levelOf(readTimes()[pet?.id]);
  const show = () => {
    const now = pet && petNow(pet, choices, level()), name = now && (now.shiny && !now.named ? t("pet.shiny", {name: now.name}) : now.name);
    $("pet-title").textContent = name || t("mini.pet");
    $("pet-again").hidden = !(pet?.left > 0);
    $("pet-open").disabled = !pet;
    $("pet-dress").hidden = !pet;
    if (!pet) { $("pet-about").textContent = t("pet.unborn"); $("pet-picture").src = eggImage(PET_IDS[0]); return; }
    const time = readTimes()[pet.id] || 0, next = LEVELS[level()];
    $("pet-about").textContent = [petLabel(now.id) ? t(petLabel(now.id)) : "ACE Music", next ? t("pet.next", {level: level(), minutes: Math.ceil((next - time) / 60)}) : t("pet.full", {level: level()}),
      now.changed ? "" : t("pet.rarity", {count: rarity(pet).toLocaleString()})].filter(Boolean).join(" · ");
    $("pet-again").textContent = asked ? t("pet.again.sure", {name}) : t("pet.again", {left: pet.left});
    if (css) $("pet-picture").src = petImage(now.id, css, {level: level(), shiny: now.shiny, look: now.look, still: still()});
  };
  /** Its card, over the page. The styles of the pets are its own: they are for a page of theirs. */
  const card = async (egg = false) => {
    if (!pet) return;
    const quiet = still(), feels = quiet ? "still" : egg ? "hatching" : "", sheet = $("pet-card");
    const place = sheet.shadowRoot || sheet.attachShadow({mode: "open"});
    place.innerHTML = `<style>${css ||= await styles()}.still *{animation:none!important}</style><div data-mood="${egg ? "cheer" : "idle"}" class="${feels}">${petCard(pet, {t, level: level(), egg: egg && !quiet, locale: locale(), choices})}</div>`;
    if (egg) saveTimes({[pet.id]: 0, ...readTimes()});        // it is out of its egg
    if (!$("pet-dialog").open) $("pet-dialog").showModal();
  };
  /** Keep the choices. While one change is on its way only the last of the next ones waits. */
  const keep = async () => {
    if (saving) return;
    saving = true;
    while (unsaved) {
      const next = unsaved;
      unsaved = null;
      try { await save({pet_choices: next}); } catch { /* `save` has said why */ }
    }
    saving = false;
  };
  const dress = setupPetWindow({$, t, styles, still, chance, read: () => ({pet, choices, level: level()}), change(next) { choices = unsaved = next; show(); changed(); keep(); }});
  $("pet-open").onclick = () => card();
  $("pet-dress").onclick = () => dress.open();
  $("pet-close").onclick = () => $("pet-dialog").close();
  // Another pet comes as it was born, and without the name of the one before; its habits stay.
  const draw = async (id) => {
    const {name, ...habits} = unseen(choices), kept = await save({pet: {id, shiny: isShiny(chance), look: drawLook(chance)}, ...(JSON.stringify(habits) === JSON.stringify(choices) ? {} : {pet_choices: habits})});
    [pet, choices] = [kept.pet, kept.pet_choices || {}];
    show();
    return pet;
  };
  /** The first one, when it is needed. */
  const born = () => drawing ||= (async () => pet || draw(petOfTaste(await songs().catch(() => []), chance)))().finally(() => { drawing = null; });
  $("pet-again").onclick = async () => {
    // It cannot be taken back, so it is asked for twice.
    if (!asked) { asked = after(() => { asked = 0; show(); }, 5000) || 1; show(); return; }
    clearTimeout(asked);
    asked = 0;
    $("pet-again").disabled = true;
    try { await draw(anyPet([pet.id], chance)); await card(true); } catch { /* `save` has said why */ }
    $("pet-again").disabled = false;
    show();
  };
  styles().then((text) => { css = text; show(); }, () => {});
  return {born, show() { show(); dress.show(); }, dress: dress.open, set(saved, chosen) { pet = saved || null; choices = chosen || {}; show(); }, get pet() { return pet; }, get choices() { return choices; }};
}
