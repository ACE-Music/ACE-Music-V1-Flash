// What is made right on the timeline: speech, sounds, music, pictures and videos. What is asked for
// lies there at once as a clip that can be moved, and the service puts the finished thing into it.
// A clip that was made keeps its words, so that it can be made again, and its earlier tries.
import {serverText, t} from "/i18n.js";
import {size} from "/pictures.js";
import {RATE, clipOf, endOf, swap, trackOf} from "/project-edit.js";

const el = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children.filter((child) => child !== null && child !== undefined)); return node; };
const KINDS = ["speech", "sound", "music", "picture", "video"];
/** The parts of a storyboard: a blank line begins the next clip. */
export const partsOf = (text) => text.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
const DESKTOP = new URLSearchParams(globalThis.location?.search).get("client") === "desktop", TASKS = {speech: "tts", sound: "sfx", picture: "picture", video: "clip"};

const KEPT = "acemusic-project-make", ADD = "+";
const kept = (store) => { try { return JSON.parse(store.getItem(KEPT)); } catch { return null; } };

/** The models of a kind that can be chosen, those that are ready first. For pictures and videos also those that
 *  wait for their download or a key; `overview` is what `/api/pictures` says. */
export function choices(kind, ready, overview) {
  if (kind === "speech" || kind === "sound") return (ready?.[kind] || []).map((model) => ({...model, usable: true}));
  const {supported, engine, slow_video: slow, models = []} = overview || {};
  const list = models.filter(({video, online}) => Boolean(video) === (kind === "video") && (online || supported))
    .map((model) => ({...model, ...model.video && {seconds: model.video.seconds, lengths: model.video.lengths}, usable: Boolean(model.installed && (model.online || engine))}));
  const rank = ({usable, online, recommended}) => (usable ? 0 : 4) + (slow && kind === "video" && !online ? 2 : 0) + (recommended ? 0 : 1);
  return list.map((model, i) => [rank(model), i, model]).sort(([a, i], [b, j]) => a - b || i - j).map(([, , model]) => model);
}

export class Maker {
  constructor(editor) {
    this.editor = editor; this.jobs = new Map(); this.ready = null; this.files = null;
    // What was written and chosen outlives the restart that another music model needs, and the way to the model library.
    const {kind = "speech", words = {}, chosen = {}} = kept(sessionStorage) || {};
    Object.assign(this, {kind, words, chosen: {...kept(localStorage), ...chosen}});
  }
  keep() { try { sessionStorage.setItem(KEPT, JSON.stringify({kind: this.kind, words: this.words, chosen: this.chosen})); localStorage.setItem(KEPT, JSON.stringify(this.chosen)); } catch { /* kept for as long as the page is open */ } }

  async ask(path, body) {
    const response = await fetch(`/api/projects/${this.editor.id}/${path}`, body === undefined ? {} : {method: "POST", body: JSON.stringify(body), headers: {"Content-Type": "application/json"}}).catch(() => { throw new Error(t("error.service_gone")); });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(serverText(data.error || response.statusText));
    return data;
  }

  /** What is being made, as the service says with every look at the changes. */
  take(jobs = []) {
    const before = this.jobs, key = JSON.stringify(jobs.map(({clip, state, done, error}) => [clip, state, Math.round((done || 0) * 100), error]));
    this.jobs = new Map(jobs.map((job) => [job.clip, job]));
    if (key === this.key) return;
    this.key = key;
    const {editor} = this;
    if (!editor.lanes) return;
    for (const [id, node] of editor.lanes.nodes) this.mark(node, clipOf(editor.project, id));
    const changed = (id) => before.get(id)?.state !== this.jobs.get(id)?.state || before.get(id)?.done !== this.jobs.get(id)?.done;
    if ([...editor.selected].some(changed)) editor.panel.facts();
    if ([...before.keys()].some((id) => !this.jobs.has(id))) this.files = null;
    this.list?.();
  }

  /** waiting, making, failed, or lost when the service was started anew and nobody makes it. */
  stateOf(clip) { return this.jobs.get(clip.id)?.state || (clip.source.kind === "pending" ? "lost" : null); }
  mark(node, clip) {
    const state = clip && this.stateOf(clip), {done} = this.jobs.get(clip?.id) || {};
    if (state) node.dataset.making = state; else delete node.dataset.making;
    node.style.setProperty("--done", done || 0);
  }
  stateText(clip) {
    const job = this.jobs.get(clip.id), state = this.stateOf(clip);
    if (state === "failed") return serverText(job.error.replace(/^The (picture|video) could not be drawn: /, ""));
    return t(`project.make.${state}`) + (state === "making" && job.done ? ` ${Math.round(job.done * 100)}%` : "");
  }

  /** Ask for clips; what others see and what is asked for lie on the same timeline. */
  async order(body) {
    const {editor} = this;
    await editor.keeper.flush();
    const {clips, making} = await this.ask("make", {by: "page", paid: true, note: t("project.note.make"), ...body});
    this.take(making);
    await editor.keeper.look();
    return clips;
  }
  async cancel(clip) { const {making} = await this.ask("make", {cancel: clip.id, by: "page"}); this.take(making); await this.editor.keeper.look(); }

  // ---- the tab ----

  async tab(body) {
    const {editor} = this, {panel} = editor, drawn = (path) => fetch(path).then((answer) => answer.ok ? answer.json() : null, () => null);
    try { [this.ready, this.overview, this.songs] = await Promise.all([this.ask("make"), drawn("/api/pictures"), editor.songModels?.().catch(() => null)]); }
    catch (error) { body.replaceChildren(el("p", {className: "hint", textContent: error.message})); return; }
    if (panel.tab !== "make" || !body.isConnected) return;
    this.take(this.ready.jobs);
    this.draw(body);
    this.follow(body);
  }

  /** Look again while a model is downloaded, or the music model is being loaded. */
  follow(body) {
    clearTimeout(this.timer);
    const loading = () => this.overview?.install?.status === "running", warming = this.kind === "music" && !this.ready.music.ready;
    if (!loading() && !warming) return;
    this.timer = setTimeout(async () => {
      if (!body.isConnected || this.editor.panel.tab !== "make") return;
      const before = loading();
      try { if (warming) this.ready = await this.ask("make"); else this.overview = await (await fetch("/api/pictures")).json(); } catch { /* the service is being started anew */ }
      if (before && !loading()) { this.tab(body); return; }
      // Written anew only where something moves: words that are being typed stay as they are.
      if (warming && this.ready.music.ready) this.draw(body); else if (before) this.loading?.();
      this.follow(body);
    }, warming ? 2000 : 700);
  }

  models(kind = this.kind) { return choices(kind, this.ready, this.overview); }
  model(kind = this.kind) {
    const list = this.models(kind), used = kind === "video" ? this.overview?.video_model : this.overview?.model;
    return list.find(({id}) => id === this.chosen[kind]) || list.find(({id, usable}) => usable && id === used) || list[0];
  }

  /** The choice of a model, always the first row: what is here, what can be fetched, and the way to more. */
  modelRow(body, list, model) {
    const {kind} = this, again = () => this.draw(body), task = TASKS[kind] || "music", select = el("select", {ariaLabel: t("project.make.model")});
    const option = ({id, name, usable, online, download}) => new Option([name, !usable && (online ? t("project.make.key") : t("clips.model.absent", {size: size(download)}))].filter(Boolean).join(" · "), id);
    if (kind === "music") {
      const songs = this.songs || [], now = songs.findIndex(({current}) => current);
      if (now < 0) select.append(new Option(songs.length ? t("project.make.choose") : t("project.make.absent"), ""));
      select.append(...songs.map(({name}, i) => new Option(name, String(i))));
      select.value = now < 0 ? "" : String(now);
    } else {
      // The pictures' models are many and all of this computer: what is ready stands apart.
      const local = list.filter(({online}) => !online), parts = (kind === "picture" ? [["here", local.filter(({usable}) => usable)], ["fetch", local.filter(({usable}) => !usable)]]
        : [["here", local], ["online", list.filter(({online}) => online)]]).filter(([, models]) => models.length);
      if (kind === "video" && list[0]?.online) parts.reverse();
      if (parts.length > 1) for (const [name, models] of parts) { const part = el("optgroup", {label: t(name === "fetch" ? "project.make.fetch" : `clips.model.${name}`)}); part.append(...models.map(option)); select.append(part); }
      else select.append(...list.map(option));
      if (!list.length) select.append(new Option(t("project.make.absent"), ""));
      select.value = model?.id || "";
    }
    if (DESKTOP) select.append(new Option(t("project.make.more"), ADD));
    select.disabled = select.options.length < 2 && !select.value;
    select.onchange = async () => {
      const {value} = select;
      if (value === ADD) { this.keep(); again(); location.assign(`/__desktop/setup?task=${task}`); return; }
      if (kind !== "music") { this.chosen[kind] = value; this.keep(); again(); return; }
      again();
      // Another music model starts the service anew, and what is being made would be lost.
      if ([...this.jobs.values()].some(({state}) => state !== "failed")) { this.editor.fail(new Error(t("project.make.busy"))); return; }
      this.keep();
      try { await this.songs[Number(value)]?.use(); } catch (error) { this.editor.fail(error); }
    };
    return el("label", {className: "project-pick"}, el("span", {textContent: t("project.make.model")}), select);
  }

  /** What stands between a model and its use: a download, a key, or a model of its kind at all. */
  missing(body, model) {
    const {kind, editor} = this, box = el("div", {className: "project-missing"}), hint = el("p", {className: "hint"}), wide = (text, onclick, primary) => el("button", {type: "button", className: primary ? "primary" : "project-add", textContent: text, onclick});
    this.loading = null;
    if (kind === "music") { box.append(el("p", {className: "hint", textContent: serverText(this.ready.music.reason)})); return box; }
    if (!model) {
      const drawn = kind === "picture" || kind === "video";
      hint.textContent = drawn && this.overview?.reason ? serverText(this.overview.reason) : [t(`project.make.none.${kind}`), !DESKTOP && !drawn && t("settings.setup.elsewhere")].filter(Boolean).join(" ");
      box.append(hint, ...DESKTOP ? [wide(t("project.make.library"), () => { this.keep(); location.assign(`/__desktop/setup?task=${TASKS[kind]}`); })] : []);
      return box;
    }
    if (model.online) {
      box.append(el("p", {className: "hint", textContent: t("clips.model.nokey")}), ...editor.settings ? [wide(t("clips.model.enter"), async () => { this.chosen[kind] = model.id; await editor.settings(model.title); this.tab(body); }, true)] : []);
      return box;
    }
    const act = async (body_) => {
      try {
        const answer = await fetch("/api/pictures", {method: "POST", body: JSON.stringify(body_), headers: {"Content-Type": "application/json"}}), data = await answer.json();
        if (!answer.ok) throw new Error(serverText(data.error));
        this.overview = data;
      } catch (error) { editor.fail(error); }
      this.loading?.();
      this.follow(body);
    };
    const get = wide(t("pictures.install", {size: size(model.download)}), () => { this.chosen[kind] = model.id; this.keep(); act({install: model.id}); }, true), bar = el("progress", {max: 1}), stop = wide(t("pictures.stop"), () => act({cancel: true}));
    this.loading = () => {
      const {install, slow_video: slow} = this.overview, busy = install?.status === "running", mine = busy && install.model === model.id;
      get.hidden = mine; get.disabled = busy; bar.hidden = stop.hidden = !mine;
      bar.value = mine && install.bytes ? install.bytes_done / install.bytes : 0;
      hint.classList.toggle("project-fault", install?.status === "failed" && install.model === model.id);
      hint.textContent = mine ? install.checking ? t("pictures.checking", {name: model.name}) : t("pictures.fetching", {name: model.name, done: size(install.bytes_done), size: size(install.bytes)})
        : install?.status === "failed" && install.model === model.id ? serverText(install.error) : kind === "video" && slow ? t("clips.model.slow") : model.license || "";
    };
    this.loading();
    box.append(hint, get, bar, stop);
    return box;
  }

  draw(body) {
    const {editor, kind} = this, {panel} = editor, again = () => { this.draw(body); this.follow(body); }, list = this.models(), model = this.model(), possible = kind === "music" ? this.ready.music.ready : Boolean(model?.usable);
    const kinds = el("div", {className: "segment small project-makes", role: "group", ariaLabel: t("project.tab.make")});
    for (const name of KINDS) kinds.append(el("button", {type: "button", ariaPressed: name === kind, textContent: t(`project.make.${name}`), onclick: () => { this.kind = name; this.keep(); again(); }}));
    const chooser = this.modelRow(body, list, model);
    if (!possible) { this.list = null; body.replaceChildren(kinds, chooser, this.missing(body, model)); return; }
    this.loading = null;
    const words = el("textarea", {rows: 5, value: this.words[kind] || "", placeholder: t(`project.make.words.${kind}`), ariaLabel: t(`project.make.${kind}`), dir: "auto"}), go = el("button", {type: "button", className: "primary"});
    const count = () => { const parts = kind === "music" ? 1 : partsOf(words.value).length; go.textContent = parts > 1 ? t("project.make.go.many", {count: parts}) : t("project.make.go"); go.disabled = !words.value.trim(); };
    words.oninput = () => { this.words[kind] = words.value; this.keep(); count(); };
    words.onkeydown = (event) => { if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !go.disabled) { event.preventDefault(); go.click(); } };
    count();
    const pick = (name, list, value, on) => { const select = el("select", {onchange: () => on(select.value)}, ...list.map(([id, text]) => new Option(text, id, false, id === value))); return el("label", {className: "project-pick"}, el("span", {textContent: name}), select); };
    const rows = [];
    const voices = model?.fields?.voice_id?.values, voiceKey = `voice ${model?.id}`;
    if (kind === "speech" && voices?.length > 1) rows.push(pick(t("project.make.voice"), [["", t("project.make.voice.fits")], ...voices.map((voice) => [voice, voice])], this.chosen[voiceKey] || "", (voice) => { this.chosen[voiceKey] = voice; }));
    let seconds = this.chosen[`${kind} seconds`] || {sound: 5, music: 60}[kind];
    const lengths = kind === "video" ? model.lengths || (model.seconds ? [model.seconds] : []) : [];
    if (lengths.length > 1) { seconds = lengths.includes(seconds) ? seconds : model.seconds; rows.push(pick(t("project.make.length"), lengths.map((one) => [one, t("project.make.seconds", {seconds: one})]), seconds, (value) => { this.chosen["video seconds"] = seconds = Number(value); })); }
    if (kind === "sound" || kind === "music") {
      const most = kind === "music" ? 300 : Math.min(120, model.fields.duration_sec?.max || 30);
      rows.push(panel.slider(t("project.make.length"), Math.min(seconds, most), {min: kind === "music" ? 10 : 1, max: most, step: 1, shown: (v) => t("project.make.seconds", {seconds: v}), on: (value) => { this.chosen[`${kind} seconds`] = seconds = value; }}));
    }
    const {time} = editor.playback, seen = kind === "video" && editor.project.clips.some((clip) => trackOf(editor.project, clip.track).kind === "picture" && clip.source.kind !== "pending" && clip.start <= time + RATE / 4 && endOf(clip) >= time - RATE / 4);
    const goesOn = seen && el("label", {className: "check"}, el("input", {type: "checkbox", checked: Boolean(this.chosen.goesOn), onchange: (event) => { this.chosen.goesOn = event.target.checked; }}), el("span", {textContent: t("project.make.goes_on")}));
    const underway = el("div", {className: "project-items"});
    this.list = () => {
      if (!underway.isConnected) return;
      underway.replaceChildren(...[...this.jobs.values()].map((job) => {
        const clip = clipOf(editor.project, job.clip), node = el("button", {type: "button", className: "project-item", title: job.name, onclick: () => { const at = clipOf(editor.project, job.clip); if (at) { editor.select(new Set([at.id])); editor.seek(at.start); } }}, el("i", {className: "project-dot"}), el("span", {}, el("b", {textContent: job.name}), el("small", {textContent: clip ? this.stateText(clip) : t(`project.make.${job.state}`)})));
        node.dataset.making = job.state;
        return node;
      }));
    };
    go.onclick = async () => {
      const parts = kind === "music" ? [words.value.trim()] : partsOf(words.value), at = editor.playback.time / RATE;
      const said = {kind, ...model && kind !== "music" && {model: model.id}, ...voices && this.chosen[voiceKey] && {voice: this.chosen[voiceKey]}, ...seconds && {seconds}};
      go.disabled = true;
      try {
        // Each part of a film goes on from the last picture of the one before, if that is wanted.
        const clips = await this.order({items: parts.map((text, i) => ({...said, text, ...!i && {start: at}, ...goesOn && this.chosen.goesOn && {as: `part${i}`, from: i ? `$part${i - 1}` : at}}))});
        this.words[kind] = words.value = "";
        this.keep();
        editor.select(new Set(clips.slice(0, 1)));
      } catch (error) { editor.fail(error); }
      count();
    };
    const online = kind === "music" ? this.ready.music.online : model.online;
    body.replaceChildren(kinds, chooser, words, ...rows, ...goesOn ? [goesOn] : [], go, el("p", {className: "hint", textContent: [online && t("project.make.online"), kind !== "music" && t("project.make.parts"), !DESKTOP && (kind === "speech" || kind === "sound") && list.length < 2 && t("settings.setup.elsewhere")].filter(Boolean).join(" ")}), underway);
    this.list();
  }

  // ---- a clip that was made, or is being made ----

  /** The words of a made clip, what becomes of it, and its tries. */
  facts(clip) {
    const {editor} = this, {made} = clip.source, state = this.stateOf(clip), active = state === "waiting" || state === "making", {panel} = editor;
    const words = el("textarea", {rows: 3, value: made.text, ariaLabel: t(`project.make.${made.kind}`), dir: "auto", disabled: active}), out = [words];
    if (state) out.push(el("p", {className: `hint${state === "failed" ? " project-fault" : ""}`, role: "status", textContent: this.stateText(clip)}));
    const run = (act) => async () => { document.activeElement?.blur(); try { await act(); } catch (error) { editor.fail(error); } };
    out.push(el("div", {className: "project-row"}, active ? panel.act(t("project.make.stop"), run(() => this.cancel(clip)))
      : panel.act(t(state ? "project.make.retry" : "project.make.again"), run(() => this.order({clip: clip.id, text: words.value.trim() || made.text})))));
    const tries = this.files?.filter(({group}) => group === clip.source.group) || [];
    if (!this.files) this.ask("files").then(({files}) => { this.files = files; if (editor.selected.has(clip.id)) panel.facts(); }, () => {});
    if (tries.length > 1) out.push(panel.choice(t("project.make.tries"), tries.findIndex(({url, id}) => clip.source.url ? url === clip.source.url : id && id === clip.source.id), tries.map((_, i) => [i, String(i + 1)]), (i) => {
      const {name, ...source} = tries[i];
      editor.commit(swap(editor.project, clip.id, {...source, name}), t("project.note.try"));
    }));
    return panel.group(t(`project.make.${made.kind}`), ...out);
  }

  /** Read texts aloud, each where it is shown. */
  async aloud(clips) {
    try { await this.order({items: clips.map(({source, start}) => ({kind: "speech", text: source.text, start: start / RATE}))}); } catch (error) { this.editor.fail(error); }
  }
}
