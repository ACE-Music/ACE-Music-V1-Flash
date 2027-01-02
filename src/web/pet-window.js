// The window in which the pet is dressed, named and told how to behave on the desktop. What is
// chosen is seen on it at once. Opened from its row in Settings and from its menu on the desktop.
import {el} from "/dom.js";
import {CHOICES, LIVELY, anyLook, choiceImage, choose, drawPet, hatsAt, petColours, petImage, petLabel, petName, petNow, unseen} from "/pets.js";

const TABS = {look: ["kind", "colour", "pattern"], wear: ["hat", "clip", "glasses", "neck"], desktop: ["size", "talk", "dance", "top"]};
const BIG = {xs: .58, s: .7, m: .8, l: .88, xl: 1};        // next to each other as on the desktop, but none is tiny
const SHOWN = 4000;                                        // how long a dance or a word is shown

/** `read` gives the pet, its choices and its level; `change` keeps other choices. */
export function setupPetWindow({$, t, read, change, styles, still = () => false, chance = Math.random}) {
  let css = "", tab = "look", tiles = [], before = [], now = null, quiet = 0, ends = 0;
  const stage = $("pet-stage"), name = $("pet-name"), figure = () => stage.figure ||= $("pet-figure").attachShadow({mode: "open"});

  /** Something else is chosen. What was there before can be had again. */
  function set(next, {keep = true} = {}) {
    const {choices} = read();
    if (JSON.stringify(next) === JSON.stringify(choices)) return;
    if (keep) before.push(choices);
    change(next);
    show();
  }
  const pick = (what, one, how) => { const {pet, choices, level} = read(); set(choose(pet, choices, level, what, one), how); };

  /** Let it dance or speak for a while. */
  function act(mood, words = "") {
    const pet = figure().querySelector("[data-mood]");
    pet.dataset.mood = mood;
    $("pet-says").textContent = words;
    $("pet-says").hidden = !words;
    clearTimeout(ends);
    if (mood !== "idle" || words) ends = setTimeout(() => act("idle"), SHOWN);
  }

  function show() {
    const {pet, choices, level} = read();
    now = petNow(pet, choices, level);
    const [shell, spots] = petColours(now), place = figure(), feels = still() ? "still" : "";
    for (const [key, value] of Object.entries({"--shell": shell, "--spots": spots, "--big": BIG[now.size]})) stage.style.setProperty(key, value);
    const picture = drawPet(now.id, {level, prefix: "w", shiny: now.shiny, look: {...now.look, size: "l"}});
    if (place.picture !== picture) {
      const mood = place.querySelector("[data-mood]")?.dataset.mood || "idle";
      place.picture = picture;
      place.innerHTML = `<style>${css}[data-mood]{width:270px;transform:scale(var(--big));transform-origin:50% 84%;transition:transform .35s cubic-bezier(.3,1.5,.5,1)}svg{display:block;width:100%;height:auto;overflow:visible}.still,.still *{animation:none!important;transition:none!important}</style><div data-mood="${mood}" class="${feels}" style="--zest:${LIVELY[now.dance] || 1}">${picture}</div>`;
      hop();
    }
    place.querySelector("[data-mood]").style.setProperty("--zest", LIVELY[now.dance] || 1);
    $("pet-kind").textContent = [now.named ? petName(now.id) : "", petLabel(now.id) ? t(petLabel(now.id)) : "ACE Music"].filter(Boolean).join(" · ");
    name.placeholder = petName(now.id);
    if (document.activeElement !== name) name.value = choices.name || "";
    $("pet-undo").disabled = !before.length;
    $("pet-born").disabled = !now.changed;
    for (const tile of tiles) tile.show(now);
  }
  function hop() {
    const pet = figure().querySelector("[data-mood]");
    pet.classList.toggle("poked", false);
    void pet.offsetWidth;
    pet.classList.toggle("poked", true);
    clearTimeout(quiet);
    quiet = setTimeout(() => pet.classList.toggle("poked", false), 420);
  }

  const title = (what, one) => what === "kind" ? petName(one) : t(what === "clip" || what === "glasses" || what === "neck" ? `pet.wear.${one}` : one === "shiny" ? "pet.card.shiny" : `pet.${what}.${one}`);
  /** One thing to choose, as a picture. */
  function tile(what, one) {
    const words = title(what, one), button = el("button", {type: "button", className: `pet-tile ${what}`, title: words, ariaLabel: words, onclick: () => pick(what, one)}), image = el("img", {alt: "", draggable: false}), swatch = el("i", {textContent: one === "shiny" ? "✦" : ""});
    if (what === "colour") button.append(swatch);
    else if (one === "none" && what !== "pattern") button.append(el("i", {className: "nothing"}));
    else button.append(image);
    if (what === "kind") image.src = petImage(one, css, {still: true, look: {size: "l"}});
    return {node: button, show(now) {
      button.ariaPressed = String(now[what] === one);
      if (what === "colour") { const [shell, spots] = petColours({id: now.id, colour: one}); swatch.style.background = `linear-gradient(135deg,${shell} 50%,${spots} 50%)`; button.hidden = one === "shiny" && now.id !== read().pet.id; }
      else if (one !== "none" && what !== "kind" || what === "pattern") { const src = choiceImage(what, one, now); if (image.getAttribute("src") !== src) image.src = src; }
    }};
  }
  /** Any colour at all. It is seen while it is looked for, and kept when the choice is made. */
  function anyColour() {
    const input = el("input", {type: "color", ariaLabel: t("pet.colour.any")}), swatch = el("i"), label = el("label", {className: "pet-tile colour any", title: t("pet.colour.any")}, swatch, input);
    let first = null;
    input.oninput = () => { first ||= read().choices; pick("colour", input.value, {keep: false}); };
    input.onchange = () => { if (first) before.push(first); first = null; show(); };
    return {node: label, show(now) {
      const own = now.colour.startsWith("#");
      label.classList.toggle("chosen", own);
      swatch.style.background = own ? now.colour : "";
      if (document.activeElement !== input) input.value = own ? now.colour : "#4d8dff";
    }};
  }
  function habit(what) {
    const words = el("span", {textContent: t(what === "size" ? "pet.card.size" : `pet.${what}`)});
    if (what === "top") {
      const box = el("input", {type: "checkbox", role: "switch", onchange: () => pick("top", box.checked)});
      return {node: el("label", {className: "set-row switch"}, words, box), show(now) { box.checked = now.top; }};
    }
    const buttons = CHOICES[what].map((one) => el("button", {type: "button", textContent: title(what, one), onclick() {
      pick(what, one);
      if (what === "dance") act(one === "still" ? "idle" : "play");
      if (what === "talk") act("idle", {often: t("pet.hello", {name: now.name}), seldom: t("mini.ready", {title: "♪"})}[one]);
    }}));
    const group = el("div", {className: "segment", role: "group", ariaLabel: words.textContent}, ...buttons);
    return {node: el("div", {className: "set-row"}, words, group), show(now) { buttons.forEach((button, i) => { button.ariaPressed = String(now[what] === CHOICES[what][i]); }); }};
  }

  function open(which = tab) {
    tab = which;
    const {pet, level} = read(), pane = $("pet-choices");
    for (const button of $("pet-tabs").children) { const on = button.dataset.pet === tab; button.ariaSelected = String(on); button.tabIndex = on ? 0 : -1; }
    tiles = [];
    const add = (one) => { tiles.push(one); return one.node; };
    if (tab === "desktop") pane.replaceChildren(el("div", {className: "set-group"}, ...TABS.desktop.map((what) => add(habit(what)))));
    else pane.replaceChildren(...TABS[tab].map((what) => {
      const all = what === "hat" ? hatsAt(level) : CHOICES[what], words = t(what === "colour" || what === "pattern" ? `pet.card.${what}` : `pet.${what}`);
      return el("section", {role: "group", ariaLabel: words}, el("h4", {textContent: words}),
        el("div", {className: `pet-tiles ${what}`}, ...(what === "colour" && pet.shiny ? ["shiny", ...all] : all).map((one) => add(tile(what, one))), what === "colour" && add(anyColour())));
    }));
    pane.scrollTop = 0;
    show();
  }

  for (const button of $("pet-tabs").children) {
    button.onclick = () => open(button.dataset.pet);
    button.onkeydown = (event) => {
      const names = Object.keys(TABS), step = {ArrowRight: 1, ArrowLeft: -1}[event.key];
      if (!step) return;
      event.preventDefault();
      open(names[(names.indexOf(tab) + step + names.length) % names.length]);
      $("pet-tabs").querySelector("[aria-selected=true]").focus();
    };
  }
  const named = () => { const {choices} = read(), {name: old, ...rest} = choices, next = name.value.trim(); set(next ? {...rest, name: next} : rest); };
  name.onchange = () => { named(); if (now.talk !== "never") act("idle", t("pet.hello", {name: now.name})); };
  name.onkeydown = (event) => { event.stopPropagation(); if (event.key === "Enter" && !event.isComposing) name.blur(); };
  $("pet-undo").onclick = () => { if (before.length) { change(before.pop()); show(); } };
  $("pet-die").onclick = () => { const {pet, choices, level} = read(); set(anyLook(pet, choices, level, chance)); };
  $("pet-born").onclick = () => set(unseen(read().choices));
  $("pet-window-close").onclick = () => $("pet-window").close();
  $("pet-figure").onclick = hop;
  // It looks at the pointer, as on the desktop.
  $("pet-window").onpointermove = ({clientX, clientY}) => {
    const box = $("pet-figure").getBoundingClientRect(), dx = clientX - box.left - box.width / 2, dy = clientY - box.top - box.height * .62, far = Math.hypot(dx, dy) || 1, reach = Math.min(1, far / 120);
    stage.style.setProperty("--look-x", `${(4 * reach * dx / far).toFixed(1)}px`);
    stage.style.setProperty("--look-y", `${(5 * reach * dy / far).toFixed(1)}px`);
  };

  return {async open() {
    if (!read().pet) return;
    css ||= await styles();
    before = [];
    open("look");
    act("idle");
    if (!$("pet-window").open) $("pet-window").showModal();
  }, show: () => { if ($("pet-window").open) show(); }};
}
