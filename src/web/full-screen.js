// The whole screen for a picture with music: Spin and Radio.
/** The whole screen where the browser or the desktop app allows it, the whole window elsewhere. `still()` is whether it is wanted by the time it comes. */
export function fill(on, still) {
  if (on) document.documentElement.requestFullscreen?.().then(() => { if (!still()) return document.exitFullscreen(); }).catch(() => {});
  else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
/** Keeps the screen from going dark while it is being watched. */
export class Lit {
  async keep(on) {
    this.wanted = on;
    this.light?.release().catch(() => {});
    this.light = null;
    if (!on) return;
    const light = await navigator.wakeLock?.request("screen").catch(() => null);
    if (this.wanted && !this.light) this.light = light; else light?.release().catch(() => {});
  }
}
