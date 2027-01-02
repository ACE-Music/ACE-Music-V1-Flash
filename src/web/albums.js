// Playlists and albums in the library. They lie as covers above the songs, albums first, and open in
// the same place. An album is a playlist with a mark: it has an order that one sees, an artist and a
// cover of its own, which is a print, one of its songs' pictures or any picture somebody chooses.
import {$, el} from "/dom.js";
import {t} from "/i18n.js";
import {entered} from "/ask.js";
import {minutes} from "/numbers.js";
import {draw, nearest, PRINTS} from "/albums-art.js";

const ICON = {
  play: '<svg viewBox="0 0 16 16" aria-hidden="true" class="solid"><path d="M4 2.6v10.8L13 8z"/></svg>',
  radio: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.8" y="3.6" width="12.4" height="8.8" rx="1.6"/><circle cx="5.4" cy="7.6" r="1.3"/><circle cx="10.6" cy="7.6" r="1.3"/><path d="M4.6 12.2l.8-1.7h5.2l.8 1.7"/></svg>',
  picture: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="12" height="10" rx="2"/><path d="m2.5 11 3.4-3.4 2.6 2.6 2-2 3 3"/><circle cx="10.6" cy="6" r=".9"/></svg>',
};
export const OUT = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg>';
const LARGEST = 1400;                // pixels of a cover that is kept
const pictureOf = (id) => `/api/sessions/${id}/cover`;
const button = (html, ...rest) => { const node = el("button", {type: "button"}, ...rest); if (html) node.insertAdjacentHTML("afterbegin", html); return node; };

/** The middle of a picture as a square, no larger than it has to be, and the print that goes with it. */
export async function square(source) {
  const address = typeof source === "string" ? source : URL.createObjectURL(source), image = new Image();
  try {
    image.src = address;
    await image.decode();
    const side = Math.min(image.naturalWidth, image.naturalHeight), size = Math.min(LARGEST, side), canvas = el("canvas", {width: size, height: size}), g = canvas.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, size, size);
    g.imageSmoothingQuality = "high";
    g.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    return {picture: await new Promise((done) => { canvas.toBlob(done, "image/jpeg", .92); }), print: nearest(canvas)};
  } finally { if (address !== source) URL.revokeObjectURL(address); }
}

export class Albums {
  /**
   * What it needs of the page: lists() and opened() (the ID of the list that is shown), open(id),
   * change(action, values), cover(id, picture), play(id), radio(list), total() (seconds of the
   * songs shown, or nothing while there are more), problem(text), and dragged (the kind of a dragged song).
   */
  constructor(page) {
    this.page = page;
    this.row = el("li", {id: "shelf"});
    this.build();
  }
  get list() { return this.page.lists().find((one) => one.id === this.page.opened()); }

  /** How a list looks: the sleeve of an album, or the pictures of its first songs. */
  look(list, px) {
    if (list.album) {
      const paper = el("canvas", {width: 1, height: 1});
      draw(paper, list, px);
      return el("span", {className: "sleeve"}, paper);
    }
    const songs = list.songs.slice(0, 4);
    return el("span", {className: "mosaic"}, ...songs.map((id) => el("img", {src: pictureOf(id), alt: "", loading: "lazy", draggable: false, onerror() { this.style.visibility = "hidden"; }})));
  }

  // ---- Above the songs ----
  /** The row of covers, or nothing where it would only be in the way. */
  shelf({query = "", kind = ""} = {}) {
    const wanted = query.trim().toLowerCase(), lists = this.page.lists().filter((one) => !wanted || `${one.name} ${one.artist ?? ""}`.toLowerCase().includes(wanted));
    if (this.page.opened() || !["", "music"].includes(kind) || !lists.length) return null;
    const key = JSON.stringify(lists.map(({id, name, artist, album, print, cover, songs}) => [id, name, artist, album, print, cover, album ? 0 : songs.slice(0, 4)]));
    if (key !== this.shown) {
      this.shown = key;
      const {scrollLeft} = this.row;
      this.row.replaceChildren(...[...lists.filter((one) => one.album), ...lists.filter((one) => !one.album)].map((list) => this.tile(list)));
      requestAnimationFrame(() => { this.row.scrollLeft = scrollLeft; });
    }
    return this.row;
  }
  tile(list) {
    const node = button("", this.look(list, 168), el("span", {dir: "auto"}, list.name));
    node.className = "shelf-item";
    node.title = list.name;
    if (list.album) node.dataset.album = "";
    node.onclick = () => this.page.open(list.id);
    // A song that is dropped on it belongs to it.
    const song = (event) => event.dataTransfer.types.includes(this.page.dragged);
    node.ondragover = (event) => { if (song(event)) { event.preventDefault(); node.dataset.over = ""; } };
    node.ondragleave = () => { delete node.dataset.over; };
    node.ondrop = (event) => {
      delete node.dataset.over;
      if (!song(event)) return;
      event.preventDefault();
      this.tell(this.page.change("add_song", {id: list.id, song: JSON.parse(event.dataTransfer.getData(this.page.dragged)).id}));
    };
    return node;
  }

  // ---- One of them ----
  /** The head of the list that is open, and what its menu offers. */
  show() {
    const {list} = this, root = document.querySelector(".history");
    if (list) root.dataset.list = list.album ? "album" : "playlist"; else delete root.dataset.list;
    for (const id of ["upload-song", "workspace", "history-title"]) $(id).hidden = Boolean(list);
    $("list-back").hidden = $("list-head").hidden = !list;
    if (list) $("library-menu").before($("select-mode")); else $("bulk-bar").before($("select-mode"));
    if (!list) { this.headed = null; return; }
    $("list-mark").textContent = t(list.album ? "library.unmark_album" : "library.mark_album");
    $("list-delete").textContent = t(list.album ? "library.delete_album" : "library.delete_playlist");
    const seconds = this.page.total(), facts = [t("spin.songs.count", {count: list.songs.length}), seconds && minutes(seconds)].filter(Boolean).join(" · ");
    const key = JSON.stringify([list, facts, t("now.play")]);
    if (key === this.headed) return;
    this.headed = key;
    const look = this.look(list, 440), play = button(ICON.play, t("now.play")), radio = button(ICON.radio, t("library.to_radio"));
    play.onclick = () => this.page.play(list.songs[0]);
    radio.onclick = () => this.page.radio(list);
    play.disabled = radio.disabled = !list.songs.length;
    let front = look;
    if (list.album) {
      front = button("", look, el("span", {className: "list-change", innerHTML: ICON.picture}));
      front.className = "list-front";
      front.title = t("library.cover");
      front.setAttribute("aria-label", front.title);
      front.onclick = () => this.tell(this.choose());
      this.takes(front);
    }
    $("list-head").replaceChildren(front, el("div", {className: "list-about"},
      el("div", {}, el("h3", {className: "list-name", dir: "auto"}, list.name), list.album && list.artist && el("p", {className: "list-artist", dir: "auto"}, list.artist), el("p", {className: "list-facts"}, facts)),
      el("div", {className: "list-do"}, play, radio)));
  }
  /** A picture from the computer that is dropped here is the cover. */
  takes(node) {
    node.ondragover = (event) => { if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); node.dataset.over = ""; } };
    node.ondragleave = () => { delete node.dataset.over; };
    node.ondrop = (event) => {
      delete node.dataset.over;
      const [file] = event.dataTransfer.files;
      if (!file) return;
      event.preventDefault();
      event.stopPropagation();
      if (file.type.startsWith("image/")) this.tell(this.wear(file));
    };
  }

  // ---- The order ----
  /** Songs are dragged to their places, or moved with Alt and the arrow keys. */
  move(list) {
    let held = null, from = null;
    const rows = () => [...list.querySelectorAll("li.song")], keep = () => this.tell(this.page.change("order_playlist", {id: this.page.opened(), songs: rows().map((row) => row.dataset.session)}));
    list.addEventListener("dragstart", (event) => {
      if (!this.list) return;
      held = event.target.closest("li.song");
      from = held?.nextSibling ?? null;
      event.dataTransfer.effectAllowed = "copyMove";
      requestAnimationFrame(() => { if (held) held.dataset.held = ""; });
    });
    list.addEventListener("dragover", (event) => {
      if (!held) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      const row = event.target.closest("li.song");
      if (!row || row === held) return;
      const box = row.getBoundingClientRect(), after = event.clientY > box.top + box.height / 2;
      if (after ? row.nextSibling !== held : row.previousSibling !== held) row[after ? "after" : "before"](held);
    });
    list.addEventListener("drop", (event) => { if (!held) return; event.preventDefault(); from = undefined; if (held) delete held.dataset.held; held = null; keep(); });
    list.addEventListener("dragend", () => {
      if (!held) return;
      delete held.dataset.held;
      if (from !== undefined) list.insertBefore(held, from);      // let go elsewhere: nothing has changed
      held = null;
    });
    list.addEventListener("keydown", (event) => {
      const step = {ArrowUp: -1, ArrowDown: 1}[event.key], row = event.target.closest("li.song");
      if (!this.list || !event.altKey || !step || !row) return;
      event.preventDefault();
      const other = step < 0 ? row.previousElementSibling : row.nextElementSibling, focus = event.target;
      if (!other) return;
      other[step < 0 ? "before" : "after"](row);
      focus.focus();
      keep();
    });
  }

  // ---- The cover ----
  /** Something to put on the album: a picture of one's own, one of a song, or a print. It is over once the window is closed. */
  async choose({id} = this.list ?? {}) {
    const list = this.page.lists().find((one) => one.id === id);
    if (!list) return;
    this.dressed = id;
    $("sleeve-now").replaceChildren(this.look(list, 560));
    const upload = button(ICON.picture, el("span", {}, t("library.cover.upload"))), pick = (node, change, on) => { node.setAttribute("aria-pressed", String(on)); node.onclick = () => this.tell(change()); return node; };
    upload.className = "cover-upload";
    upload.onclick = () => $("sleeve-file").click();
    const songs = list.songs.slice(0, 24).map((id, i) => {
      const node = button("", el("img", {src: pictureOf(id), alt: "", loading: "lazy"}));
      node.setAttribute("aria-label", `${t("library.cover")}: ${i + 1}`);
      return pick(node, () => this.wear(pictureOf(id)), false);
    });
    const prints = PRINTS.map((print) => {
      const paper = el("canvas", {width: 1, height: 1}), node = button("", paper);
      draw(paper, {print}, 128);
      node.setAttribute("aria-label", print);
      return pick(node, () => this.page.change("edit_playlist", {id, print, cover: null}).then(() => this.choose({id})), !list.cover && list.print === print);
    });
    $("sleeve-choices").replaceChildren(upload, ...prints, ...songs);
    if ($("sleeve-dialog").open) return;
    $("sleeve-dialog").showModal();
    await new Promise((done) => { $("sleeve-dialog").addEventListener("close", done, {once: true}); });
  }
  async wear(source) {
    const id = $("sleeve-dialog").open ? this.dressed : this.list.id, {picture, print} = await square(source);
    await this.page.cover(id, picture);
    await this.page.change("edit_playlist", {id, print});
    if ($("sleeve-dialog").open) await this.choose({id});
  }

  async tell(work) { try { await work; } catch (error) { this.page.problem(error.message); } }
  build() {
    const edit = (changes) => this.tell(this.page.change("edit_playlist", {id: this.list.id, ...changes}));
    $("list-back").onclick = () => this.page.open("");
    $("list-mark").onclick = () => edit({album: !this.list.album});
    $("list-artist").onclick = async () => {
      const artist = await entered(t("library.artist"), this.list.artist ?? "");
      if (artist !== null) edit({artist: artist.trim() || null});
    };
    $("list-cover").onclick = () => this.tell(this.choose());
    $("sleeve-file").onchange = () => { const [file] = $("sleeve-file").files; $("sleeve-file").value = ""; if (file) this.tell(this.wear(file)); };
    $("sleeve-close").onclick = () => $("sleeve-dialog").close();
    $("sleeve-dialog").onclick = (event) => { if (event.target === $("sleeve-dialog")) $("sleeve-dialog").close(); };
    this.takes($("sleeve-dialog"));
    this.move($("history-list"));
  }
}
