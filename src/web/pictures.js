// The cover window: upload a picture, take the drawn cover back, or have pictures drawn on
// this computer and choose one. The service does the drawing (daemon/pictures.rs).
import {language, serverText, t} from "/i18n.js";

const $ = (id) => document.getElementById(id);
const POLL = 700;
const COLUMNS = 6;          // samples in a row of pictures-styles.jpg

/** A size as the page writes it: gigabytes from one up, whole megabytes below. */
export function size(bytes) {
  const text = (value, digits) => new Intl.NumberFormat(language, {minimumFractionDigits: digits, maximumFractionDigits: digits}).format(value);
  const amount = bytes >= 1e9 ? `${text(bytes / 1e9, 1)} GB` : `${text(bytes / 1e6, 0)} MB`;
  // Kept in one piece, the number first, within right-to-left text.
  return language === "ar" ? `\u2066${amount}\u2069` : amount;
}

/** What the drawing part of the window shows. */
export function stage(overview, song) {
  if (!overview.supported) return "unsupported";
  if (overview.install?.status === "running") return "installing";
  if (!overview.models.some((model) => model.installed) || !overview.engine) return "install";
  return song.status === "idle" ? "ready" : "drawing";
}

export class Pictures {
  /** `api(path, body)` asks the service; `changed(id)` follows a new cover; `upload(id, file)` sends one. */
  constructor({api, changed, upload}) {
    Object.assign(this, {changed, upload});
    this.ask = async (path, body) => (await api(path, body)).json();
    $("pictures-close").onclick = () => $("pictures").close();
    $("pictures").onclose = () => clearTimeout(this.timer);
    // A click beside the window closes it, as in the page's other windows of choices.
    $("pictures").onclick = (event) => { if (event.target === $("pictures")) $("pictures").close(); };
    $("pictures-upload").onclick = () => $("pictures-file").click();
    $("pictures-file").onchange = () => {
      const [file] = $("pictures-file").files;
      $("pictures-file").value = "";
      if (file) this.act(async () => { await this.upload(this.id, file); await this.refresh(); });
    };
    $("pictures-original").onclick = () => this.act(() => this.cover("original"));
    $("pictures-another").onclick = () => this.act(async () => { this.turn += 1; await this.suggest(); });
    $("pictures-draw").onclick = () => this.act(() => this.draw());
    $("pictures-install").onclick = () => this.act(async () => { this.overview = await this.ask("/api/pictures", {install: this.wanted}); });
    $("pictures-model").onchange = () => {
      const id = $("pictures-model").value, model = this.overview.models.find((item) => item.id === id);
      if (model.installed) this.act(async () => { this.overview = await this.ask("/api/pictures", {model: id}); });
      else { this.wanted = id; this.choosing = true; this.show(); }
    };
  }

  async open(song) {
    this.id = song.id;
    this.turn = 0;
    this.choosing = false;
    this.overview = this.song = null;
    $("pictures-current").src = song.song.cover;
    $("pictures-note").textContent = "";
    $("pictures-panel").dataset.stage = "loading";
    $("pictures-list").replaceChildren();
    $("pictures").showModal();
    $("pictures").focus();
    await this.act(async () => {
      await this.refresh();
      this.style = this.song.suggestion.style;
      this.wanted = this.overview.model;
      await this.suggest(this.song);
    });
    // On a phone the styles are one row that scrolls sideways.
    $("pictures-styles").querySelector("[aria-pressed=true]")?.scrollIntoView({block: "nearest", inline: "center"});
  }

  /** Run one action, keep the window's state after it and say what went wrong. */
  async act(work) {
    try {
      $("pictures-note").textContent = "";
      await work();
    } catch (error) {
      $("pictures-note").textContent = serverText(error.message);
      // What was asked for may be running already, begun in another window.
      await this.refresh().catch(() => {});
    }
    this.show();
    this.follow();
  }

  async refresh() {
    const id = this.id;
    const [overview, song] = await Promise.all([this.ask("/api/pictures"), this.ask(`/api/sessions/${id}/pictures`)]);
    if (id === this.id) [this.overview, this.song] = [overview, song];
  }

  /** Ask again while something is running. Closing the window stops asking, not the work. */
  follow() {
    clearTimeout(this.timer);
    if (!$("pictures").open || !this.overview) return;
    if (!["installing", "drawing"].includes(stage(this.overview, this.song))) return;
    this.timer = setTimeout(async () => {
      try { await this.refresh(); } catch { /* the service is restarting: ask again */ }
      this.show();
      this.follow();
    }, POLL);
  }

  async suggest(state) {
    const {suggestion} = state || await this.ask(`/api/sessions/${this.id}/pictures?turn=${this.turn}`);
    this.suggested = language === "zh" ? suggestion.scene.zh : suggestion.scene.en;
    $("pictures-scene").value = this.suggested;
  }

  async draw() {
    if (this.song.status !== "idle") { this.song = await this.ask(`/api/sessions/${this.id}/pictures/cancel`, {}); return; }
    const scene = $("pictures-scene").value.trim();
    // An untouched or empty description lets every picture show another scene.
    const body = {style: this.style, count: 4};
    if (scene && (this.turn || scene !== this.suggested)) body.scene = scene;
    this.song = await this.ask(`/api/sessions/${this.id}/pictures`, body);
  }

  async cover(action) {
    this.song = await this.ask(`/api/sessions/${this.id}/pictures/${action}`, {});
    await this.moved();
  }

  async moved() {
    const song = await this.changed(this.id);
    if (song) $("pictures-current").src = song.cover;
  }

  // ---- what the window shows ----

  show() {
    if (!this.overview || !this.song) return;
    const {overview, song} = this;
    let now = stage(overview, song);
    if (this.choosing && now === "ready") now = "install";
    $("pictures-panel").dataset.stage = now;
    $("pictures-original").hidden = !song.custom;
    $("pictures-unsupported").textContent = overview.reason ? `${t("pictures.unsupported")} ${serverText(overview.reason)}` : "";
    this.showStyles();
    this.showModels(now);
    const running = now === "drawing";
    $("pictures-draw").textContent = t(running ? "pictures.stop" : "pictures.draw");
    $("pictures-draw").classList.toggle("primary", !running);
    $("pictures-scene").disabled = $("pictures-another").disabled = $("pictures-model").disabled = running;
    $("pictures-progress").hidden = !running;
    if (running) {
      $("pictures-bar").value = song.progress;
      $("pictures-status").textContent = song.status === "waiting" ? t("pictures.waiting")
        : t("pictures.drawing", {n: Math.min(song.done + 1, song.total), total: song.total});
    }
    if (song.error && !$("pictures-note").textContent) $("pictures-note").textContent = t("pictures.failed", {error: song.error.replace(/^The picture could not be drawn: /, "")});
    this.showList(running);
  }

  showStyles() {
    const box = $("pictures-styles");
    if (!box.children.length) {
      box.append(...this.overview.styles.map((style, i) => {
        const button = document.createElement("button"), sample = document.createElement("i"), name = document.createElement("span");
        button.type = "button";
        button.dataset.style = style;
        const rows = Math.ceil(this.overview.styles.length / COLUMNS);
        sample.style.backgroundPosition = `${(i % COLUMNS) / (COLUMNS - 1) * 100}% ${Math.floor(i / COLUMNS) / (rows - 1) * 100}%`;
        name.dataset.i18n = `pictures.style.${style}`;
        name.textContent = t(name.dataset.i18n);
        button.append(sample, name);
        button.onclick = () => { this.style = style; this.showStyles(); };
        return button;
      }));
    }
    for (const button of box.children) button.setAttribute("aria-pressed", button.dataset.style === this.style);
  }

  showModels(now) {
    const {models, install, model: current} = this.overview;
    $("pictures-model").replaceChildren(...models.map((model) => new Option(
      model.installed ? model.name : `${model.name} · ${t("pictures.not_installed", {size: size(model.download)})}`, model.id)));
    $("pictures-model").value = current;
    if (now === "install") {
      $("pictures-models").replaceChildren(...models.filter((model) => !model.installed).map((model) => {
        const row = document.createElement("label"), choice = document.createElement("input"), text = document.createElement("span");
        const name = document.createElement("b"), facts = document.createElement("small"), page = document.createElement("a");
        Object.assign(choice, {type: "radio", name: "picture-model", value: model.id, checked: model.id === this.wanted});
        choice.onchange = () => { this.wanted = model.id; this.show(); };
        name.textContent = model.name;
        if (model.recommended) name.append(Object.assign(document.createElement("em"), {textContent: t("pictures.recommended")}));
        Object.assign(page, {href: model.page, target: "_blank", rel: "noreferrer", textContent: model.license});
        facts.append(t(`pictures.about.${model.id}`), " · ", size(model.size), " · ", page);
        if (model.terms) facts.append(Object.assign(document.createElement("span"), {textContent: t(`pictures.terms.${model.terms}`)}));
        text.append(name, facts);
        row.append(choice, text);
        return row;
      }));
      if (!models.some((model) => model.id === this.wanted && !model.installed)) {
        const first = $("pictures-models").querySelector("input");
        if (first) { first.checked = true; this.wanted = first.value; }
      }
      const wanted = models.find((model) => model.id === this.wanted);
      $("pictures-install").textContent = t("pictures.install", {size: size(wanted.download)});
      if (install?.status === "failed" && !$("pictures-note").textContent) $("pictures-note").textContent = serverText(install.error);
    }
    if (now === "installing") {
      this.choosing = false;
      $("pictures-fetched").value = install.bytes ? install.bytes_done / install.bytes : 0;
      const name = models.find((model) => model.id === install.model).name;
      $("pictures-fetching").textContent = install.checking ? t("pictures.checking", {name})
        : t("pictures.fetching", {name, done: size(install.bytes_done), size: size(install.bytes)});
      $("pictures-cancel").onclick = () => this.act(async () => { this.overview = await this.ask("/api/pictures", {cancel: true}); });
    }
  }

  showList(running) {
    const list = $("pictures-list"), {pictures, total = 0, done = 0} = this.song;
    const known = new Map([...list.children].map((tile) => [tile.dataset.name, tile]));
    const tiles = [];
    if (running) for (let i = done; i < total; i++) tiles.push(Object.assign(document.createElement("li"), {className: i === done ? "pending now" : "pending"}));
    for (const picture of pictures) tiles.push(known.get(picture.name) || this.tile(picture));
    for (const tile of tiles) if (tile.dataset.name) {
      const used = tile.dataset.name === this.song.used;
      tile.classList.toggle("used", used);
      tile.querySelector(".use").setAttribute("aria-pressed", String(used));
      tile.querySelector("span").textContent = t(used ? "pictures.used" : "pictures.use");
    }
    list.replaceChildren(...tiles);
  }

  tile(picture) {
    const tile = document.createElement("li"), use = document.createElement("button"), image = document.createElement("img"), remove = document.createElement("button");
    tile.dataset.name = picture.name;
    Object.assign(image, {src: picture.url, alt: picture.scene, loading: "lazy"});
    Object.assign(use, {type: "button", className: "use", title: t("pictures.use")});
    use.setAttribute("aria-label", `${t("pictures.use")}: ${picture.scene}`);
    use.append(image, Object.assign(document.createElement("span"), {textContent: t("pictures.use")}));
    use.onclick = () => this.act(() => this.cover(`${picture.name}/use`));
    Object.assign(remove, {type: "button", className: "remove", textContent: "×", title: t("pictures.delete")});
    remove.setAttribute("aria-label", t("pictures.delete"));
    remove.onclick = () => this.act(async () => { this.song = await this.ask(`/api/sessions/${this.id}/pictures/${picture.name}/delete`, {}); });
    tile.append(use, remove);
    return tile;
  }
}
