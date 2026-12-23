// Which video model makes the clips: those on this computer, with their download, and those of
// online services, with the person's own API key. The Visuals tab and the clips window show it.
import {serverText, t} from "/i18n.js";

const POLL = 700;
let count = 0;

/** The video models in two groups: on this computer, and online. Where clips would take too long
 *  here, the online ones come first. */
export function grouped({models, slow_video: slow}) {
  const videos = models.filter(({video}) => video);
  const here = {id: "here", models: videos.filter(({online}) => !online)}, online = {id: "online", models: videos.filter((model) => model.online)};
  here.models.sort((a, b) => Boolean(b.installed) - Boolean(a.installed) || Boolean(b.recommended) - Boolean(a.recommended));
  return (slow ? [online, here] : [here, online]).filter((group) => group.models.length);
}

/** The model to show at first: the one in use, or the first of the list. Where clips take too long
 *  here, a model of this computer counts as in use only once somebody chose it. */
export function first(overview) {
  const groups = grouped(overview), used = overview.models.find(({id}) => id === overview.video_model);
  const wanted = used?.online || overview.video_chosen || !overview.slow_video;
  return (wanted && usable(overview, used) ? used : groups[0]?.models[0])?.id;
}

/** Whether clips can be made with it now. A model of this computer needs the engine too. */
export const usable = (overview, model) => Boolean(model?.installed) && (Boolean(model.online) || Boolean(overview.supported && overview.engine));

export class VideoModels {
  /** `box` is filled; `ask(path, body)` asks the service; `size(bytes)` writes a size; `changed(overview)`
   *  follows every answer. `library` is the desktop app's model library, where there is one. */
  constructor(box, {ask, size, changed, library}) {
    Object.assign(this, {box, ask, size, changed, library, note: "", editing: false, locked: false});
    const make = (tag, set = {}) => Object.assign(document.createElement(tag), set);
    const name = `video-model-${count += 1}`;
    this.label = make("label", {htmlFor: name});
    this.select = make("select", {id: name, onchange: () => this.choose(this.select.value)});
    this.about = make("p", {className: "hint"});
    this.go = make("button", {type: "button", className: "primary", onclick: () => this.act({install: this.id})});
    this.bar = make("progress", {max: 1, value: 0});
    this.stop = make("button", {type: "button", onclick: () => this.act({cancel: true})});
    this.form = make("form", {onsubmit: (event) => { event.preventDefault(); this.save(); }});
    this.key = make("input", {type: "password", autocomplete: "off", spellcheck: false, maxLength: 500, dir: "ltr", oninput: () => { this.keep.disabled = !this.key.value.trim(); }});
    this.keep = make("button", {type: "submit", className: "primary", disabled: true});
    this.form.append(this.key, this.keep);
    this.links = make("p", {className: "hint video-model-links"});
    this.fault = make("p", {className: "video-model-fault"});
    this.fault.setAttribute("role", "alert");
    this.box.classList.add("video-models");
    this.box.append(this.label, this.select, this.about, this.go, this.bar, this.stop, this.form, this.links, this.fault);
  }

  get model() { return this.overview?.models.find(({id}) => id === this.id); }
  get ready() { return usable(this.overview, this.model); }

  /** Show what the service says. A model somebody is looking at stays chosen. */
  take(overview) {
    this.overview = overview;
    const loading = overview.install?.status === "running" && overview.models.find(({id, video}) => video && id === overview.install.model);
    if (!this.model) this.id = loading ? loading.id : first(overview);
    this.show();
    this.follow();
  }

  /** Ask again while a model is downloaded and this is on the screen. */
  follow() {
    clearTimeout(this.timer);
    if (this.overview.install?.status !== "running") return;
    this.timer = setTimeout(async () => {
      if (this.box.checkVisibility?.() ?? true) {
        try { this.overview = await this.ask("/api/pictures"); this.changed(this.overview); this.show(); } catch { /* the service is restarting: ask again */ }
      }
      this.follow();
    }, POLL);
  }

  async choose(id) {
    this.id = id;
    this.note = this.key.value = "";
    this.editing = false;
    this.show();
    if (usable(this.overview, this.model)) await this.act({model: id});
    else this.changed(this.overview);
  }

  async act(body) {
    this.note = "";
    try { this.overview = await this.ask("/api/pictures", body); }
    catch (error) { this.note = serverText(error.message); }
    this.show();
    this.changed(this.overview);
    this.follow();
  }

  /** Keep the key and use the model it was entered for. The page forgets the key at once. */
  async save() {
    const key = this.key.value.trim(), {id, model} = this;
    if (!key) return;
    this.key.value = "";
    this.keep.disabled = true;
    await this.act({provider: model.online, key});
    if (this.note) return;
    this.editing = false;
    await this.act({model: id});
  }

  show() {
    const {overview, model} = this;
    if (!model) return;
    const {install} = overview, provider = overview.providers.find(({id}) => id === model.online), here = !model.online;
    const loading = here && install?.status === "running" && install.model === model.id;
    const missing = here && overview.supported && !usable(overview, model) && !loading, asking = Boolean(provider) && (!provider.key || this.editing);
    this.label.textContent = t("clips.model");
    const groups = grouped(overview).map((group) => ({label: t(`clips.model.${group.id}`), models: group.models.map((item) => {
      const more = [item.recommended && (item.online || !overview.slow_video) && t("pictures.recommended"),
        !item.online && !item.installed && t("clips.model.absent", {size: this.size(item.download)})];
      return [[item.name, ...more].filter(Boolean).join(" · "), item.id];
    })}));
    // Written anew only when it changed: an open list would close while a download goes on.
    const listed = JSON.stringify(groups);
    if (listed !== this.listed) {
      this.listed = listed;
      this.select.replaceChildren(...groups.map(({label, models}) => {
        const part = Object.assign(document.createElement("optgroup"), {label});
        part.append(...models.map(([text, id]) => new Option(text, id)));
        return part;
      }));
    }
    this.select.value = model.id;
    this.select.disabled = this.locked;
    const seconds = Math.round(model.video.seconds);
    this.about.textContent = provider ? t("clips.model.sent", {name: provider.name, seconds})
      : !overview.supported ? `${t("clips.unsupported")} ${serverText(overview.reason || "")}`
        : loading ? install.checking ? t("pictures.checking", {name: model.name}) : t("pictures.fetching", {name: model.name, done: this.size(install.bytes_done), size: this.size(install.bytes)})
          : `${overview.slow_video ? `${t("clips.model.slow")} ` : ""}${t("clips.model.local", {seconds})}`;
    this.go.hidden = !missing;
    this.go.disabled = install?.status === "running";
    this.go.classList.toggle("primary", !overview.slow_video);
    this.go.textContent = t("pictures.install", {size: this.size(model.download)});
    this.bar.hidden = this.stop.hidden = !loading;
    this.bar.value = loading && install.bytes ? install.bytes_done / install.bytes : 0;
    this.stop.textContent = t("pictures.stop");
    this.form.hidden = !asking;
    this.key.placeholder = provider ? t("clips.key", {name: provider.name}) : "";
    this.key.setAttribute("aria-label", this.key.placeholder);
    this.keep.textContent = t("clips.key.save");
    const linked = JSON.stringify([model.id, asking, provider?.saved, t("clips.key.prices")]);
    if (linked !== this.linked) {
      this.linked = linked;
      this.links.replaceChildren(...this.linksOf(provider, model, asking));
      this.links.hidden = !this.links.childNodes.length;
    }
    const failed = here && install?.status === "failed" && install.model === model.id ? serverText(install.error) : "";
    this.fault.textContent = this.note || failed;
    this.fault.hidden = !this.fault.textContent;
  }

  linksOf(provider, model, asking) {
    const link = (href, text) => Object.assign(document.createElement("a"), {href, target: "_blank", rel: "noreferrer", textContent: text});
    const button = (text, onclick) => Object.assign(document.createElement("button"), {type: "button", className: "quiet", textContent: text, onclick});
    if (!provider) return [...model.page ? [link(model.page, model.license)] : [], ...this.library ? [Object.assign(link(this.library, t("pictures.library")), {target: ""})] : []];
    const links = [link(provider.prices, t("clips.key.prices"))];
    if (asking) links.unshift(link(provider.keys, t("clips.key.get")));
    else links.push(button(t("clips.key.change"), () => { this.editing = true; this.show(); this.key.focus(); }));
    // A key from the environment is not this page's to remove.
    if (provider.saved) links.push(button(t("clips.key.remove"), async () => { this.editing = false; await this.act({provider: provider.id, key: ""}); }));
    return links;
  }
}
