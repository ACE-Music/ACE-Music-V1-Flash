// The cuts of a music video: what the page plans for a song, and what versions before the editor of
// many tracks saved with one. A clip is what the picture shows from its `time` until the next clip
// begins: a theme, or a picture or video of the person's own.
import {beatTimes, driftAt} from "/visuals-analysis.js";
import {ENDING, THEMES} from "/visuals-themes.js";

const groupOf = Object.fromEntries(THEMES.map(({id, group}) => [id, group]));

let made = 0;
/** A name for a clip that no other has, in this visit or a saved one. */
const newId = () => `${Date.now().toString(36)}-${(++made).toString(36)}`;

/**
 * The film nobody has edited: a new theme on each section of the song, in the order they were
 * picked. A list only of Flash scenes closes on the V1 sign.
 */
export function planClips(song, picks, {from = 0, to = song.duration} = {}) {
  const {beat, phase} = song, bar = beat * 4, short = to - from <= 60, apart = short ? 2.4 : 5;
  const starts = [from, ...song.sections.filter((time) => time > from + apart && time < to - apart)];
  const wanted = Math.max(starts.length, Math.min(picks.length, Math.floor((to - from) / (short ? 3.6 : 9))));
  while (starts.length < wanted) {
    // More themes than sections: divide the longest one on a bar line.
    let longest = 0, length = 0;
    starts.forEach((start, i) => {
      const span = (starts[i + 1] ?? to) - start;
      if (span > length) { length = span; longest = i; }
    });
    const even = phase + Math.round((starts[longest] + length / 2 - phase) / bar) * bar, middle = even + driftAt(song, even);
    if (starts.some((start) => Math.abs(start - middle) < apart)) break;
    starts.push(middle);
    starts.sort((a, b) => a - b);
  }
  const clips = starts.map((time, i) => ({id: newId(), time, theme: picks[i % picks.length], shot: i}));
  if (to - from > 30 && picks.every((id) => groupOf[id] === "flash")) clips.push({id: newId(), time: to - 6.5, theme: ENDING.id, shot: 0});
  return clips;
}

/**
 * The film made of video clips: each for as many bars as it lasts, a new one on every section,
 * and none twice in a row. `media` are {url, kind, name, seconds}, in the order of the song.
 */
export function planMedia(song, media, {from = 0, to = song.duration} = {}) {
  const bar = song.beat * 4, clips = [], sections = song.sections.filter((time) => time > from + 1 && time < to - 1);
  let index = 0;
  for (let time = from; time < to - 1;) {
    const {seconds = 5, ...what} = media[index % media.length];
    // On a bar line, by the beat as it is heard.
    const even = song.phase + Math.floor((time + seconds - driftAt(song, time) - song.phase + 0.01) / bar) * bar;
    let end = even + driftAt(song, even);
    if (!(end > time + 1)) end = time + seconds;
    const section = sections.find((start) => start > time + 1 && start < end + 1);
    if (section) end = Math.min(section, time + seconds + 1);
    clips.push({id: newId(), time, theme: "media", shot: 0, offset: 0, hard: true, media: what});
    time = end;
    index++;
    // The second time round begins with another clip, so the same two do not always meet.
    if (media.length > 2 && index % media.length === 0) media = [...media.slice(1), media[0]];
  }
  return clips;
}

/** The clips inside the film with where they start and end; `index` is a clip's place in `clips`. */
export function shown(clips, {from, to}) {
  return clips.map((clip, index) => ({clip, index, start: Math.max(from, index ? clip.time : from), end: Math.min(to, clips[index + 1]?.time ?? to)}))
    .filter(({start, end}) => end > start + 1e-6);
}

/** What the film draws: every clip, and a new camera every few bars inside a long theme, sooner in a `short` film. */
export function cutsOf(song, clips, range = {from: 0, to: song.duration}, short = range.to - range.from <= 60) {
  const shotLength = Math.max(short ? 6 : 11, song.beat * (short ? 8 : 16)), cuts = [];
  for (const {clip, start, end} of shown(clips, range)) {
    if (clip.media) {
      // A clip that begins before the film does is already that far into its video.
      cuts.push({...clip, theme: "media", time: start, end, offset: (clip.offset || 0) + Math.max(0, start - clip.time), shot: clip.shot || 0});
      continue;
    }
    let shot = clip.shot || 0;
    for (let time = start; time === start || time < end - (short ? 3 : 7); time += shotLength) {
      cuts.push({time, theme: clip.theme, shot: shot++, end: Math.min(end, time + shotLength), ...time === start && clip.hard && {hard: true}});
    }
  }
  return cuts;
}

/** Four themes that need nothing but the song; the same ones each time. */
export async function suggested(seed) {
  const {dice, shuffled} = await import("/spin-words.js");
  return shuffled(THEMES.filter(({group}) => !["flash", "own", "holiday"].includes(group)).map(({id}) => id), dice(Number(seed) || 1)).slice(0, 4);
}

export const planCuts = (song, picks, range) => cutsOf(song, planClips(song, picks, range), range);

/** Times worth cutting at: the sections, the beats, and `also`. */
export function marks(song) {
  return {beats: beatTimes(song), sections: song.sections.slice(1)};
}

/** A saved edit as it can be used, or null: a file may be from another version or damaged. */
export function readEdit(edit, duration) {
  if (!edit || edit.version !== 1 || !Array.isArray(edit.clips)) return null;
  const known = new Set([...THEMES.map(({id}) => id), ENDING.id]), number = (value, other) => Number.isFinite(value) ? value : other;
  const clips = edit.clips.filter((clip) => clip && Number.isFinite(clip.time) && clip.time >= 0 && clip.time < duration
    && (clip.media ? /^\/api\/sessions\/[\w-]+\//.test(clip.media.url) && ["image", "video"].includes(clip.media.kind) : known.has(clip.theme)))
    .sort((a, b) => a.time - b.time)
    .map(({id, time, theme, shot, hard, media, offset, fit}) => ({id: String(id || newId()), time, theme: media ? "media" : theme, shot: number(shot, 0), ...hard && {hard: true},
      ...media && {media: {url: media.url, kind: media.kind, name: String(media.name || "")}, offset: Math.max(0, number(offset, 0))}, ...fit === "whole" && {fit}}));
  if (!clips.length) return null;
  const from = Math.max(0, number(edit.range?.from, 0)), to = Math.min(duration, number(edit.range?.to, duration));
  return {...edit, clips, range: to - from >= 1 ? {from, to} : {from: 0, to: duration}, picks: (edit.picks || []).filter((id) => known.has(id) && id !== ENDING.id)};
}
