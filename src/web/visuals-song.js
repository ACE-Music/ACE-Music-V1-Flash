// A finished song as a film needs it, and the film's way into a file. The music videos and Spin share it.
import {language, t} from "/i18n.js";
import {minutes} from "/numbers.js";
import {answer, sendFile} from "/request.js";
import {inspectABC} from "/score.js";
import {withoutChords} from "/studio.js";
import {exportFilm, encoders} from "/visuals-export.js";
import {frameSize} from "/visuals-gl.js";

const RATE = 48000;

/** The latent as the service sends it, or null. */
export function latentOf(data) {
  if (!data?.latent) return null;
  const {rows, frames, data: encoded} = data.latent;
  return {rows, frames, data: Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))};
}

/**
 * The part of a song worth sharing: `length` seconds from the section that stands out most in
 * loudness from what comes before it, starting just ahead of its first beat.
 */
export function highlight(song, length) {
  const {duration, level, perSecond, sections, beat, phase} = song;
  if (length >= duration) return {from: 0, to: duration};
  const mean = (from, to) => { let sum = 0, count = 0; for (let f = Math.max(0, Math.floor(from * perSecond)); f < Math.min(level.length, to * perSecond); f += 5) { sum += level[f]; count++; } return sum / (count || 1); };
  let best = -1, start = 0;
  for (const time of sections) {
    if (time + length > duration - 1) continue;
    const score = mean(time, time + length) + 0.6 * Math.max(0, mean(time, time + 6) - mean(time - 6, time));
    if (score > best) { best = score; start = time; }
  }
  const from = start ? Math.max(0, phase + Math.round((start - phase) / beat) * beat - 0.12) : 0;
  return {from, to: from + length};
}

/** The written score: its notes in seconds, and which characters of the text are which note. */
function scoreOf(abc) {
  try {
    const text = withoutChords(abc), model = inspectABC(text, true);
    if (!model) return null;
    const marks = model.tracks.flatMap((voice) => voice.notes.map(({at, char, end, pitches}, i) => ({time: at * model.scale, char, end, rest: !pitches?.length, length: ((voice.notes[i + 1]?.at ?? at) - at) * model.scale})))
      .sort((x, y) => x.char - y.char), of = {};
    marks.forEach((mark, i) => { for (let c = mark.char; c < mark.end; c++) of[c] = i; });
    return {text, marks, of, notes: model.notes.filter((note) => Number.isFinite(note.pitch)).map(({time, length, pitch, track}) => ({time, length, pitch, track}))};
  } catch { return null; }
}

function measure(recording, options) {
  const channels = Array.from({length: recording.numberOfChannels}, (_, c) => recording.getChannelData(c).slice());
  const worker = new Worker("/visuals-worker.js", {type: "module"});
  return new Promise((resolve, reject) => {
    worker.onmessage = ({data}) => data.song ? resolve(data.song) : reject(new Error(data.error));
    worker.onerror = (event) => reject(new Error(event.message || t("visuals.unreadable")));
    worker.postMessage({channels, rate: recording.sampleRate, options}, channels.map((channel) => channel.buffer));
  }).finally(() => worker.terminate());
}

/**
 * Read a song: `recording` is its sound, `measured` and `model` are what Film.setSong takes and
 * `made` is what factsLine tells. `widest` is the widest texture the graphics card takes.
 */
export async function readSong(song, widest) {
  const get = (path) => answer(`/api/sessions/${song.id}/${path}`);
  // What the model wrote makes the Flash scene show the real thing; a film needs only the audio.
  const written = get("visuals").then((response) => response.json()).catch(() => ({}));
  const bytes = await (await get("wav")).arrayBuffer();
  const recording = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(bytes)
    .catch(() => { throw new Error(t("visuals.unreadable")); });
  const data = await written, latent = latentOf(data), score = scoreOf(data.abc);
  const measured = await measure(recording, {width: widest, bpm: Number(song.options?.bpm) || 0, notes: score?.notes || [], latent});
  const samples = recording.getChannelData(0), {shift, slope} = measured, seed = song.options?.seed;
  return {
    recording, measured, made: {tokens: data.tokens?.length, seed, seconds: data.seconds},
    model: {
      tokens: data.tokens, latent, pcm: (time) => samples[Math.round(time * RATE)] || 0,
      // The score is shown only when the recording follows it, each note at the time it is heard.
      score: measured.notes && score ? {text: score.text, of: score.of, marks: score.marks.map((mark) => ({...mark, time: mark.time * (1 + slope) + shift}))} : null,
      facts: {caption: song.options?.caption?.trim().replace(/\s+/g, " "), title: song.song?.title || "", seed},
    },
  };
}

/** Stands in for a song where a theme is seen without one: silence with a steady beat. */
export async function silentSong(widest) {
  const recording = new AudioBuffer({length: RATE * 60, numberOfChannels: 1, sampleRate: RATE});
  return {recording, measured: await measure(recording, {width: widest, bpm: 100, notes: [], latent: null}), model: {pcm: () => 0, facts: {}}};
}

/** What made the song, for the line at the foot of the picture; empty when unknown. */
export function factsLine({tokens = 0, seed, seconds} = {}, duration = 0) {
  if (!tokens) return "";
  return [t("visuals.facts.tokens", {count: new Intl.NumberFormat(language).format(tokens)}), seed == null ? "" : `seed ${seed}`,
    // Worth saying only when the song took less time to make than it plays.
    seconds > 0 && seconds < duration ? t("visuals.facts.speed", {length: minutes(Math.floor(duration)), time: minutes(Math.floor(seconds))}) : ""].filter(Boolean).join("  ·  ");
}

/** Draw `range` of the film into the song's MP4, kept by the service. Returns its size in bytes. */
export async function writeVideo({id, film, recording, ratio, short, fps, range, signal, progress, detail = 1}) {
  const [width, height] = frameSize(ratio, short);
  if (!await encoders({width, height, fps})) throw new Error(t("visuals.no_encoder"));
  try {
    film.resize(ratio, short, detail);
    const channels = [0, recording.numberOfChannels - 1].map((c) => recording.getChannelData(c));
    return await sendFile(`/api/sessions/${id}/video`, async (send) => (await exportFilm({film, channels, fps, signal, range, send, progress})).bytes);
  } catch (error) { throw film.gl.isContextLost() ? new Error(t("visuals.lost")) : error; }
}
