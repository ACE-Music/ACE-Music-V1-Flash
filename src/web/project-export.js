// The window that writes files: the film, its sound, its captions or one picture of it.
import {el, give} from "/dom.js";
import {t} from "/i18n.js";
import {size as inBytes} from "/numbers.js";
import {RATE, clipOf, lengthOf, trackOf} from "/project-edit.js";
import {clock} from "/project-lanes.js";
import {linesOf, writeLines} from "/project-lines.js";
import {Files, Screen} from "/project-picture.js";
import {Scene, writeFilm} from "/project-scene.js";
import {render} from "/project-sound.js";
import {send, sendPieces} from "/request.js";
import {SOUND_BITS, bitsFor, encoders} from "/visuals-export.js";
import {encodeWav} from "/studio.js";

export const SHORTS = [480, 720, 1080, 1440, 2160], SPEEDS = [24, 25, 30, 50, 60], RATES = {less: 0.5, usual: 1, more: 2};
const KEPT = "acemusic-project-export", SOUND = {wav: RATE * 32, flac: RATE * 32 * 0.75, mp3: 320000, m4a: 256000};
const even = (value) => Math.round(value / 2) * 2;
/** What so many bits will weigh, small files to a tenth of a megabyte. */
export const weight = (bits) => { const bytes = Math.max(1e5, bits / 8); return inBytes(bytes, bytes < 1e7 ? 1 : 0); };
/** The size of the film whose shorter side has `short` lines. */
export const sizeFor = ({width, height}, short) => { const scale = short / Math.min(width, height); return {width: even(width * scale), height: even(height * scale)}; };

export class Export {
  constructor(editor) {
    this.editor = editor;
    this.wish = {short: 1080, rate: "usual", codec: "avc", sound: "wav", lines: "srt", srt: false};
    try { for (const [name, value] of Object.entries(JSON.parse(localStorage.getItem(KEPT)) || {})) if (typeof this.wish[name] === typeof value) this.wish[name] = value; } catch { /* as they are at first */ }
  }
  keep() { try { localStorage.setItem(KEPT, JSON.stringify(this.wish)); } catch { /* for as long as the page is open */ } }

  open() {
    const {editor, wish} = this, {whole} = editor, dialog = el("dialog", {className: "project-export"}), pictures = whole.clips.some(({track}) => trackOf(whole, track).kind !== "sound"), sounds = whole.clips.some(({track, own}) => own || trackOf(whole, track).kind === "sound"), lines = linesOf(whole).length > 0;
    let kind = pictures ? "mp4" : "sound", fps = SPEEDS.includes(whole.fps) ? whole.fps : 30, hevc = false;
    const {choice, check} = editor.panel, choices = el("div", {className: "project-choices"}), go = el("button", {type: "button", className: "primary", textContent: t("project.export")}), leave = el("button", {type: "button", textContent: t("song.cancel")});
    const name = el("input", {type: "text", maxLength: 80, value: whole.name, placeholder: t("project.untitled"), ariaLabel: t("project.export.name")});
    const loop = editor.loop && !editor.path.length && el("input", {type: "checkbox", onchange: () => draw()}), part = loop && el("label", {className: "check"}, loop, el("span", {textContent: t("project.export.loop", {from: clock(editor.loop.from), to: clock(editor.loop.to)})}));
    const unmade = whole.clips.filter(({source}) => source.kind === "pending").length, facts = el("p", {className: "hint figures"});
    const range = () => loop?.checked ? editor.loop : {from: 0, to: lengthOf(whole)}, set = (name) => (next) => { wish[name] = next; this.keep(); draw(); };
    const draw = () => {
      const {from, to} = range(), seconds = (to - from) / RATE, size = sizeFor(whole, wish.short), codec = hevc ? wish.codec : "avc";
      const rows = [choice(t("project.export.kind"), kind, [...pictures ? [["mp4", "MP4"]] : [], ["sound", t("project.tab.songs")], ...lines ? [["lines", t("project.page.lines")]] : [], ...pictures ? [["still", t("project.export.still")]] : [], ...sounds ? [["song", t("project.export.library")]] : []], (next) => { kind = next; draw(); })];
      if (kind === "mp4") rows.push(choice(t("visuals.quality"), wish.short, SHORTS.map((short) => [short, {1440: "2K", 2160: "4K"}[short] || `${short}p`]), set("short")), choice(t("project.fps"), fps, SPEEDS.map((speed) => [speed, String(speed)]), (next) => { fps = next; draw(); }),
        choice(t("project.export.rate"), wish.rate, Object.keys(RATES).map((name) => [name, t(`project.export.rate.${name}`)]), set("rate")), hevc && choice(t("project.export.codec"), codec, [["avc", "H.264"], ["hevc", "HEVC"]], set("codec")), lines && check(t("project.export.srt"), wish.srt, set("srt")));
      if (kind === "sound") rows.push(choice(t("project.export.kind"), wish.sound, Object.keys(SOUND).map((name) => [name, name.toUpperCase()]), set("sound")));
      if (kind === "lines") rows.push(choice(t("project.export.kind"), wish.lines, [["srt", "SRT"], ["lrc", "LRC"]], set("lines")));
      choices.replaceChildren(...rows.filter(Boolean));
      facts.textContent = kind === "mp4" ? [clock(to - from, 0), `${size.width} × ${size.height}`, t("project.export.size", {size: weight((bitsFor({...size, fps, rate: RATES[wish.rate], codec}) + SOUND_BITS) * seconds)})].join(" · ") : kind === "sound" ? [clock(to - from, 0), t("project.export.size", {size: weight(SOUND[wish.sound] * seconds)})].join(" · ") : kind === "still" ? [clock(editor.playback.time), `${editor.project.width} × ${editor.project.height}`].join(" · ") : clock(to - from, 0);
      if (part) part.hidden = kind === "still";
      // Which encoders a computer has depends on the size, so it is asked anew.
      const asked = this.asked = {};
      encoders({...size, fps, codec: "hevc"}).then((found) => { if (this.asked === asked && Boolean(found) !== hevc) { hevc = Boolean(found); draw(); } }).catch(() => {});
    };
    draw();
    const bar = this.bar = el("progress", {max: 1, value: 0, hidden: true}), said = this.said = el("p", {className: "hint", role: "status"});
    leave.onclick = () => { if (editor.making) editor.making.abort(); else dialog.close(); };
    go.onclick = async () => {
      go.disabled = true; bar.hidden = false; choices.inert = name.disabled = true; said.textContent = "";
      const done = await this.write({kind, name: name.value.trim(), fps, codec: hevc ? wish.codec : "avc", range: range()});
      go.disabled = false; bar.hidden = true; choices.inert = name.disabled = false;
      said.textContent = done ? t(kind === "song" ? "project.export.saved" : "project.export.done") : "";
      if (done) leave.textContent = t("project.close"); else dialog.close();
    };
    dialog.oncancel = (event) => { if (editor.making) { event.preventDefault(); editor.making.abort(); } };
    dialog.onclose = () => dialog.remove();
    dialog.append(el("h2", {textContent: t("project.export")}), el("label", {className: "project-choice"}, el("span", {textContent: t("project.export.name")}), name), choices, ...[part, unmade ? el("p", {className: "hint", textContent: t("project.export.unmade", {count: unmade})}) : null, facts, bar, said].filter(Boolean), el("div", {className: "project-row end"}, leave, go));
    editor.root.append(dialog);
    dialog.showModal();
  }
  progress(text, share) { if (this.bar) { this.bar.value = share; this.said.textContent = `${t(text)} ${Math.round(share * 100)}%`; } }

  async write({kind, name, fps, codec, range: {from, to}}) {
    const {editor, wish} = this, abort = editor.making = new AbortController(), {signal} = abort, project = editor.whole, {id} = editor;
    editor.playback.pause(); editor.bar();
    try {
      if (kind === "still") give(URL.createObjectURL(await this.still()), `${name || "picture"}.png`);
      else if (kind === "lines") this.words(name, wish.lines, {from, to});
      else if (kind === "mp4") {
        await writeFilm({id, project, sounds: editor.sounds, short: wish.short, fps, rate: RATES[wish.rate], codec, from, to, signal, progress: (part, share) => this.progress(`project.export.${part}`, share)});
        give(`/api/projects/${id}/film`, `${name || "video"}.mp4`);
        if (wish.srt && linesOf(project).length) this.words(name, "srt", {from, to});
      } else {
        const channels = await render(project, editor.sounds, {from, to, signal, progress: (share) => this.progress("project.export.sound", share)});
        if (kind === "song") await this.song(channels, name, signal);
        else await this.sound(encodeWav(channels, RATE), wish.sound, name, id, signal);
      }
      return true;
    } catch (error) { editor.fail(error); return false; } finally { editor.making = null; editor.redraw(true); }
  }

  words(name, kind, range) { give(URL.createObjectURL(new Blob([writeLines(this.editor.whole, kind, range)], {type: "text/plain"})), `${name || "captions"}.${kind}`); }

  /** A WAV file is written here; the service makes the other kinds out of it. */
  async sound(wav, kind, name, id, signal) {
    const file = `${name || "mix"}.${kind}`;
    if (kind === "wav") { give(URL.createObjectURL(new Blob([wav], {type: "audio/wav"})), file); return; }
    const address = `/api/projects/${id}/sound`;
    await sendPieces(address, wav, {signal});
    await send(`${address}?format=${kind}`, undefined, {signal});
    give(`/api/projects/${id}/sound?format=${kind}`, file);
  }

  async song(channels, name, signal) {
    // A song in the library is not louder than a file can hold.
    const peak = channels.reduce((most, data) => data.reduce((a, v) => Math.max(a, Math.abs(v)), most), 0);
    if (peak > 1) for (const data of channels) for (let i = 0; i < data.length; i++) data[i] /= peak;
    await send("/api/library/upload", encodeWav(channels, RATE), {signal, headers: {"Content-Type": "audio/wav", "X-Filename": encodeURIComponent(`${name || "mix"}.wav`)}});
    document.dispatchEvent(new CustomEvent("library-changed"));
  }

  /** The picture at the playhead, in the size of the project. */
  async still() {
    const {project, playback} = this.editor, files = new Files(() => {}), scene = new Scene({project: () => project}), canvas = document.createElement("canvas"), screen = new Screen(canvas, {files, scene});
    try {
      screen.resize(project, project.width);
      await scene.read();
      await screen.drawExact(project, Math.min(playback.time, lengthOf(project) - 1));
      // Its picture is gone after this turn, so it is copied at once.
      const page = new OffscreenCanvas(canvas.width, canvas.height); page.getContext("2d").drawImage(canvas, 0, 0);
      return await page.convertToBlob({type: "image/png"});
    } finally { screen.close(); files.close(); scene.close(); }
  }
}
