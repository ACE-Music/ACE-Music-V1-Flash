// The window of the pet: what can be chosen, that all of it can be seen on every kind, and the way
// back to the pet that was born.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const vm = require('node:vm');
const { Node, parse } = require('./markup.cjs');
const { page, plain, read, said } = require('./modules.cjs');
const pets = page()('pets.js');

const CAT = { id: 'cat', shiny: false, look: { size: 's', colour: 'mint', pattern: 'none', wear: 'glasses' }, left: 2 };
const WORN = ['hat', 'clip', 'glasses', 'neck'];

test('every kind takes everything there is to choose, and it is seen', async () => {
  const { CHOICES, PET_IDS, drawPet, petNow, choiceImage } = await pets, born = { id: 'cat', shiny: false, look: {} };
  assert.deepEqual(CHOICES.kind, PET_IDS);
  for (const kind of PET_IDS) {
    const picture = (choices) => { const now = petNow(born, { kind, ...choices }, 4); return drawPet(now.id, { level: 4, shiny: now.shiny, look: now.look }); };
    const seen = new Map();
    for (const what of ['colour', 'pattern', ...WORN]) for (const name of [...CHOICES[what], ...(what === 'colour' ? ['#4d8dff'] : [])]) {
      const svg = picture({ [what]: name }), open = [];
      assert.doesNotMatch(svg, /undefined|NaN|\[object/, `${kind} ${name}`);
      for (const [, end, tag, , closed] of svg.matchAll(/<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+="[^"<>]*")*)\s*(\/?)>/g)) {
        if (end) assert.equal(open.pop(), tag, `${kind} ${name}`); else if (!closed) open.push(tag);
      }
      assert.deepEqual(open, [], `${kind} ${name}`);
      seen.set(`${what} ${name}`, svg);
    }
    // No two choices of a place look the same. What the pet has without one is the first of each.
    for (const what of ['colour', 'pattern', ...WORN]) {
      const all = [...seen].filter(([key]) => key.startsWith(what + ' ')).map(([, svg]) => svg);
      assert.equal(new Set(all).size, all.length, `${kind} ${what}`);
    }
  }
  for (const what of ['pattern', ...WORN]) for (const name of CHOICES[what]) {
    if (name === 'none' && what !== 'pattern') continue;
    const image = decodeURIComponent(choiceImage(what, name, petNow(born, {}, 1)));
    assert.match(image, /^data:image\/svg\+xml[^<]*<svg [^>]+>.*<\/svg>$/s);
    assert.doesNotMatch(image, /undefined|NaN/, name);
  }
});

test('yellow, orange and peach are no brown on a dark coat, and the swatch says the same', async () => {
  const { drawPet, petColours } = await pets, rgb = (colour) => colour.match(/\d+/g).map(Number);
  // The coat of each, by its place in the picture, and which half of the swatch shows it.
  const coats = { fox: ['M46 60l22 15', 0], bat: ['M62 78L58 50', 0], owl: ['M46 58l16 9', 0], hound: ['M50 92q-2-32', 0], penguin: ['M88 48q42 1', 1], cube: ['M40 74h84v78H40z', 0], cactus: ['M60 84q0-28', 0], toucan: ['M84 48q36 0', 0] };
  const coat = (id, colour) => rgb(drawPet(id, { look: { size: 'l', colour } }).split('<path ').find((path) => path.includes(`d="${coats[id][0]}`)).match(/fill="(rgb\([^"]+|#\w+)/)[1]);
  for (const id of Object.keys(coats)) for (const [colour, want] of [['lemon', [249, 200, 37]], ['#ffe34d', [255, 227, 77]], ['#ffb07c', [255, 176, 124]], ['#ff8a1f', [255, 138, 31]], ['#6b3a1a', [107, 58, 26]]]) {
    if (id === 'cube' && colour === '#6b3a1a') continue;      // its coat is not so dark: a lighter brown
    const near = (one, far, what) => one.forEach((part, i) => assert.ok(Math.abs(part - want[i]) < far, `${id} ${colour} ${what}: ${one}`));
    near(coat(id, colour), 45, 'pet');
    near(rgb(petColours({ id, colour })[coats[id][1]]), 75, 'swatch');
  }
  // Other colours keep theirs.
  assert.match(drawPet('whale', { look: { colour: 'mint' } }), /stop-color="rgb\(5[0-9] /);
});

test('the born pet stays what it is beside the choices', async () => {
  const { petNow, petCard, choose, unseen } = await pets, before = JSON.stringify(CAT);
  // Settings of older versions have no choices, and very old pets no looks.
  for (const choices of [undefined, null, {}]) {
    const now = petNow(CAT, choices, 1);
    assert.deepEqual([now.id, now.colour, now.glasses, now.hat, now.size, now.name, now.changed, now.talk, now.top], ['cat', 'mint', 'glasses', 'none', 's', 'Mochi', false, 'often', true]);
  }
  assert.equal(petNow({ id: 'cat', shiny: false, look: null }).id, 'cat');
  let mine = {};
  for (const [what, name] of [['kind', 'owl'], ['hat', 'beret'], ['colour', '#4d8dff'], ['size', 'xl'], ['talk', 'never'], ['top', false]]) mine = choose(CAT, mine, 1, what, name);
  const now = petNow(CAT, { ...mine, name: 'Bean' }, 1);
  assert.deepEqual([now.id, now.hat, now.colour, now.size, now.name, now.changed], ['owl', 'beret', '#4d8dff', 'xl', 'Bean', true]);
  assert.equal(JSON.stringify(CAT), before);
  // A bow or a hat of its own makes way for what was chosen, and only for that.
  const { drawPet } = await pets, look = (choices, wear) => { const pet = petNow({ id: 'owl', shiny: false, look: { wear } }, choices); return drawPet(pet.id, { look: pet.look }); }, bow = '#c8293b', hat = 'M62 57l3-18';
  assert.deepEqual([look({}), look({}, 'scarf'), look({ neck: 'bowtie' }), look({ hat: 'cap' })].map((svg) => [svg.includes(bow), svg.includes(hat)]), [[true, true], [true, true], [false, true], [true, false]]);
  // What another version may have written is left out.
  const strange = petNow(CAT, { kind: 'dragon', hat: 'antlers', colour: 'url(#x)', wings: 'gold' }, 1);
  assert.deepEqual([strange.id, strange.colour, strange.changed], ['cat', 'mint', false]);
  // One after the other chosen back, or all at once: nothing is left but the habits.
  assert.deepEqual(choose(CAT, { kind: 'owl' }, 1, 'kind', 'cat'), {});
  assert.deepEqual(choose(CAT, { glasses: 'none' }, 1, 'glasses', 'glasses'), {});
  assert.deepEqual(unseen({ ...mine, name: 'Bean' }), { talk: 'never', top: false, name: 'Bean' });
  // The card tells of the pet that was born: with a word about it only when it looks different now.
  const words = { t: (key) => key }, born = petCard({ ...CAT, number: 'ABCD-EFGH', born: '2027-01-02T00:00:00Z' }, words);
  assert.doesNotMatch(born, /pet\.card\.as_born/);
  const card = petCard({ ...CAT, number: 'ABCD-EFGH', born: '2027-01-02T00:00:00Z' }, { ...words, choices: { ...mine, name: '<i>Bean' } });
  assert.match(card, /pet\.card\.as_born/);
  assert.match(card, /data-pet="cat"/);
  assert.doesNotMatch(card, /<i>Bean/);
  const same = (text) => text.replace(/<i>.*?<\/i>/, '').replace(/<strong.*?<\/strong>/, '');
  assert.equal(same(card), same(born));
});

test('a shiny pet is never made by hand, and a hat has to be earned', async () => {
  const { CHOICES, PET_IDS, anyLook, choose, hatsAt, petNow } = await pets, shiny = { ...CAT, shiny: true };
  assert.ok(!CHOICES.colour.includes('shiny'));
  assert.equal(petNow(CAT, { colour: 'shiny' }, 1).shiny, false);
  assert.equal(petNow(shiny, {}, 1).shiny, true);
  assert.equal(petNow(shiny, { kind: 'owl' }, 1).shiny, false);
  assert.equal(petNow(shiny, { colour: 'sky' }, 1).shiny, false);
  assert.deepEqual(choose(shiny, { colour: 'sky' }, 1, 'colour', 'shiny'), {});
  assert.deepEqual([hatsAt(1), hatsAt(3)].map((all) => ['ribbon', 'party', 'crown'].filter((name) => all.includes(name))), [[], ['ribbon', 'party']]);
  const kinds = new Set();
  let n = 7;
  const chance = () => (n = n * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 600; i++) {
    const mine = anyLook(shiny, { talk: 'seldom', size: 'l' }, 2, chance), now = petNow(shiny, mine, 2);
    assert.equal(mine.talk, 'seldom');
    for (const [what, name] of Object.entries(mine)) assert.ok(CHOICES[what].includes(name), `${what} ${name}`);
    assert.ok(hatsAt(2).includes(now.hat));
    kinds.add(now.id);
  }
  assert.equal(kinds.size, PET_IDS.length);
});

test('everything to choose has a name in every language', async () => {
  const { CHOICES } = await pets, words = said(), html = read('index.html');
  const names = ['dress', 'name', 'die', 'back', 'tab.look', 'tab.wear', 'tab.desktop', 'kind', ...WORN, 'talk', 'dance', 'top', 'card.as_born', 'colour.any', 'card.size', 'card.colour', 'card.pattern'];
  for (const what of ['colour', 'pattern', 'hat', 'size', 'talk', 'dance']) names.push(...CHOICES[what].filter((name) => what !== 'hat' || name !== 'none').map((name) => `${what}.${name}`));
  for (const what of ['clip', 'glasses', 'neck']) names.push(...CHOICES[what].map((name) => `wear.${name}`));
  for (const name of names) assert.equal(words.split(`"pet.${name}":`).length - 1, 13, name);
  for (const [, id] of read('pet-window.js').matchAll(/\$\("([^"]+)"\)/g)) assert.equal(html.split(`id="${id}"`).length, 2, id);
});

/** The window on the page's own markup. */
async function opened(pet = CAT, choices = {}, level = 1) {
  const document = parse(read('index.html')), kept = [], soon = [];
  Object.defineProperty(Node.prototype, 'style', { configurable: true, get() { return this.styles ||= { setProperty(name, value) { this[name] = value; } }; } });
  Object.assign(Node.prototype, { replaceChildren(...nodes) { for (const node of [...this.childNodes]) node.remove(); this.append(...nodes); }, focus() {}, blur() { this.onchange?.(); }, showModal() { this.open = true; }, close() { this.open = false; },
    attachShadow() { return { set innerHTML(text) { this.tree = parse(text); this.html = text; }, querySelector(selector) { return this.tree?.querySelector(selector) || null; } }; } });
  const all = new Map(document.querySelectorAll('*').map((node) => [node.id, node])), $ = (id) => all.get(id), known = await pets;
  const ctx = vm.createContext({ ...known, URLSearchParams, location: { search: '' }, document: { createElement: (tag) => new Node(tag), activeElement: null }, setTimeout: (run) => soon.push(run), clearTimeout() {}, console });
  vm.runInContext(`{${plain('dom.js', 'pet-window.js')}\nglobalThis.setupPetWindow = setupPetWindow;}`, ctx);
  const state = { pet, choices, level };
  const dress = ctx.setupPetWindow({ $, t: (key, values = {}) => [key, ...Object.values(values)].join(' '), read: () => state, styles: async () => '.a{}', chance: () => .5, change(next) { state.choices = next; kept.push(next); } });
  await dress.open();
  const tile = (words) => $('pet-choices').querySelectorAll('button').find((node) => node.title === words || node.textContent === words);
  return { $, state, kept, tile, dress, tab: (name) => $('pet-tabs').children.find((node) => node.dataset.pet === name).onclick(), picture: () => $('pet-stage').figure.html };
}

test('what is pressed in the window is on the pet at once, and can be taken back', async () => {
  const { $, state, tile, tab, picture } = await opened();
  assert.ok($('pet-window').open);
  assert.match(picture(), /data-pet="cat"/);
  assert.equal($('pet-choices').querySelectorAll('button').filter((node) => node.className.includes('kind')).length, 24);
  assert.deepEqual([tile('Mochi').ariaPressed, tile('Deco').ariaPressed, $('pet-born').disabled, $('pet-undo').disabled], ['true', 'false', true, true]);
  tile('Deco').onclick();
  assert.match(picture(), /data-pet="owl"/);
  assert.deepEqual([tile('Mochi').ariaPressed, tile('Deco').ariaPressed, $('pet-born').disabled, $('pet-undo').disabled], ['false', 'true', false, false]);
  tab('wear');
  const before = picture();
  tile('pet.hat.beret').onclick();
  assert.notEqual(picture(), before);
  assert.equal(tile('pet.hat.crown'), undefined);
  assert.deepEqual({ ...state.choices }, { kind: 'owl', hat: 'beret' });
  $('pet-undo').onclick();
  assert.equal(picture(), before);
  tab('desktop');
  tile('pet.talk.never').onclick(); tile('pet.size.xl').onclick();
  $('pet-die').onclick();
  assert.equal(state.choices.talk, 'never');
  // Back to the pet that was born, in one click; that can be taken back too.
  $('pet-born').onclick();
  assert.deepEqual({ ...state.choices }, { talk: 'never' });
  assert.match(picture(), /data-pet="cat"/);
  assert.equal($('pet-born').disabled, true);
  while (!$('pet-undo').disabled) $('pet-undo').onclick();
  assert.deepEqual({ ...state.choices }, {});
});

test('the name is the person’s own, and none gives the pet its own again', async () => {
  const { $, state } = await opened(), name = $('pet-name');
  assert.deepEqual([name.value, name.placeholder], ['', 'Mochi']);
  name.value = '  豆豆 '; name.onchange();
  assert.deepEqual({ ...state.choices }, { name: '豆豆' });
  assert.match($('pet-says').textContent, /豆豆/);
  name.value = ''; name.onchange();
  assert.deepEqual({ ...state.choices }, {});
});
