// The score a cover follows when no song of the library has it: read from a MIDI or MusicXML file
// or pasted. Its card shows and plays it, and says which track of the file is sung.
import {t} from "/i18n.js";
import {clock} from "/numbers.js";
import {PAUSE, PLAY} from "/passage.js";
import {send} from "/request.js";
import {Score} from "/score.js";

/** Whether a file has notes rather than sound. */
export const isNotes = (file) => /\.(midi?|kar|musicxml|mxl|xml)$/i.test(file.name);

/** The cover of a file with notes; without `part` the service finds the track that is sung. */
export async function readNotes(file, part) {
  const read = await (await send(`/api/score${part === undefined ? "" : `?part=${part}`}`, file, {headers: {"Content-Type": "application/octet-stream"}})).json();
  const {title, abc, seconds, lyrics} = read;
  return {id: null, title: title || file.name.replace(/\.[^.]+$/, ""), abc, seconds, lyrics, direct: false, notes: {file, parts: read.parts, part: read.part}};
}

/** The notes in one line. A click plays from there; they are edited in the score panel, not here. */
class Strip extends Score {
  /** What is sung stands out from the other melody and from the chords, which have no note in the score. */
  color(note) { return note.startChar >= 0 ? note.track ? "#4f6bd8" : "#dfe5ff" : "#1d2a5c"; }
  bindEditor() {
    this.canvas.addEventListener("pointerdown", (event) => this.seek(this.coordinates(event).time));
    this.canvas.addEventListener("keydown", (event) => {
      const step = {ArrowLeft: -5, ArrowRight: 5}[event.key];
      if (!step) return;
      event.preventDefault();
      this.seek(this.position + step);
    });
  }
}

export class CoverScore {
  /** `choose` is given the number of a track, `hearing` is told that something else should be quiet. */
  constructor(node, row, {choose, hearing, failed}) {
    Object.assign(this, {node, row, hearing, failed, source: ""});
    this.tracks = row.querySelector("select");
    this.listen = node.querySelector(".glyph");
    this.strip = new Strip(node.querySelector("canvas"), (state, position) => this.heard(position), () => {}, failed);
    this.tracks.onchange = () => choose(Number(this.tracks.value));
    this.listen.onclick = () => this.play();
  }
  /** The score of `cover`, or none for a song that can be heard itself. */
  show(cover) {
    const abc = (!cover?.id && cover?.abc) || "", {parts = [], part} = cover?.notes || {};
    this.node.hidden = !abc;
    this.row.hidden = !abc || parts.length < 2;
    this.tracks.replaceChildren(...parts.map(({name}, number) => new Option(name || t("reference.track.number", {number: number + 1}), number, false, number === part)));
    this.tracks.disabled = false;
    if (abc === this.source) return;
    this.source = abc;
    this.strip.reset();
    if (abc) this.strip.update(abc, true);
    this.heard(0);
  }
  play() {
    if (!this.strip.wanted) this.hearing();
    this.strip.toggle().then(() => this.heard(this.strip.position), this.failed);
  }
  stop() { if (this.strip.wanted) this.play(); }
  heard(position) {
    this.listen.innerHTML = this.strip?.wanted ? PAUSE : PLAY;
    this.node.querySelector("output").textContent = clock(position);
  }
}
