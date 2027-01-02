// The page's modules for its tests. A module imports the others by their address on the page; here
// they are written beside each other into a folder of their own, where node finds them.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const WEB = path.resolve(__dirname, '../../web');
const IMPORT = /(\bfrom |\bimport\()"\/([\w-]+\.js)"/g;
const read = (name) => fs.readFileSync(path.join(WEB, name), 'utf8');

/**
 * Gives what loads a module by its name. `stand` has modules in the place of the page's own:
 * {'/i18n.js': 'export const t = (key) => key;'}. All that is loaded with the same result shares
 * its modules, as on one page.
 */
function page(stand = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'acemusic-page-'));
  process.on('exit', () => fs.rmSync(folder, { recursive: true, force: true }));
  fs.writeFileSync(path.join(folder, 'package.json'), '{"type": "module"}');
  const written = new Set();
  const write = (name) => {
    if (written.has(name)) return;
    written.add(name);
    // A library of another project, which the page loads when it is needed, lies elsewhere.
    if (!stand[`/${name}`] && !fs.existsSync(path.join(WEB, name))) return;
    const text = stand[`/${name}`] ?? read(name);
    for (const [, , other] of text.matchAll(IMPORT)) write(other);
    fs.writeFileSync(path.join(folder, name), text.replace(IMPORT, '$1"./$2"'));
  };
  return (name) => { write(name); return import(pathToFileURL(path.join(folder, name)).href); };
}

/** Modules as plain code for a context of `node:vm`: what they import has to be in the context, or among them. */
const plain = (...names) => names.map((name) => read(name).replace(/^import .*$/gm, '').replace(/^export /gm, '')).join('\n');

/** Words that stand for themselves, with what was put into them. */
const WORDS = 'export const language = "en", t = (key, values = {}) => [key, ...Object.values(values)].join(" "), serverText = (text) => text;';

/** All the page says, in its thirteen languages: Chinese first, then English, then the others. */
const said = () => ['i18n.js', ...fs.readdirSync(path.join(WEB, 'words')).map((name) => `words/${name}`)].map(read).join('\n');

module.exports = { WEB, WORDS, page, plain, read, said };
