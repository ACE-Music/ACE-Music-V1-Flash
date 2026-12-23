// The Visuals tab beside Songs, Speech and Sounds: artwork or a music video for the song that is
// open. A video comes from a video model on this computer, or is drawn by the page itself from the
// song's sound: two ways that are told apart. The model is chosen in place, with its download or the
// key of its service (video-models.js). What is chosen here is handed to the artwork window
// (pictures.js) and to the music video page (visuals.js), which do the work.
import {t} from "/i18n.js";
import {COUNTS, SHAPES, STYLES, sampleOf, size} from "/pictures.js";
import {RATIOS} from "/visuals-gl.js";
import {THEMES} from "/visuals-themes.js";
import {VideoModels} from "/video-models.js";
import {thumbOf, shuffled} from "/visuals.js";

const $ = (id) => document.getElementById(id);
const SHUFFLED = 5;

export class VisualsTab {
  /** `song()` is the song that is open; `drop({id})` opens another, `songs()` are those to choose
   *  from, `upload()` asks for a recording; `video` and `image` start the work, `ask(path, body)`
   *  asks the service, and `library` is the desktop app's model library. */
  constructor({song, songs, drop, upload, video, image, ask, library}) {
    Object.assign(this, {song, songs, ask});
    this.maker = new VideoModels($("create-clip-model"), {ask, size, library, changed: () => this.show()});
    this.way = "model";
    for (const way of $("create-way").children) way.onclick = () => { this.way = way.dataset.way; this.show(); };
    $("create-count").replaceChildren(...COUNTS.map((n) => new Option(`× ${n}`, n, n === 4, n === 4)));
    this.picks = [THEMES[0].id];
    this.ratio = "16:9";
    this.style = "";
    for (const kind of $("create-kind").children) kind.onclick = () => { this.kind = kind.dataset.kind; this.show(); };
    this.kind = "video";
    const button = (act) => Object.assign(document.createElement("button"), {type: "button", onclick: act});
    const named = (key) => { const name = document.createElement("span"); name.dataset.i18n = key; name.textContent = t(key); return name; };
    $("create-ratio").replaceChildren(...Object.keys(RATIOS).map((ratio) => Object.assign(button(() => { this.ratio = ratio; this.show(); }), {textContent: ratio, dir: "ltr"})));
    $("create-themes").replaceChildren(...THEMES.map((theme) => {
      const tile = button(() => {
        const place = this.picks.indexOf(theme.id);
        if (place < 0) this.picks.push(theme.id);
        else if (this.picks.length > 1) this.picks.splice(place, 1);
        this.show();
      }), picture = document.createElement("i");
      tile.dataset.theme = theme.id;
      picture.style.backgroundPosition = thumbOf(theme.id);
      tile.append(picture, named(`visuals.theme.${theme.id}`), document.createElement("b"));
      return tile;
    }));
    $("create-styles").replaceChildren(...STYLES.map((style, i) => {
      const tile = button(() => { this.style = this.style === style ? "" : style; this.show(); }), picture = document.createElement("i");
      tile.dataset.style = style;
      picture.style.backgroundPosition = sampleOf(i, STYLES.length);
      tile.append(picture, named(`pictures.style.${style}`));
      return tile;
    }));
    $("create-shuffle").onclick = () => { this.picks = shuffled(THEMES.map(({id}) => id), SHUFFLED); this.show(); };
    $("create-start").onclick = () => {
      const song = this.song();
      if (!song) return;
      if (this.kind === "video" && this.way === "model") image(song, {video: true, model: this.maker.id, style: this.style, scene: $("create-scene").value.trim(), shape: SHAPES[this.ratio], count: Number($("create-count").value), length: $("create-length").value});
      else if (this.kind === "video") video(song, {picks: [...this.picks], ratio: this.ratio, length: $("create-length").value});
      else image(song, {style: this.style, scene: $("create-scene").value.trim()});
    };
    $("create-source").onchange = () => { if ($("create-source").value) drop({id: $("create-source").value}); };
    $("create-upload").onclick = upload;
    const slot = $("create-song");
    slot.ondragover = (event) => { if (event.dataTransfer.types.includes("application/x-ace-song")) { event.preventDefault(); slot.dataset.over = "true"; } };
    slot.ondragleave = () => { delete slot.dataset.over; };
    slot.ondrop = (event) => {
      delete slot.dataset.over;
      const data = event.dataTransfer.getData("application/x-ace-song");
      if (data) { event.preventDefault(); drop(JSON.parse(data)); }
    };
    this.show();
  }

  /** The newest songs, to choose one without leaving the tab. */
  async offer() {
    const [songs, models] = await Promise.all([this.songs().catch(() => []), this.ask("/api/pictures").catch(() => null)]);
    if (models) this.maker.take(models);
    this.listed = songs.map(({id, title}) => ({id, title}));
    this.show();
  }

  show() {
    const video = this.kind === "video", model = video && this.way === "model", song = this.song(), ready = Boolean(song) && (!video || ["complete", "stopped"].includes(song.status));
    for (const one of $("create-kind").children) one.setAttribute("aria-pressed", String(one.dataset.kind === this.kind));
    $("create-video").hidden = !video;
    // A scene and a style are what a model needs, for a picture and for a clip.
    $("create-image").hidden = video && !model;
    $("create-draw").hidden = model;
    $("create-clips").hidden = !model;
    for (const one of $("create-way").children) one.setAttribute("aria-pressed", String(one.dataset.way === this.way));
    $("create-way-hint").textContent = t(`create.visuals.way.${this.way}.hint`);
    this.maker.show();
    const {ready: able, model: maker} = this.maker, square = !model || maker?.square !== false;
    $("create-counts").hidden = !able;
    if (!square && this.ratio === "1:1") this.ratio = "16:9";
    for (const one of $("create-ratio").children) {
      one.setAttribute("aria-pressed", String(one.textContent === this.ratio));
      one.disabled = !square && one.textContent === "1:1";
    }
    $("create-scene").placeholder = t(model ? "clips.scene.placeholder" : "pictures.scene.placeholder");
    for (const tile of $("create-themes").children) {
      const place = this.picks.indexOf(tile.dataset.theme);
      tile.setAttribute("aria-pressed", String(place >= 0));
      tile.lastChild.textContent = place >= 0 && this.picks.length > 1 ? place + 1 : "";
    }
    for (const tile of $("create-styles").children) tile.setAttribute("aria-pressed", String(tile.dataset.style === this.style));
    const listed = this.listed || [], known = !song || listed.some(({id}) => id === song.id);
    $("create-source").replaceChildren(new Option(t("create.visuals.pick"), ""), ...(known ? listed : [{id: song.id, title: song.song.title}, ...listed]).map(({id, title}) => new Option(title, id)));
    $("create-source").value = song?.id || "";
    $("create-cover").hidden = !song;
    if (song && $("create-cover").getAttribute("src") !== song.song.cover) $("create-cover").src = song.song.cover;
    $("create-hint").textContent = song && !ready ? t("create.visuals.wait") : "";
    $("create-start").textContent = t(!video ? "create.visuals.image" : !model ? "create.visuals.video"  : "create.visuals.clips");
    $("create-start").disabled = !ready || model && !able;
  }
}
