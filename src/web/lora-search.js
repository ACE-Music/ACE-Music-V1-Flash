// The LoRAs of other people, in the window that loads one. The service knows what Hugging Face has
// for the model that runs, checks a file before it downloads it, and tells the trigger word.
import {language, serverText, t} from "/i18n.js";
import {size} from "/pictures.js";
import {steady} from "/steady.js";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };
const wait = () => new Promise((done) => setTimeout(done, 1000));
const SHOWN = 60;

/** A repository somebody typed or pasted instead of words to search for. */
export const repositoryOf = (text) => /^(?:https?:\/\/[^/]+\/)?([\w.-]+\/[\w.-]+)(?:\/.*)?$/.exec(text.trim())?.[1] ?? "";
/** What the program calls a LoRA: PEFT gives every file the same name, so its folder says which it is. */
export const loraName = ({repository, file}) => {
  const parts = file.split("/"), name = parts.pop();
  return /^(adapter_model|pytorch_lora_weights)\.safetensors$/.test(name) ? parts.pop() ?? repository.split("/")[1] : name.replace(/\.safetensors$/, "");
};

export class LoraSearch {
  /** `ask(path, body)` asks the service, `use(one)` puts a downloaded LoRA into the form. */
  constructor({ask, use}) {
    Object.assign(this, {ask, use, visit: 0});
    $("lora-search").onfocus = () => this.search();
    $("lora-search").oninput = () => { this.open = ""; this.show(); };
    // Enter is for the repository that was typed, not for the form around it.
    $("lora-search").onkeydown = (event) => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      const typed = repositoryOf($("lora-search").value);
      if (typed) this.files(typed);
    };
    $("lora-stop").onclick = () => this.follow(this.ask("/api/loras", {cancel: true}), false);
  }

  /** The window was opened. Hugging Face is asked when somebody searches. */
  start() {
    Object.assign(this, {state: {installed: [], install: null}, found: null, open: "", offered: {}, note: ""});
    $("lora-search").value = "";
    this.show();
    // A service from before this part of the page has none of it.
    return this.follow(this.ask("/api/loras"), false);
  }

  leave() { this.visit += 1; }

  async search() {
    if (this.found || this.searching) return;
    this.searching = true;
    this.say(t("lora.searching"));
    try {
      this.found = (await steady(() => this.ask("/api/loras/search"))).loras;
      this.say("");
    } catch (failure) { this.say(serverText(failure.message), true); }
    this.searching = false;
    this.show();
  }

  /** The files of a repository, below its name. */
  async files(repository) {
    this.open = this.open === repository ? "" : repository;
    this.say("");
    if (!this.open || this.offered[repository]) return;
    try {
      this.offered[repository] = await steady(() => this.ask(`/api/loras/files?repository=${encodeURIComponent(repository)}`));
      if (!this.offered[repository].files.length) this.say(t("language_providers.nothing"));
    } catch (failure) {
      if (this.open === repository) { this.open = ""; this.say(serverText(failure.message), true); }
    }
    this.show();
  }

  /** Show a download until it ends. `fresh` is one that was begun here, which is put into the form. */
  async follow(asked, fresh) {
    const visit = this.visit += 1;
    try {
      let state = await asked;
      while (visit === this.visit) {
        this.state = state;
        this.show();
        if (state.install?.status !== "running") break;
        fresh = true;
        await wait();
        state = await steady(() => this.ask("/api/loras"));
      }
      if (visit !== this.visit || !fresh) return;
      const {status, error, done} = state.install;
      if (status === "complete") this.take(done);
      else this.say(status === "failed" ? serverText(error) : "", true);
    } catch (failure) {
      if (visit === this.visit) this.say(failure.status === 404 ? t("settings.upstream") : serverText(failure.message), true);
    }
  }

  take(one) {
    this.use(one);
    this.chosen = one.path;
    this.say(one.trigger ? t("lora.trigger", {word: one.trigger}) : "");
  }

  say(text, failed = false) {
    this.note = text;
    this.show();
    $("lora-found-note").classList[failed && text ? "add" : "remove"]("error");
  }

  show() {
    const query = $("lora-search").value.trim(), words = query.toLowerCase().split(/\s+/), typed = repositoryOf(query);
    const {installed, install} = this.state, running = install?.status === "running";
    const fits = (text) => words.every((word) => text.toLowerCase().includes(word));
    const number = new Intl.NumberFormat(language);
    const rows = installed.filter((one) => fits(`${one.repository} ${one.file}`) || one.repository === typed).map((one) => {
      const row = el("button", {type: "button", onclick: () => this.take(one)},
        el("span", {dir: "ltr", textContent: loraName(one), title: `${one.repository}/${one.file}`}), el("small", {textContent: t("lora.here")}));
      if (one.path === this.chosen) row.ariaCurrent = "true";
      return row;
    });
    const found = (this.found || []).filter(({repository}) => fits(repository));
    if (typed && !this.found?.some(({repository}) => repository === typed)) found.unshift({repository: typed});
    for (const {repository, downloads} of found.slice(0, SHOWN)) {
      const open = this.open === repository, offered = this.offered[repository];
      const [owner, name] = repository.split("/");
      rows.push(el("button", {type: "button", ariaExpanded: String(open), onclick: () => this.files(repository)},
        el("span", {dir: "ltr"}, name, el("i", {textContent: owner})), el("small", {textContent: downloads === undefined ? "" : `↓ ${number.format(downloads)}`})));
      if (!open) continue;
      const list = el("div", {className: "lora-files"});
      if (!offered) list.append(el("p", {className: "hint", textContent: t("lora.searching")}));
      else list.append(
        ...offered.files.map(({file, bytes}) => {
          const here = installed.find((one) => one.repository === repository && one.file === file);
          return el("button", {type: "button", disabled: running, onclick: () => here ? this.take(here) : this.get(repository, file)},
            el("span", {dir: "ltr", textContent: file}), el("small", {textContent: here ? t("prompts.use") : t("pictures.install", {size: size(bytes)})}));
        }),
        el("a", {className: "hint", dir: "ltr", href: `https://huggingface.co/${repository}`, target: "_blank", rel: "noopener noreferrer", textContent: `${repository} ↗`}));
      rows.push(list);
    }
    $("lora-found").replaceChildren(...rows);
    $("lora-found").hidden = !rows.length;
    $("lora-fetch").hidden = !running;
    if (running) {
      const {checking, bytes, bytes_done: done} = install, name = loraName(install);
      $("lora-fetched").value = bytes && !checking ? done / bytes : 0;
      $("lora-fetching").textContent = checking || !bytes ? t("pictures.checking", {name}) : t("pictures.fetching", {name, done: size(done), size: size(bytes)});
    }
    const nothing = this.found && !rows.length ? t("language_providers.nothing") : "";
    $("lora-found-note").textContent = this.note || nothing;
  }

  get(repository, file) {
    this.say("");
    return this.follow(this.ask("/api/loras", {install: {repository, file}}), true);
  }
}
