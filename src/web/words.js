// The language of the page, and its words, before any module of the page runs. English and Chinese
// are in i18n.js. Each other language is a file in words/, and only the one that is shown is read.
const WORDS = {};
const wordsOf = (code) => `/words/${code}.js`;

// The desktop client opens the page with ?lang= after its own language was chosen. That
// choice becomes the page's saved one; the parameter leaves the address so that a later
// choice made on the page is not undone by a reload.
function requestedLanguage(codes) {
  const address = new URL(location.href), code = address.searchParams.get("lang");
  if (code === null) return null;
  address.searchParams.delete("lang");
  history.replaceState(history.state, "", address);
  if (!codes.includes(code)) return null;
  try { localStorage.setItem("language", code); } catch { /* storage may be unavailable */ }
  return code;
}

const pageLanguage = requestedLanguage(Object.keys(LANGUAGE_NAMES)) ?? preferredLanguage(Object.keys(LANGUAGE_NAMES), "language");
// Written into the page, the file is read before what follows, as if it had been there.
if (!["en", "zh"].includes(pageLanguage)) document.write(`<script src="${wordsOf(pageLanguage)}"><\/script>`);
