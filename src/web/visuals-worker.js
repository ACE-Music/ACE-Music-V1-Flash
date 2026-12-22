// Measure a recording away from the page's own thread: a long song takes seconds.
import {analyse} from "/visuals-analysis.js";

self.onmessage = ({data: {channels, rate, options}}) => {
  try {
    const song = analyse(channels, rate, options);
    const buffers = Object.values(song).filter(ArrayBuffer.isView).map((array) => array.buffer);
    self.postMessage({song}, buffers);
  } catch (error) {
    self.postMessage({error: error.message});
  }
};
