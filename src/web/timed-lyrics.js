// The lyrics of the open song in time with its sound: the line that is sung is lit, a click on a
// line or on the tag of a section goes there, and the lines can be saved as an LRC file. A model of
// this computer listens to the song when somebody asks for it. The times are out of sight until they
// are wanted; then they stand at the left of the lines and can be changed.
import {$, el, store, stored} from "/dom.js";
import {serverText, t} from "/i18n.js";
import {minutes} from "/numbers.js";
import {rest, steady} from "/steady.js";
import {currentLine, readiness, readinessKey} from "/studio.js";

const FINISHED = ["complete", "stopped"];
const PAUSE = 4;               // seconds without singing that clear the line, as in the LRC file

const STEP = 0.1;              // seconds a time is moved at once; a smaller difference is not heard

/** The marks of "where the song is now", "later" and "earlier". */
const HERE = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="4.5"/><path d="M8 1.5v4M8 10.5v4M1.5 8h4M10.5 8h4"/></svg>';
const arrow = (path) => `<svg viewBox="0 0 12 8" aria-hidden="true"><path d="${path}"/></svg>`, UP = arrow("m3 5.5 3-3 3 3"), DOWN = arrow("m3 2.5 3 3 3-3");

/** The second a time lies in, which is never later than it: "1:05". */
const whole = (time) => minutes(Math.floor(time));

/** A line of the lyrics as it is sung, without tags. */
const sungPart = (row) => row.replace(/[[【［][^\]】］]*[\]】］]?/g, "").trim();

/** What to say when no line was heard: a voice under the music is often heard once it is alone. */
const unheard = (state) => t(state?.source === "mix" ? "lyrics.unheard.mix" : "lyrics.unheard");

/** The seconds somebody wrote, "1:05.2" or "65.2"; `null` for nothing, NaN for what is no time. */
export function seconds(text) {
  const [, whole = 0, rest] = /^(?:(\d+)[:：])?(\d+(?:[.,。]\d+)?)$/.exec(text.trim()) || [];
  return text.trim() ? whole * 60 + Number(rest?.replace(/[,。]/, ".")) : null;
}

/** Where the tag of a section ends in its row: after its brackets, and what is written unseen. */
const tagEnd = (row, tag) => { const end = row.indexOf(tag) + tag.length; return end + /^[\s\u200b-\u200f]*[\]】］]*/.exec(row.slice(end))[0].length; };

/** The text in pieces: a string, or a line or the tag of a section with its time. Together they are the text. */
export function pieces(text, lines, sections = []) {
  const timed = new Map(lines.map((line) => [line.row, line])), named = new Map(sections.map((section) => [section.row, section])), parts = [""];
  text.split("\n").forEach((row, at) => {
    const line = timed.get(at), section = named.get(at);
    if (at) parts[parts.length - 1] += "\n";
    // The text can be newer than the times.
    const tag = section && row.includes(section.text) ? tagEnd(row, section.text) : 0;
    if (tag) parts.push({text: row.slice(0, tag), section}, "");
    if (line && sungPart(row) === line.text) parts.push({text: row.slice(tag), line}, "");
    else parts[parts.length - 1] += row.slice(tag);
  });
  return parts.filter(Boolean);
}

/** What the service knows of a song's lyrics, once no model listens to it any more. `tell` hears of every state on the way; null when `gone`. */
export async function settled(ask, tell = () => {}, gone = () => false) {
  for (;;) {
    const state = await steady(ask);
    if (gone()) return null;
    tell(state);
    if (state.job?.status !== "running") return state;
    await rest(700);
    if (gone()) return null;
  }
}

export class TimedLyrics {
  /** `api` asks the service, `seek` goes to a time, `hear` plays from one until `pause`, `save` keeps a text as a file, `fail` shows an error. */
  constructor({api, seek, hear, pause, save, fail, setup, position}) {
    Object.assign(this, {api, seek, hear, pause, save, fail, position, part: null, playing: false, song: null, text: "", state: null, sheet: [], rows: [], tags: [], marks: [], times: [], now: -1, section: null, missing: "", fresh: false, round: 0});
    $("lyrics-sync").onclick = $("lyrics-again").onclick = () => this.sync().catch(fail);
    $("lyrics-show").onclick = () => { store("lyric-times", this.shown ? "" : "shown"); this.draw(); };
    $("lyrics-stop").onclick = () => this.ask("stems/cancel", {}).catch(fail);
    $("lyrics-save").onclick = () => this.keep().catch(fail);
    $("lyrics-setup").onclick = setup;
    this.setup = Boolean(setup);
    new ResizeObserver(() => this.place()).observe($("song-lyrics"));
    $("song-lyrics").onclick = (event) => {
      const at = [...this.rows, ...this.tags].find(({element}) => element.contains(event.target));
      // Marking words to copy them is not a wish to hear them, and words that can be edited take the cursor.
      if (at && getSelection().isCollapsed && !$("song-lyrics").isContentEditable) this.seek((at.line || at.section).start);
    };
  }

  /** Whether the times stand beside the lines. */
  get shown() { return stored("lyric-times") === "shown"; }

  /** The lyrics of a song, `null` for none; `finished` when it can be listened to. */
  show(song, text, placeholder = "") {
    const other = song?.id !== this.song?.id || text !== this.text;
    Object.assign(this, {song, text, placeholder});
    if (other) Object.assign(this, {state: null, missing: "", fresh: false, times: [], part: null, at: 0, round: this.round + 1});
    this.draw();
    const {round} = this;
    // An answer that did not come is asked for again with the next showing.
    if (song && text && FINISHED.includes(song.status) && this.loading !== round && !this.state) this.load().catch(() => { if (round === this.round) this.loading = null; });
  }

  async ask(what, body) {
    return (await this.api(`/api/sessions/${this.song.id}/${what}`, body)).json();
  }

  /** The times there are; while a model listens, until it is done. */
  async load() {
    const {round} = this;
    this.loading = round;
    return settled(() => this.ask("timed-lyrics"), (state) => { this.state = state; this.draw(); }, () => round !== this.round);
  }

  async sync() {
    const {round} = this;
    this.missing = "";
    const {tools, engine} = await this.ask("stems"), reason = readiness(tools?.asr, engine);
    if (round !== this.round) return;
    if (reason) { this.missing = t(readinessKey(reason, "asr")); this.draw(); return; }
    await this.ask("timed-lyrics", {});
    if (round !== this.round) return;
    this.fresh = true;
    const state = await this.load();
    if (state?.job?.status === "failed") throw new Error(serverText(state.job.error));
    if (state?.job?.status === "complete" && !state.lines.length) { this.missing = unheard(state); this.draw(); }
  }

  /** Have a line begin at a time, or where it was heard again for `null`. */
  async enter(row, start) {
    const {round} = this;
    try {
      const state = await this.ask("timed-lyrics/edit", {lines: [{row, start}]});
      if (round === this.round) this.state = state;
    } finally {
      if (round === this.round) this.draw();
    }
  }

  async keep() {
    const {song} = this;
    this.save(await (await this.api(`/api/sessions/${song.id}/timed-lyrics.lrc`)).text(), song);
  }

  draw() {
    const box = $("song-lyrics"), {state} = this, lines = state?.lines || [], busy = state?.job?.status === "running";
    const known = Boolean(this.text && state?.sung && state.source && !busy), heard = known && Boolean(state.track && lines.length);
    // Words that are being written are left alone.
    if (document.activeElement !== box) {
      this.sheet = [];
      this.tags = [];
      this.now = -1;
      this.section = null;
      box.replaceChildren(...(this.text ? pieces(this.text, [...lines, ...state?.untimed || []], state?.sections) : [this.placeholder]).filter(Boolean).map((part) => {
        if (typeof part === "string") return document.createTextNode(part);
        const {text, line, section} = part, known = section || "start" in line, element = Object.assign(document.createElement("span"), {className: section ? "sung section-tag" : known ? "sung" : "", textContent: text});
        // Seen beside what the pointer is on.
        if (known) element.dataset.at = section ? `${whole(section.start)} – ${whole(section.end)}` : `${line.estimated ? "≈ " : ""}${minutes(line.start, 2)}`;
        if (section) this.tags.push({element, section}); else this.sheet.push({element, line});
        return element;
      }));
      this.rows = this.sheet.filter(({line}) => "start" in line);
      // Once it was tried to hear them, or a line has a time, each can be given one.
      this.drawTimes(this.shown && known && Boolean(lines.length || state.track || this.missing));
      if (this.at) this.light(this.at, this.playing);
    }
    const progress = state?.job?.progress?.fraction;
    $("lyrics-sync").textContent = busy ? `${t("lyrics.syncing")}${progress > 0 ? ` ${Math.round(progress * 100)}%` : ""}` : t("lyrics.sync");
    $("lyrics-sync").disabled = busy;
    // What was heard is kept with the song: to listen again is offered beside it, and not first.
    $("lyrics-sync").hidden = !busy && (!known || heard);
    $("lyrics-stop").hidden = !busy;
    $("lyrics-save").hidden = busy || !lines.length;
    $("lyrics-show").hidden = !known || !(lines.length || state.track || this.missing);
    $("lyrics-show").setAttribute("aria-pressed", String(this.shown));
    const estimated = lines.filter((line) => line.estimated).length, poor = heard && lines.length * 2 < state.sung;
    const said = this.missing || (heard && (this.shown || this.fresh || poor) ? [t(`lyrics.heard.${state.track === "mix" ? "mix" : "vocals"}`, {model: state.model, timed: lines.length, all: state.sung}),
      estimated && t("lyrics.estimated", {count: estimated})].filter(Boolean).join(" ") : "");
    $("timed-lyrics-note").hidden = !said;
    $("timed-lyrics-said").textContent = said;
    $("lyrics-again").hidden = !said || !heard || Boolean(this.missing);
    $("lyrics-setup").hidden = !this.setup || !this.missing || this.missing === unheard(this.state);
  }

  /** The time at the left of every line. What is being written in one of them stays. */
  drawTimes(shown) {
    const box = $("lyrics-times"), sheet = shown ? this.sheet : [];
    box.hidden = !shown;
    $("lyrics-sheet").className = shown ? "timed" : "";
    if (sheet.length !== this.times.length || sheet.some(({line}, at) => line.row !== this.times[at].row)) {
      this.times = sheet.map(({line}) => this.time(line.row));
      box.replaceChildren(...this.times.map((time) => time.box));
    }
    // A section begins with its first line; its own time only leads there.
    for (const old of this.marks.splice(0)) old.remove();
    const rows = new Set(sheet.map(({line}) => line.row));
    if (shown) for (const tag of this.tags) if (!rows.has(tag.section.row)) { this.marks.push(tag.box = el("button", {type: "button", className: "quiet tag-time", textContent: whole(tag.section.start), title: tag.element.dataset.at, onclick: () => this.seek(tag.section.start)})); box.append(tag.box); }
    this.times.forEach((time, at) => {
      const {element, line} = sheet[at], written = "start" in line ? minutes(line.start, 2) : "";
      if (document.activeElement !== time.input || time.input.value === time.written) time.input.value = written;
      time.box.className = `line-time${line.entered ? " entered" : line.estimated ? " estimated" : ""}${written ? "" : " empty"}`;
      // The language may have been changed.
      time.input.title = time.input.ariaLabel = t("lyrics.time");
      for (const [one, key] of [[time.now, "now"], [time.later, "later"], [time.earlier, "earlier"]]) one.title = one.ariaLabel = t(`lyrics.time.${key}`);
      Object.assign(time, {element, written});
    });
    this.place();
  }

  time(row) {
    const button = (className, innerHTML) => el("button", {type: "button", className, innerHTML});
    const input = el("input", {type: "text", inputMode: "decimal", placeholder: "–:––", autocomplete: "off"});
    const now = button("quiet now", HERE), later = button("quiet", UP), earlier = button("quiet", DOWN);
    const time = {row, input, now, later, earlier, written: "", box: el("div", {}, input, el("span", {}, later, earlier, now))};
    now.onclick = () => this.enter(row, Number(this.position().toFixed(2))).catch(this.fail);
    for (const [one, by] of [[later, STEP], [earlier, -STEP]]) {
      let held;
      const again = () => { this.nudge(time, by); held = setTimeout(again, 80); };
      one.tabIndex = -1;           // the arrow keys do the same in the field
      one.onpointerdown = (event) => {
        if (event.button) return;
        event.preventDefault();
        input.focus({preventScroll: true});
        this.nudge(time, by);
        held = setTimeout(again, 400);
      };
      one.onpointerup = one.onpointerleave = one.onpointercancel = () => clearTimeout(held);
      one.onclick = (event) => { if (!event.detail) this.nudge(time, by); };
    }
    // A click on a time lets it be heard where it is.
    input.onclick = () => { if (input.value && input.value === time.written) this.settle(time, true); };
    input.onblur = () => this.settle(time);
    input.onkeydown = (event) => {
      if (event.isComposing) return;
      const by = {ArrowUp: STEP, ArrowDown: -STEP}[event.key];
      if (by) this.nudge(time, by);
      else if (event.key === "Enter") this.settle(time, true);
      else if (event.key === "Escape") { clearTimeout(time.wait); input.value = time.written; input.blur(); }
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    return time;
  }

  /** Move a time a little, no further than the lines around it. It is heard and kept once it stays. */
  nudge(time, by) {
    const start = seconds(time.input.value), sure = this.rows.filter(({line}) => !line.estimated).map(({line}) => line);
    if (start === null || Number.isNaN(start)) return;
    const before = sure.findLast((line) => line.row < time.row)?.start ?? -0.01, after = sure.find((line) => line.row > time.row)?.start ?? Infinity;
    time.input.value = minutes(Math.max(before + 0.01, Math.min(after - 0.01, start + by)), 2);
    clearTimeout(time.wait);
    time.wait = setTimeout(() => this.settle(time, true), 200);
  }

  /** Keep what a field says, and let its line be heard from there. */
  settle(time, heard = false) {
    clearTimeout(time.wait);
    if (!this.times.includes(time)) return;
    const {input, row} = time, start = seconds(input.value);
    if (Number.isNaN(start)) { input.value = time.written; return; }
    if (heard && start !== null) this.hearLine(row, start);
    if (input.value === time.written) return;
    input.value = time.written = start === null ? "" : minutes(start, 2);
    this.enter(row, start === null ? null : Number(start.toFixed(2))).catch(this.fail);
  }

  /** Play a line from a time. The song stops after it, unless it was playing before. */
  hearLine(row, from) {
    const end = this.rows.find(({line}) => line.row === row)?.line.end ?? from, next = this.rows.find(({line}) => line.row > row)?.line.start ?? Infinity;
    const to = Math.max(from + 1.5, Math.min(end, next, from + 4));
    this.part = this.playing && !this.part ? null : {from, to, begun: false};
    Promise.resolve(this.hear(from)).catch(this.fail);
  }

  /** Stop after the line that is heard; whoever pauses or goes elsewhere is left alone. */
  watchPart(position, playing) {
    const {part} = this;
    if (!part) return;
    const within = position >= part.from - 0.5 && position <= part.to + 0.5;
    if (playing && within) part.begun = true;
    if (!part.begun) return;
    if (!playing || !within) this.part = null;
    else if (position >= part.to) { this.part = null; this.pause(); }
  }

  /** Bring every time to the height of its line; a line may take several rows of the page. */
  place() {
    const top = $("song-lyrics").getBoundingClientRect().top;
    for (const {box, element} of [...this.times, ...this.tags].filter((one) => one.box)) {
      const first = element.getClientRects()[0];
      if (first) box.style.top = `${(first.top + first.bottom) / 2 - top}px`;
    }
  }

  /** The line that is sung at a time and how long it stays; none in a pause. */
  line(at) {
    const lines = this.state?.lines || [], now = currentLine(lines, at), line = lines[now], next = lines[now + 1];
    return line && (at < line.end || next?.start - line.end < PAUSE) ? {text: line.text, start: line.start, end: next?.start - line.end < PAUSE ? next.start : line.end} : null;
  }
  words(at) { return this.line(at)?.text ?? ""; }

  /** Have the lyrics of a song in time before they are wanted; they are kept with it. Gives what is missing for that, if anything is. */
  async ahead(id) {
    const ask = async (what, body) => (await this.api(`/api/sessions/${id}/${what}`, body)).json(), known = await ask("timed-lyrics");
    if (!known.sung || !known.source) return "";
    if (!known.track && known.job?.status !== "running") {
      const {tools, engine} = await ask("stems"), reason = readiness(tools?.asr, engine);
      if (reason) return t(readinessKey(reason, "asr"));
      await ask("timed-lyrics", {});
    }
    if (!known.track) await settled(() => ask("timed-lyrics"));
    if (id === this.song?.id) await this.load();
    return "";
  }

  /** The song is at a time. */
  follow(position, playing) {
    Object.assign(this, {at: position, playing});
    this.light(position, playing);
    this.watchPart(position, playing);
  }

  /** Light the line that is sung at a time. */
  light(position, playing) {
    const begun = position > 0 || playing, tag = begun ? this.tags.findLast(({section}) => section.start <= position && position < section.end) : undefined;
    if (tag?.element !== this.section) {
      this.section?.removeAttribute("aria-current");
      this.section = tag?.element;
      this.section?.setAttribute("aria-current", "true");
    }
    const now = begun ? currentLine(this.rows.map(({line}) => line), position) : -1;
    if (now === this.now) return;
    const before = this.rows[this.now]?.element, after = this.rows[now]?.element;
    this.now = now;
    before?.removeAttribute("aria-current");
    after?.setAttribute("aria-current", "true");
    // The page goes along with somebody who reads, and stays where it is for anybody else.
    if (playing && after && before && inSight(before)) after.scrollIntoView({block: "nearest"});
  }
}

function inSight(element) {
  const {top, bottom} = element.getBoundingClientRect();
  return bottom > 0 && top < innerHeight;
}
