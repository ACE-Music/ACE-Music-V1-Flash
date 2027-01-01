// What song-options.js exports, for tests that run a part of app.js, which imports it.
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.resolve(__dirname, '../../web/song-options.js'), 'utf8');
const names = [...source.matchAll(/^export (?:const|function) (\w+)/gm)].map(([, name]) => name);
module.exports = new Function(`${source.replace(/^export /gm, '')}\nreturn {${names.join(', ')}};`)();
