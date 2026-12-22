// Measure a recording away from the page's own thread: a long song takes seconds.
import {analyse} from "/visuals-analysis.js";
import {ballHits, likeness, songPath} from "/visuals-data.js";

self.onmessage = ({data: {channels, rate, options}}) => {
  try {
    const song = analyse(channels, rate, options);
    // The latent says more about the music than its loudness; without one the bands have to do.
    const picture = options.latent || {rows: song.bands, frames: song.frames, data: song.raw};
    song.path = songPath(picture, song.duration);
    song.like = likeness(picture, song.duration);
    song.hits = ballHits(song);
    const buffers = Object.values(song).filter(ArrayBuffer.isView).map((array) => array.buffer);
    self.postMessage({song}, buffers);
  } catch (error) {
    self.postMessage({error: error.message});
  }
};
