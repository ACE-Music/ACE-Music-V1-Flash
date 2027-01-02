// The captions of a project: what is said in its clips, written down by a model on this computer.
// The lyrics of a song are its own, with the times that the song's page shows.
import {DESKTOP, el} from "/dom.js";
import {addTrack, clipOf, place, remove} from "/project-edit.js";
import {captionClips, sings, spoken, voices} from "/project-hear.js";
import {language as shown, t} from "/i18n.js";
import {LINES, decoded, readLines, withLyrics} from "/project-lines.js";
import {ask} from "/request.js";
import {readiness, readinessKey} from "/studio.js";
import {settled} from "/timed-lyrics.js";

/** The languages whose words the aligner can place in time, as the model names them. */
const LANGUAGES = {Chinese: "zh", Cantonese: "yue", English: "en", Japanese: "ja", Korean: "ko", French: "fr", German: "de", Italian: "it", Portuguese: "pt", Russian: "ru", Spanish: "es"};

export class Captions {
  constructor(editor) { Object.assign(this, {editor, clear: true, language: "", busy: null}); }

  /** The part of the texts that makes captions. */
  section() {
    const {busy} = this, names = new Intl.DisplayNames([shown], {type: "language"}), box = el("div", {className: "project-captions"});
    if (busy) box.append(el("p", {className: "hint", textContent: t("project.captions.listening")}), el("progress"), el("button", {type: "button", className: "project-add", textContent: t("project.captions.stop"), onclick: () => busy.abort()}));
    else {
      const pick = el("select", {ariaLabel: t("project.captions.language"), onchange: () => { this.language = pick.value; }}, new Option(t("project.captions.auto"), ""), ...Object.entries(LANGUAGES).map(([name, code]) => new Option(names.of(code), name)));
      pick.value = this.language;
      const clear = el("input", {type: "checkbox", checked: this.clear, onchange: () => { this.clear = clear.checked; }});
      box.append(el("div", {className: "project-choice"}, el("span", {textContent: t("project.captions.language")}), pick), el("label", {className: "check"}, clear, el("span", {textContent: t("project.captions.clear")})),
        el("div", {className: "project-row"}, ...["speech", "lyrics"].map((what) => el("button", {type: "button", className: "quiet", textContent: t(`project.captions.${what}`), onclick: () => this.make(what)})), el("button", {type: "button", className: "quiet", textContent: t("project.captions.import"), onclick: () => this.choose()})));
    }
    if (this.missing) box.append(el("p", {className: "hint", textContent: this.missing}), ...DESKTOP ? [el("button", {type: "button", className: "project-add", textContent: t("project.captions.model"), onclick: () => location.assign("/__desktop/setup?task=studio")})] : []);
    return box;
  }
  redraw() { const {panel} = this.editor; if (panel.tab === "text") panel.shelf(); }

  /** Write down what is said, or with "lyrics" what is sung, in all clips or in some. `given` is what was heard in them before. */
  async make(what, clips = null, {given = null, clear = this.clear} = {}) {
    const {editor} = this;
    if (this.busy) return;
    const abort = this.busy = new AbortController(), {signal} = abort, address = `/api/projects/${editor.id}/captions`, job = crypto.randomUUID().replaceAll("-", "");
    this.missing = null; this.redraw(); editor.say(t("project.captions.listening"), true);
    try {
      const songs = what === "lyrics" && await this.songs(clips, given, signal);
      if (songs) {
        const next = withLyrics(clear ? this.cleared() : editor.project, songs, t("project.lyrics")), count = next.clips.filter(({source}) => source.song && songs.some(({clip}) => clip.source.id === source.song)).length;
        editor.commit(next, t("project.lyrics")); editor.say(t("project.lyrics.done", {count}));
        return;
      }
      const {models, engine} = await ask(address), reason = readiness(models, engine);
      if (reason) { this.missing = t(readinessKey(reason, "asr")); editor.say(this.missing); return; }
      const sound = await spoken(editor.project, editor.sounds, {sung: what === "lyrics", clips, signal});
      if (!sound) { editor.say(t("project.captions.none")); return; }
      const file = new URLSearchParams((await editor.upload(sound, "wav")).split("?")[1]).get("file");
      signal.throwIfAborted();
      signal.addEventListener("abort", () => ask(address, {cancel: job}).catch(() => {}));
      editor.say(t("project.captions.listening"), true);
      const {lines} = await ask(address, {file, job, what, ...this.language && {language: this.language}});
      signal.throwIfAborted();
      if (!lines.length) { editor.say(t("project.captions.none")); return; }
      this.put(lines);
    } catch (error) { if (signal.aborted) editor.say(""); else editor.fail(error); } finally { this.busy = null; this.redraw(); }
  }

  /** The clips that sing with the timed lines of their songs; null when a model has to listen to the project instead. */
  async songs(wanted, given, signal) {
    const {project} = this.editor, known = new Map(), out = [];
    for (const clip of wanted ? wanted.map((id) => clipOf(project, id)) : voices(project, true).filter((clip) => clip.source.kind !== "stem" || sings(clip))) {
      const {id, kind, stem} = clip.source;
      if (!["song", "stem"].includes(kind)) return null;
      if (!known.has(id)) known.set(id, await this.words(id, signal));
      signal.throwIfAborted();
      // Another voice may sing other words.
      const own = known.get(id), found = own && (kind === "song" || stem === own.source) ? own : given;
      if (!found?.lines?.length) return null;
      out.push({clip, found});
    }
    return out.length ? out : null;
  }

  /** The lyrics of a song with their times. It is listened to when they have none yet, as on its page. */
  async words(id, signal) {
    const path = `/api/sessions/${id}`, read = () => ask(`${path}/timed-lyrics`);
    let state = await read();
    if (!state.sung) {
      // An upload without lyrics has those that were heard in its voice.
      for (const {name, lyrics} of (await ask(`${path}/stems`)).stems || []) if (lyrics && sings({source: {kind: "stem", stem: name}})) return {...await ask(`${path}/stems/${name}/lyrics`), source: name};
      return null;
    }
    if (!state.lines.length && !state.track && state.job?.status !== "running") {
      const {tools, engine} = await ask(`${path}/stems`);
      if (!state.source || readiness(tools?.asr, engine)) return null;
      await ask(`${path}/timed-lyrics`, {});
      signal.addEventListener("abort", () => ask(`${path}/stems/cancel`, {}).catch(() => {}));
      state = null;
    }
    state = state?.job?.status !== "running" && state || await settled(read, () => {}, () => signal.aborted);
    if (state?.job?.status === "failed" && !state.lines.length) throw new Error(state.job.error);
    return state;
  }

  /** Take the lines out of a file of captions. */
  choose() { const picker = el("input", {type: "file", accept: LINES.map((ending) => `.${ending}`).join(), onchange: () => { const [file] = picker.files; if (file) this.read(file, this.clear).catch((error) => this.editor.fail(error)); }}); picker.click(); }
  async read(file, clear = false) {
    const lines = file.size > 8e6 ? [] : readLines(decoded(new Uint8Array(await file.arrayBuffer())));
    if (!lines.length) { this.editor.say(t("project.captions.unreadable", {name: file.name})); return; }
    this.put(lines, clear);
  }

  /** The project without the captions that are there; a track that held nothing else goes with them. */
  cleared() {
    const {project} = this.editor, old = project.clips.filter(({source}) => source.caption), rows = new Set(old.map(({track}) => track)), next = old.length ? remove(project, new Set(old.map(({id}) => id))) : project;
    return {...next, tracks: next.tracks.filter(({id}) => !rows.has(id) || next.clips.some(({track}) => track === id))};
  }

  put(lines, clear = this.clear) {
    const {editor} = this;
    let next = clear ? this.cleared() : editor.project;
    const made = addTrack(next, "text", {name: t("project.captions.track")});
    next = made.project;
    for (const {source, ...where} of captionClips(lines)) next = place(next, source, {...where, track: made.track.id}).project;
    editor.commit(next, t("project.captions"));
    editor.say(t("project.captions.done", {count: lines.length}));
  }
}
