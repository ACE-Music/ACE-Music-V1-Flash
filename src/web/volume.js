// How loud the listener hears everything, which the browser remembers.
import {$, store, stored} from "/dom.js";

/** The volume control. `play` hears the level, from 0 to 1, of everything that sounds. */
export function setupVolume(play) {
  const control = $("volume-control");
  const button = $("volume-button");
  const panel = $("volume-panel");
  const slider = $("volume");
  const mute = $("volume-mute");
  // Remember the last audible level, including across reloads while muted.
  const saved = Number(stored("playback-volume"));
  let audible = Number.isInteger(saved) && saved > 0 && saved <= 100 ? saved : 100;

  function apply(level) {
    slider.value = level;
    slider.setAttribute("aria-valuetext", level + "%");
    $("volume-value").textContent = level + "%";
    button.dataset.level = !level ? "off" : level <= 50 ? "low" : "high";
    mute.setAttribute("aria-pressed", String(level === 0));
    play(level / 100);
  }
  function change(level) {
    if (level > 0) {
      audible = level;
      store("playback-volume", String(level));
    }
    store("playback-muted", String(level === 0));
    apply(level);
  }
  apply(stored("playback-muted") === "true" ? 0 : audible);
  slider.oninput = () => change(slider.valueAsNumber);
  mute.onclick = () => change(slider.valueAsNumber ? 0 : audible);

  function expand(open) {
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (open) slider.focus({preventScroll:true});
  }
  button.onclick = () => expand(panel.hidden);
  control.onkeydown = (event) => {
    if (event.key === "Escape" && !panel.hidden) {
      event.stopPropagation();
      expand(false);
      button.focus({preventScroll:true});
    }
  };
  function dismiss(event) {
    if (!panel.hidden && !control.contains(event.target)) expand(false);
  }
  document.addEventListener("pointerdown", dismiss);
  document.addEventListener("focusin", dismiss);
}
