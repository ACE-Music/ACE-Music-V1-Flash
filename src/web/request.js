// How the page asks the service, and how it sends it a file.
import {serverText, t} from "/i18n.js";

const PIECE = 8 << 20;          // bytes sent at a time

/** What the service refused with: its own words, the number of its answer and whatever else it said. */
export async function refusal(response) {
  const reply = await response.json().catch(() => ({}));
  return Object.assign(new Error(reply.error || t("error.request", {status: response.status})), {status: response.status, reply});
}

/** One request. An error with a `status` is an answer of the service; without one there was none. */
export async function answer(path, options = {}) {
  const response = await fetch(path, options).catch((error) => { throw options.signal?.aborted ? error : new Error(t("error.service_gone")); });
  if (response.ok) return response;
  const error = await refusal(response);
  error.message = serverText(error.message);
  throw error;
}

/** Ask the service, or tell it `body`. Gives the JSON of its answer. */
export async function ask(path, body, {signal} = {}) {
  return (await answer(path, body === undefined ? {signal} : {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body), signal})).json();
}

/** Send bytes, with their kind and name where the service wants to know them. */
export const send = (path, body, {signal, headers} = {}) => answer(path, {method: "POST", body, signal, ...headers && {headers}});

/** Send the file that `write` makes: it gets `put(at, bytes)` for its pieces and gives the length of the whole. */
export async function sendFile(address, write) {
  const say = (query, body, signal) => send(`${address}${address.includes("?") ? "&" : "?"}${query}`, body, {signal});
  try {
    const length = await write((at, bytes, signal) => say(`at=${at}`, bytes, signal));
    await say(`finish=${length}`);
    return length;
  } catch (error) { say("cancel=1").catch(() => {}); throw error; }
}

/** Send a file that is there already. `tell` hears how much of it was sent, from 0 to 1. */
export const sendPieces = (address, file, {signal, tell = () => {}} = {}) => sendFile(address, async (put) => {
  const length = file.size ?? file.length, part = file.slice ? "slice" : "subarray";
  for (let at = 0; at < length; at += PIECE) { tell(at / length); await put(at, file[part](at, at + PIECE), signal); }
  return length;
});
