// Exercise the same catalogs the browser, desktop setup and project page load.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../../..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const locales = ['ar', 'de', 'en', 'es', 'fr', 'hi', 'ja', 'ko', 'pt-BR', 'ru', 'tr', 'vi', 'zh'];
const helper = read('src/desktop/launcher/locale.js');

function context(saved, languages, address = 'http://127.0.0.1:23765/') {
  const entries = new Map([['language', saved]]);
  return vm.createContext({
    URL, location: { href: address }, history: { replaceState(state, title, next) { this.shown = String(next); } },
    navigator: { languages },
    localStorage: { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) },
    document: { documentElement: {}, querySelectorAll: () => [], write(text) { this.written = text; } }
  });
}

function checkCatalog(base, localized, key = '') {
  if (typeof base === 'string') {
    assert.equal(typeof localized, 'string', key);
    assert.ok(localized.length > 0 || base === '', key);
    const fields = text => (text.match(/\{\w+\}/g) || []).sort();
    assert.deepEqual(fields(localized), fields(base), key);
    return;
  }
  assert.deepEqual(Object.keys(localized).sort(), Object.keys(base).sort(), key);
  for (const name of Object.keys(base)) checkCatalog(base[name], localized[name], key + '/' + name);
}

const others = fs.readdirSync(path.join(root, 'src/web/words'));

/** The page with the words of the languages that were read: all of them, unless they are named. */
function web(saved, preferences, files = others, address) {
  const ctx = context(saved, preferences, address);
  const app = read('src/web/i18n.js').replace(/^export /gm, '');
  vm.runInContext([helper, read('src/web/words.js'), ...files.map(name => read('src/web/words/' + name)), app].join('\n'), ctx);
  return ctx;
}

test('the page reads the words of its own language alone, and another when it is chosen', async () => {
  const run = (ctx, code) => vm.runInContext(code, ctx);
  assert.equal(web('de', [], []).document.written, '<script src="/words/de.js"></script>');
  for (const code of ['en', 'zh']) assert.equal(web(code, [], []).document.written, undefined);
  // The desktop client names the language in the address.
  const asked = web('zh', [], [], 'http://127.0.0.1:23765/?lang=pt-BR#profile');
  assert.equal(asked.document.written, '<script src="/words/pt-BR.js"></script>');
  assert.equal(asked.localStorage.getItem('language'), 'pt-BR');
  assert.equal(asked.history.shown, 'http://127.0.0.1:23765/#profile');
  assert.equal(run(web('zh', [], [], 'http://127.0.0.1:23765/?lang=xx'), 'language'), 'zh');

  const ctx = web('en', [], []), scripts = [];
  Object.assign(ctx.document, { createElement: () => ({ remove() {} }), head: { append: (script) => scripts.push(script) } });
  const arrives = (script) => { run(ctx, read('src/web' + script.src)); script.onload(); };
  const french = run(ctx, 'setLanguage("fr")'), korean = run(ctx, 'setLanguage("ko")');
  assert.deepEqual(scripts.map(({ src }) => src), ['/words/fr.js', '/words/ko.js']);
  assert.equal(run(ctx, 'language'), 'en');
  arrives(scripts[1]); arrives(scripts[0]);
  await Promise.all([french, korean]);
  assert.equal(run(ctx, 'language'), 'ko', 'the last one that was chosen is shown');
  await run(ctx, 'setLanguage("fr")');
  assert.equal(scripts.length, 2);
  const lost = run(ctx, 'setLanguage("vi")');
  scripts[2].onerror();
  await assert.rejects(lost);
  assert.equal(run(ctx, 'language'), 'fr');
});

test('the system preferences, saved language and text direction agree', () => {
  const ctx = web('unrecognized', ['sv-SE', 'ar-EG']);
  vm.runInContext('applyStatic()', ctx);
  assert.equal(ctx.document.documentElement.lang, 'ar');
  assert.equal(ctx.document.documentElement.dir, 'rtl');
  vm.runInContext('setLanguage("ko"); setLanguage("constructor")', ctx);
  assert.equal(ctx.document.documentElement.lang, 'ko');
  assert.equal(ctx.document.documentElement.dir, 'ltr');
  assert.equal(ctx.localStorage.getItem('language'), 'ko');
  assert.equal(vm.runInContext('language', web('pt', ['es-MX'])), 'pt-BR');
  assert.equal(vm.runInContext('language', web(null, ['sv-SE'])), 'en');
  for (const code of ['de-DE', 'de-AT', 'de-CH']) {
    assert.equal(vm.runInContext('language', web(null, [code])), 'de');
  }
});

test('each surface includes every label and substitution field in all supported languages', () => {
  const ctx = web(null, ['en']);
  const page = read('docs/site/speed/index.html');
  vm.runInContext(read('src/desktop/launcher/strings.js') + '\n' +
    read('src/desktop/launcher/translations.js') + '\nObject.assign(STRINGS, launcherTranslations)', ctx);
  const pageContext = context(null, []);
  const catalogScript = page.match(/<script id="locale-catalog">([\s\S]*?)<\/script>/)[1];
  vm.runInContext(catalogScript + '\n' +
    page.slice(page.indexOf('const TEXT ='), page.indexOf('const DATA =')) +
    '\nObject.assign(TEXT, siteTranslations)', pageContext);
  const objects = [
    vm.runInContext('Object.assign({}, TEXT, Object.fromEntries(Object.entries(WORDS).map(([code, { text }]) => [code, text])))', ctx),
    vm.runInContext('STRINGS', ctx),
    vm.runInContext('TEXT', pageContext),
    JSON.parse(read('src/desktop/src-tauri/src/menu_text.json'))
  ];
  for (const catalog of objects) {
    assert.deepEqual(Object.keys(catalog).sort(), locales);
    for (const [locale, copy] of Object.entries(catalog)) checkCatalog(catalog.en, copy, locale);
  }
  const server = vm.runInContext('Object.assign({}, SERVER_TEXT, Object.fromEntries(Object.entries(WORDS).map(([code, { service }]) => [code, service])))', ctx);
  for (const locale of locales.filter(code => code !== 'en')) checkCatalog(server.zh, server[locale], locale);
});

test('a sentence of the service is translated also after the name it is about', () => {
  const said = message => vm.runInContext(`serverText(${JSON.stringify(message)})`, web('zh', ['zh']));
  const gone = 'The provider found nothing there (error 404). Check its address and the model ID in Settings';
  assert.ok(said(gone) !== gone);
  assert.equal(said('a/b · Mine: ' + gone), 'a/b · Mine: ' + said(gone));
  assert.equal(said('a/b · Mine: something else'), 'a/b · Mine: something else');
});

// The text of every source file under the given folders, with Rust's line continuations joined
// the way the compiler joins them.
function sources(folders, extensions) {
  const texts = [];
  const walk = folder => {
    for (const entry of fs.readdirSync(path.join(root, folder), { withFileTypes: true })) {
      const name = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(name);
      else if (extensions.includes(path.extname(name))) texts.push(read(name).replace(/\\\n\s*/g, ''));
    }
  };
  folders.forEach(walk);
  return texts.join('\n');
}

// A message with {name} parts is found when each fixed part is in the sources.
function assertProduced(message, text, where) {
  for (const part of message.split(/\{\w+\}/).filter(Boolean)) {
    assert.ok(text.includes(part), `${where}: "${part}" of "${message}" is no longer produced`);
  }
}

test('translated service and native messages are still the ones the programs produce', () => {
  const service = sources(['src/crates/acemusic/src', 'acemusic'], ['.rs', '.py']);
  const ctx = web(null, ['en']);
  // The precision messages are listed once per precision, which the service fills in.
  for (const message of Object.keys(vm.runInContext('SERVER_TEXT.zh', ctx))) {
    // So are those of the engines that are downloaded.
    const template = message.replace(/ at (BF16|8-bit|4-bit) /, ' at {precision} ')
      .replace(/^(The (picture|writing) engine|pi) (?=does not start|could not be downloaded)/, '{engine} ')
      // The name and the reason are put together where the engine is started.
      .replace('start on this computer: it does', 'start on this computer: {reason}it does');
    assertProduced(template, service, 'service');
  }
  for (const message of Object.keys(vm.runInContext('CLIENT_MESSAGES', ctx))) {
    assertProduced(message, sources(['src/web'], ['.js']), 'page');
  }
  const native = sources(['src/desktop/src-tauri/src', 'src/crates/acemusic/src'], ['.rs']);
  const launcher = vm.createContext({});
  vm.runInContext(read('src/desktop/launcher/messages.js') + '\nthis.messages = NATIVE_MESSAGES;', launcher);
  for (const [message] of launcher.messages) assertProduced(message, native, 'desktop');
});

test('messages with variable parts are translated with their values', () => {
  const ctx = web('fr', []);
  const text = message => vm.runInContext(`serverText(${JSON.stringify(message)})`, ctx);
  assert.equal(text('OOM in group 2 (warmup_ar)'), 'Mémoire insuffisante dans le groupe 2 (warmup_ar)');
  assert.equal(text('DiT condition preparation: Models are not ready'),
    'Préparation de la condition du DiT : Les modèles ne sont pas prêts');
  assert.equal(text('Initialize the model at 8-bit before resuming this version'),
    'Initialisez le modèle à 8-bit avant de reprendre cette version');
  assert.equal(text('The audio samples are not continuous'), 'Les échantillons audio ne sont pas continus');
  assert.equal(text('Something new'), 'Something new');
  // A reason inside that has variable parts too.
  const checksum = 'pi · 1.12.0 did not match its checksum';
  const damaged = Object.keys(vm.runInContext('WORDS.fr.service', ctx)).find(line => line.startsWith('{file} did not match its checksum'))
    .replace('{file}', 'pi · 1.12.0');
  assert.ok(damaged.startsWith(checksum));
  assert.equal(text(`pi could not be downloaded: ${damaged}`), text('pi could not be downloaded: X').replace('X', () => text(damaged)));
  assert.notEqual(text(damaged), damaged);
  assert.equal(vm.runInContext('serverText("Missing a, b")', web('en', [])), 'Missing a, b');

  const launcher = vm.createContext({});
  vm.runInContext(read('src/desktop/launcher/strings.js') + read('src/desktop/launcher/translations.js') +
    read('src/desktop/launcher/messages.js') + `
    Object.assign(STRINGS, launcherTranslations);
    this.localize = (message, language) => nativeText(message, (key, values = {}) =>
      STRINGS[language][key].replace(/\\{(\\w+)\\}/g, (_, name) => values[name]));`, launcher);
  assert.equal(launcher.localize('Could not check the local music service: Connection reset', 'zh'),
    '无法检查本地音乐服务：Connection reset');
  assert.equal(launcher.localize('Using uv: /tmp/uv', 'ja'), 'uv を使用: /tmp/uv');
  assert.match(launcher.localize('Automatic setup installs the NVIDIA CUDA environment, but no GPU was found: ' +
    'nvidia-smi did not answer and no AMD card is in /sys/class/drm. With an AMD GPU the language model runs on ' +
    'the captured-graph runtime (--lm-backend nanovllm) and the audio models on the ROCm build of PyTorch: set ' +
    'ACEMUSIC_PYTHON to the interpreter that has PyTorch, then pass --lm-backend nanovllm. Other devices use the ' +
    'C++ backend from a source checkout.', 'ko'), /GPU를 찾지 못했습니다: nvidia-smi가 응답하지 않았고/);
  assert.equal(launcher.localize('uv: exit status 2', 'ru'), 'uv: exit status 2');
});
