// What every part of the page does with its elements, and what it keeps in the browser.

export const $ = (id) => document.getElementById(id);

/** Whether the page is shown by the desktop client, which has Setup, a tray and its own windows. */
export const DESKTOP = new URLSearchParams(globalThis.location?.search).get("client") === "desktop";

export const stored = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
export const store = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage may be unavailable */ } };

/** An element with its properties and children. Children that are null, undefined or false are left out. */
export const el = (tag, set = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), set);
  node.append(...children.filter((child) => child !== null && child !== undefined && child !== false));
  return node;
};

/** Hand a file over as a download. */
export function give(url, name) {
  const link = el("a", {href: url, download: name});
  document.body.append(link); link.click(); link.remove();
  if (url.startsWith("blob:")) setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Follow the pointer that was pressed until it is let go. `end` is told of a drag that was taken away, too: its event is then "pointercancel". */
export function whileHeld({pointerId}, move, end = () => {}) {
  const on = (event) => { if (event.pointerId === pointerId) move(event); };
  const off = (event) => {
    if (event.pointerId !== pointerId) return;
    removeEventListener("pointermove", on); removeEventListener("pointerup", off); removeEventListener("pointercancel", off);
    end(event);
  };
  addEventListener("pointermove", on); addEventListener("pointerup", off); addEventListener("pointercancel", off);
}
