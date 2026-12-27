/* Offline checks for Conversation Coach: node test-logic.js  (must print ALL GREEN). Fake data only. */
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ': got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b));
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const html = read('index.html'), code = html.match(/<script>([\s\S]*)<\/script>/)[1];

/* ---------- a phone with its own storage; `net` is the shared fake GitHub ---------- */
function phone(net) {
  const store = {}, els = {}; let full = false;
  const ctx = {
    console, JSON, Math, Date, TextEncoder, TextDecoder, Uint8Array, URL, clearTimeout,
    setTimeout: (f, ms) => (ms > 0 ? 0 : setTimeout(f, 0)),
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'), atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    navigator: { onLine: true }, fetch: net && net.fetch,
    document: { querySelector: (q) => els[q] || null, addEventListener() {}, documentElement: { setAttribute() {}, removeAttribute() {} }, activeElement: { tagName: 'TEXTAREA' } },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { if (full) throw new Error('full'); store[k] = String(v); }, removeItem: (k) => { delete store[k]; } }
  };
  ctx.window = ctx; ctx.__TEST__ = true; vm.createContext(ctx); vm.runInContext(code, ctx);
  const C = ctx.CC; C.load(); C.setNow('2026-12-24T12:00:00');
  return { C, store, setFull: (x) => { full = x; }, connect: (repo) => { store.cc_gh = JSON.stringify({ owner: 'someone', repo: repo || 'conversation-coach-data', token: 'FAKE-TOKEN' }); } };
}
function github(opts) {
  const o = Object.assign({ private: true, files: {}, conflicts: 0, status: 0 }, opts), calls = []; let n = 0;
  const res = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
  const fetch = async (url, q) => {
    q = q || {}; const u = new URL(url), method = q.method || 'GET'; calls.push(method + ' ' + u.pathname);
    ok(u.origin === 'https://api.github.com' && !url.includes('FAKE-TOKEN'), 'only GitHub is called and the token is never in the address');
    if (o.status) return res(o.status, {});
    const f = (u.pathname.match(/\/contents\/(.+)$/) || [])[1];
    if (!f) return res(200, { private: o.private });
    if (method === 'GET') return o.files[f] ? res(200, { sha: o.files[f].sha, encoding: 'base64', content: Buffer.from(o.files[f].text).toString('base64') }) : res(404, {});
    const b = JSON.parse(q.body), cur = o.files[f];
    if (o.conflicts > 0) { o.conflicts--; return res(409, {}); }
    if (cur ? b.sha !== cur.sha : b.sha) return res(cur ? 409 : 422, {});
    o.files[f] = { sha: 's' + (++n), text: Buffer.from(b.content, 'base64').toString('utf8') }; return res(200, {});
  };
  return Object.assign(o, { fetch, calls, json: (f) => JSON.parse(o.files[f].text) });
}

const T = '2026-12-24', A = phone(), P = (s) => A.C.parseResult(s, T);
const GOOD = 'CC1 | 2026-12-23 | A friend with news | 1 | 6 | 4 | 2 | Asked what made it tiring | They said it was quiet, I asked the price | What did you do with the quiet? | And how was that for you?';
const pick = (r) => [r.ok, r.date, r.scene, r.level, r.offered, r.picked, r.back, r.worked, r.moment, r.better, r.use];
const WANT = [true, '2026-12-23', 'A friend with news', 1, 6, 4, 2, 'Asked what made it tiring', 'They said it was quiet, I asked the price', 'What did you do with the quiet?', 'And how was that for you?'];

/* ---------- parser: the same result, however the chat mangles it ---------- */
const same = {
  clean: GOOD,
  'text around it': 'Nice work today!\n\n' + GOOD + '\n\nSee you next time. Bring the | sign, haha',
  'text right after': 'Here it is:\n' + GOOD + '\nWell done.',
  'code fence': '```\n' + GOOD + '\n```\nDone.',
  'fence with language and same-line end': '```text\n' + GOOD + '```',
  'every field on its own line': GOOD.split(' | ').join(' |\n'),
  'pipes at line starts': GOOD.split(' | ').join('\n| '),
  'break in a sentence': GOOD.replace('it was quiet,', 'it was\nquiet,').replace('how was', 'how\nwas') + '\n\nGood luck.',
  'blank lines inside': GOOD.replace('| 6 |', '|\n\n6 |').replace('| What did', '|\n\nWhat did'),
  'last field after a blank line': GOOD.replace(' | And how', ' |\n\nAnd how') + '\n\nBye.',
  'windows line ends': GOOD.replace(/ \| /g, ' |\r\n'),
  'table pipes': '| ' + GOOD + ' |\n\nBye',
  'table pipes, text right after': '| ' + GOOD + ' |\nBye',
  'inside a fence, more pipes after it': '```\n' + GOOD + '\n```\nUse | less',
  bold: '**' + GOOD.replace('CC1', 'CC1**'),
  'lower case and space': GOOD.replace('CC1', 'cc 1'),
  'no spaces round pipes': GOOD.replace(/ \| /g, '|'),
  'odd spaces': GOOD.replace(/ \| /g, '\u00a0|\u202f').replace('CC1', '\u200bCC1'),
  'full-width pipes': GOOD.replace(/\|/g, '｜'),
  'escaped pipes': GOOD.replace(/\|/g, '\\|'),
  'labelled counts': GOOD.replace('| 1 | 6 | 4 | 2 |', '| Level 1 | offered 6 | picked 4 of 6 | asked back 2 |'),
  'counts as words': GOOD.replace('| 6 | 4 | 2 |', '| six | four | twice |'),
  'other date style': GOOD.replace('2026-12-23', '23 Dec 2026'),
  'slash date': GOOD.replace('2026-12-23', '23/12/2026')
};
Object.keys(same).forEach((k) => { const r = P(same[k]); eq(pick(r), WANT, k); eq(r.check, '', k + ' needs no check'); });

/* pipes inside sentences */
let r = P(GOOD.replace('made it tiring', 'made it tiring|hard'));
eq([r.worked, r.use, r.check], ['Asked what made it tiring|hard', WANT[10], ''], 'unspaced pipe in a sentence');
r = P(GOOD.replace('What did you do with the quiet?', '“Quiet | how so?”'));
eq([r.better, r.use, r.check], ['“Quiet | how so?”', WANT[10], ''], 'spaced pipe inside quotes');
r = P(GOOD.replace('made it tiring', 'made it \\| tiring'));
eq([r.worked, r.use, r.check], ['Asked what made it | tiring', WANT[10], ''], 'escaped pipe in a sentence');
r = P(GOOD.replace('made it tiring', 'made it | tiring'));
eq([r.ok, r.picked, r.check], [true, 4, 'split'], 'a pipe nobody could place keeps the counts and says check'); ok(r.raw.includes('made it | tiring'), 'and keeps the full text');
r = P(GOOD.replace('A friend with news', 'Friend | news')); eq([r.scene, r.level, r.offered, r.use], ['Friend | news', 1, 6, WANT[10]], 'pipe in the scene');
r = P(GOOD.replace('made it tiring', 'made it a|b').split(' | ').join(' |\n')); eq([r.worked, r.use], ['Asked what made it a|b', WANT[10]], 'pipe in a sentence and line breaks together');

r = P(GOOD.replace('quiet, I asked', 'quiet | I asked')); eq([r.moment, r.use, r.check], [WANT[8], WANT[10], ''], 'the moment written as two parts is joined');

/* asked back out of a total, zeros, dates that can't be right */
r = P(GOOD.replace('| 4 | 2 |', '| 4 | 2 of 3 |')); eq([r.back, r.backOf], [2, 3], 'asked back 2 of 3');
r = P(GOOD.replace('| 6 | 4 | 2 |', '| 6 | 0 | 0 |')); eq([r.ok, r.picked, r.back], [true, 0, 0], 'zeros are real counts');
eq(P(GOOD.replace('2026-12-23', '2025-12-23')).date, T, 'a wrong year becomes today'); eq(P(GOOD.replace('2026-12-23', '2027-01-05')).date, T, 'a future date becomes today');
eq(P(GOOD.replace('2026-12-23', 'today')).date, T, 'no date becomes today'); eq(P(GOOD.replace('2026-12-23', '2026-02-31')).date, T, 'an impossible date becomes today');

/* broken blocks are refused, not guessed */
const broken = { 'cut after two counts': 'CC1 | 2026-12-23 | Friend | 1 | 6 | 4', 'counts missing': GOOD.replace('| 6 | 4 | 2 |', '|'), 'one count missing': GOOD.replace('| 6 | 4 | 2 |', '| 6 | 4 |'),
  'level missing': GOOD.replace('| 1 | 6', '| 6'), 'picked more than offered': GOOD.replace('| 6 | 4 |', '| 4 | 6 |'), 'words, not counts': GOOD.replace('| 6 |', '| lots |'), 'only the start': 'CC1 |', 'level 7': GOOD.replace('| 1 | 6', '| 7 | 6'), 'decimal': GOOD.replace('| 6 |', '| 6.5 |') };
Object.keys(broken).forEach((k) => eq([P(broken[k]).ok, P(broken[k]).why], [false, 'broken'], k));
r = P(GOOD.split(' | ').slice(0, 8).join(' | ')); eq([r.ok, r.picked, r.worked, r.use, r.check], [true, 4, WANT[7], '', 'short'], 'missing sentences: counts kept, flagged');
eq(P('').why, 'none', 'empty'); eq(P(null).why, 'none', 'null'); eq(P('hello there').why, 'none', 'no block'); eq(P('ACC1 | x').why, 'none', 'CC1 must stand alone');
eq(P(GOOD + '\n\n' + GOOD.replace('| 4 |', '| 5 |')).picked, 5, 'two blocks: the newest'); eq(P(GOOD + '\n\nCC1 | 2026-12-24 | x | 1 | ?').ok, false, 'a broken newest block does not fall back to an old one');

/* ---------- the prompt asks for exactly this block, and is not mistaken for a result ---------- */
const plan0 = A.C.plan(), prompt = A.C.buildPrompt(plan0, plan0.scenes[0]);
ok(prompt.includes('CC1 | 2026-12-24 | A friend with news | 1 | offered | picked | asked back | worked | moment | better line | line to use'), 'the prompt carries the block');
ok(!/\{\{|undefined|null/.test(prompt), 'no leftovers in the prompt'); eq(P(prompt).why, 'prompt', 'the prompt itself is not a result'); eq(pick(P(prompt + '\n\n' + GOOD)), WANT, 'the whole chat copied: the result is found');
const priv = A.C.cleanPlan({ v: 1, level: 2, date: '2026-12-27', prompt: 'Just talk. {{NOTES}}', notes: ['Note one'], scenes: [{ t: 'Bus | stop', brief: 'At a bus stop.' }] });
const p2 = A.C.buildPrompt(priv, priv.scenes[0]); ok(p2.startsWith('Just talk.') && p2.includes('- Note one') && p2.includes('THE SCENE: Bus stop. At a bus stop.') && p2.includes('CC1 | 2026-12-24 | Bus stop | 2 |'), 'a plan can replace the prompt; scene and block are still added');
eq(A.C.cleanPlan({ v: 1, level: 1, notes: ['$& and $1'] }) && A.C.buildPrompt(A.C.cleanPlan({ v: 1, level: 1, notes: ['$& and $1'] }), plan0.scenes[0]).includes('- $& and $1'), true, 'special signs in a note stay as they are');

/* ---------- the daily three lines ---------- */
const WG = 'CW1 | 2026-12-23 | laugh | My bus was late again | It is on island time. Did you make it? | smile | I bought a plant | Give it a week. What is its name? | flat | My phone died | Sorry for its loss | Say it as a fact';
const Q = (s) => A.C.parseWit(s, T), vs = (x) => x.lines.map((l) => l.v), wpick = (x) => [x.ok, x.date, x.lines, x.fix];
const WW = [true, '2026-12-23', [{ v: 'laugh', they: 'My bus was late again', me: 'It is on island time. Did you make it?' }, { v: 'smile', they: 'I bought a plant', me: 'Give it a week. What is its name?' }, { v: 'flat', they: 'My phone died', me: 'Sorry for its loss' }], 'Say it as a fact'];
const wsame = { clean: WG, 'text around it': 'Good session.\n\n' + WG + '\n\nSee you.', 'code fence': '```\n' + WG + '\n```\nDone', 'fields on their own lines': WG.split(' | ').join(' |\n'), 'pipes at line starts': WG.split(' | ').join('\n| '), 'table pipes': '| ' + WG + ' |\n\nBye', 'full-width pipes': WG.replace(/\|/g, '｜'), 'escaped pipes': WG.replace(/\|/g, '\\|'), 'bold verdicts': WG.replace('| laugh |', '| **Laugh** |'), 'labelled verdicts': WG.replace('| smile |', '| verdict 2: smile |'), 'lower case tag': WG.replace('CW1', 'cw 1') };
Object.keys(wsame).forEach((k) => { const x = Q(wsame[k]); eq(wpick(x), WW, 'three lines: ' + k); eq(x.check, '', k + ' needs no check'); });
let wx = Q(WG.replace('island time.', 'island | time.')); eq([wx.ok, vs(wx), wx.lines[0].me, wx.check], [true, ['laugh', 'smile', 'flat'], 'It is on island | time. Did you make it?', 'split'], 'a stray pipe never shifts a verdict, and it says check');
wx = Q(WG.replace('Sorry for its loss', 'Sorry | for its loss')); eq([wx.lines[2].me, wx.fix, wx.check], ['Sorry | for its loss', 'Say it as a fact', 'split'], 'a stray pipe in the last line');
wx = Q(WG.replace(' | Say it as a fact', '')); eq([wx.ok, wx.fix, wx.lines[2].me], [true, '', 'Sorry for its loss'], 'no fix given: the lines still count');
const wbad = { 'two lines only': WG.split(' | ').slice(0, 8).join(' | '), 'an unknown verdict': WG.replace('| smile |', '| great |'), 'a verdict missing': WG.replace('| smile |', '|'), 'an empty answer': WG.replace('Sorry for its loss', ' ') };
Object.keys(wbad).forEach((k) => eq([Q(wbad[k]).ok, Q(wbad[k]).why], [false, 'broken'], 'three lines refused: ' + k));
const wp = A.C.buildWit(plan0); eq([Q(wp).why, A.C.blockKind(wp), A.C.blockKind(prompt), A.C.blockKind('hi')], ['prompt', 'wit', 'results', null], 'each prompt is recognised, not read as a result');
ok(!/\{\{|undefined|null|\$\{/.test(wp) && !/ALREADY USED/.test(wp), 'no leftovers in the three-lines prompt'); eq(wpick(Q(wp + '\n\n' + WG)), WW, 'the whole chat copied: the three lines are found');
eq([A.C.blockKind(GOOD + '\n' + WG), A.C.blockKind(WG + '\n' + GOOD)], ['wit', 'results'], 'both in one text: the later one');
{ const b = phone(); let y = b.C.takeResult(WG.replace('2026-12-23', T), false); eq([y.state, y.kind, b.C.wits().length, b.C.results().length], ['saved', 'wit', 1, 0], 'saved as three lines, never as a practice');
  ok(b.C.views.practise().includes('Done today') && b.C.views.practise().includes('This week: 0 of 2'), 'ticks today and leaves the practice count alone'); { const t = b.C.todoObj().todo, w = t.items[1]; eq([t.items.length, w.id, w.done, t.items[0].done, t.week.n], [2, 'wit', true, false, 0], 'Today hears the lines are done; the practice and its count stay as they were'); ok(!/plant|bus|laugh|streak/.test(JSON.stringify(t)), 'no lines or verdicts in todo.json'); }
  eq(b.C.takeResult(WG.replace('2026-12-23', T), false).state, 'same', 'pasted twice is one'); ok(b.C.buildWit(b.C.plan()).includes('- I bought a plant'), 'used lines are not asked again');
  y = b.C.takeResult(wbad['two lines only'], false); eq([y.state, y.kind, b.C.wits().length], ['kept', 'wit', 2], 'a broken block is kept'); b.C.UI.fix = y.id; y = b.C.takeResult(WG, true, 'wit'); eq([y.state, b.C.wits().length], ['saved', 2], 'and can be fixed');
  eq([b.C.takeResult('my three lines, no block', true, 'wit').kind, b.C.takeResult('my practice, no block', true).kind], ['wit', 'results'], 'text without a block goes where it was pasted');
  ok(/Last 6 lines: 2 laughs, 2 smiles, 2 flat/.test(b.C.views.progress()), 'the tally'); b.C.load(); eq(b.C.wits().length, 3, 'still there after a restart');
  b.C.setNow('2026-12-25T00:30:00'); ok(!b.C.views.practise().includes('Done today'), 'a new day is not ticked'); eq(b.C.todoObj().todo.items[1].done, false, 'nor in todo.json');
  const c = phone(); c.C.mergeIn(b.C.backupObj()); eq(c.C.wits().length, 3, 'restored from a backup'); const gone = c.C.wits()[0].id; c.C.remove(gone); b.C.mergeIn(c.C.backupObj()); eq(b.C.wits().length, 2, 'a removal travels');
  const old = JSON.parse(JSON.stringify(b.C.backupObj())); delete old.wit; b.C.mergeIn(old); eq(b.C.wits().length, 2, 'a backup from before this feature removes nothing');
  b.C.takeResult('CW1 | 2026-12-23 | laugh | <img src=x> | <b>x</b> | smile | a | b | flat | c | d | <script>', false); ok(!/<img|<b>x|<script/.test(b.C.views.progress()), 'pasted text is escaped'); }
{ const b = phone(), rv = { v: 1, level: 1, note: 'Old note.', wit: { focus: 'One picture', notes: ['Note W'] }, review: { date: '2026-12-27', talk: { trend: 'early', how: 'One talk.', good: ['Asks back'], gap: ['Moves on <b>'], next: 'Voice' }, wit: { trend: 'up', good: 'Fast' } } };
  b.store.cc_plan = JSON.stringify(rv); const v = b.C.views.progress(); ok(['How you’re doing', 'Too early to say', 'Improving', 'Asks back', 'Next:'].every((k) => v.includes(k)) && !v.includes('Old note.') && !v.includes('on <b>'), 'the review shows, escaped, in place of the note');
  ok(b.C.views.practise().includes('Working on: One picture') && b.C.buildWit(b.C.plan()).includes('- Note W') && !b.C.buildPrompt(b.C.plan(), b.C.plan().scenes[0]).includes('Note W'), 'the wit focus and notes reach only the three-lines prompt');
  [null, 'x', {}, { talk: { trend: 'great' } }].forEach((x) => eq(b.C.cleanPlan({ v: 1, level: 1, review: x }).review, null, 'an unusable review is ignored, the plan stays')); }

/* ---------- plan.json ---------- */
[null, [], {}, { v: 2, level: 1 }, { v: 1, level: 9 }, { v: 1, level: '1' }, 'x'].forEach((x) => eq(A.C.cleanPlan(x), null, 'bad plan refused ' + JSON.stringify(x)));
const bare = A.C.cleanPlan({ v: 1, level: 3 }); eq([bare.skill, bare.scenes.length, bare.ladder.length], ['Notice the feeling under the facts', 3, 5], 'a bare plan fills in');
eq(plan0, A.C.DEFAULT_PLAN, 'no plan: built-in lesson'); A.store.cc_plan = '{broken'; eq(A.C.plan(), A.C.DEFAULT_PLAN, 'broken saved plan: built-in lesson');
A.store.cc_plan = JSON.stringify({ v: 1, level: 1, skill: '<img src=x>', lesson: '<b>', note: '<script>', scenes: [{ t: '<i>', brief: 'x' }] });
Object.keys(A.C.views).forEach((k) => ok(!/<img|<b><|<script|<i>[^<]/.test(A.C.views[k]().replace(/<i><\/i>/g, '')), 'plan text is escaped on ' + k)); delete A.store.cc_plan;

/* ---------- saving: nothing is lost ---------- */
let B = phone(), x = B.C.takeResult(GOOD, false); eq([x.state, B.C.results().length], ['saved', 1], 'saved');
eq(B.C.takeResult('Hi\n' + same['every field on its own line'], false).state, 'same', 'the same result pasted twice is one result');
x = B.C.takeResult(broken['cut after two counts'], false); eq([x.state, B.C.results().length, B.C.D.results[x.id].raw], ['kept', 2, broken['cut after two counts']], 'a broken block is kept word for word');
const kept = x.id; B.C.UI.fix = kept; x = B.C.takeResult(GOOD.replace('| 4 |', '| 3 |'), true); eq([x.state, B.C.results().length, kept in B.C.D.results], ['saved', 2, false], 'fixing it replaces it');
eq(B.C.takeResult('shopping list', false).state, 'none', 'other copied text is not saved by itself'); eq(B.C.takeResult('my result, no block', true).state, 'kept', 'but is kept when asked');
eq(B.C.takeResult('   ', true).state, 'none', 'blank text is not saved');
B.setFull(true); x = B.C.takeResult(GOOD.replace('| 4 |', '| 1 |'), false); eq([x.state, B.C.results().length], ['full', 3], 'full storage is reported, not shown as saved'); B.setFull(false);
B.C.load(); eq(B.C.results().length, 3, 'still there after a restart');
B.store.cc_data = '{oops'; B.C.load(); eq([B.C.results().length, B.store.cc_data_unread], [0, '{oops'], 'unreadable storage is set aside, not written over');

/* ---------- merge ---------- */
const at = (h) => '2026-12-2' + h + 'T10:00:00.000Z', res = (n, h) => ({ date: '2026-12-22', upd: at(h || 2), ok: true, level: 1, offered: 6, picked: n, back: 1 });
const box = (o) => Object.assign({ v: 1, app: 'conversation-coach', results: {}, talks: {}, deleted: {} }, o);
let d = box({ results: { raaaa: res(1), rbbbb: res(2, 3) } });
let m = A.C.mergeInto(d, box({ results: { raaaa: res(5, 3), rbbbb: res(6, 2), rcccc: res(3) }, talks: { tdddd: { date: '2026-12-22', upd: at(2), said: 'a', asked: 'b', how: 'okay' } } }));
eq([m, d.results.raaaa.picked, d.results.rbbbb.picked, d.results.rcccc.picked, d.talks.tdddd.how], [{ added: 2, changed: true }, 5, 2, 3, 'okay'], 'adds the missing, keeps the newer');
eq(A.C.mergeInto(d, JSON.parse(JSON.stringify(d))), { added: 0, changed: false }, 'merging itself changes nothing');
A.C.mergeInto(d, box({ deleted: { rcccc: at(3) } })); ok(!d.results.rcccc, 'a removal travels'); A.C.mergeInto(d, box({ results: { rcccc: res(3) } })); ok(!d.results.rcccc, 'an old copy does not bring it back');
A.C.mergeInto(d, box({ results: { rcccc: res(4, 4) } })); eq(d.results.rcccc.picked, 4, 'added again later wins over the removal');
m = A.C.mergeInto(d, box({ results: { rbad1: null, rbad2: { date: 'x' }, '__proto__x': res(1), constructor: res(1), rok11: Object.assign(res(9), { junk: 1 }) }, talks: { tbad1: { date: T, how: 'great' } } }));
eq([m.added, d.results.rok11.picked, 'junk' in d.results.rok11], [1, 6, false], 'junk in a file is skipped or cleaned');
[null, {}, { v: 1, app: 'other' }, { v: 2, app: 'conversation-coach' }].forEach((o) => { let e = ''; try { A.C.mergeInto(d, o); } catch (er) { e = er.message; } eq(e, 'Not a Conversation Coach backup', 'other files are refused'); });

/* ---------- week and todo.json ---------- */
B = phone(); B.C.takeResult(GOOD, false); let t = B.C.todoObj().todo;
eq([t.day, t.items.length, t.items[0].t, t.items[0].sub, t.items[0].done, t.week], [T, 2, 'Conversation practice', 'This week: 1 of 2', false, { n: 1, aim: 2, days: ['2026-12-23'] }], 'todo after one practice');
ok(B.C.views.practise().includes('This week: 1 of 2'), 'the screen counts the same'); B.C.takeResult(GOOD.replace('| 4 |', '| 5 |'), false); t = B.C.todoObj().todo;
eq([t.items[0].done, t.week.n, t.week.days], [true, 2, ['2026-12-23']], 'two in one day count as two'); ok(!/tiring|quiet/.test(JSON.stringify(t)), 'no conversation text in todo.json');
B.C.setNow('2026-12-27T23:00:00'); eq(B.C.todoObj().todo.week.n, 2, 'Sunday is still this week'); B.C.setNow('2026-12-28T00:30:00'); eq(B.C.todoObj().todo.week.n, 0, 'Monday starts again');
B = phone(); eq(B.C.sceneIx(plan0), 0, 'first scene first'); B.C.takeResult(GOOD, false); eq(B.C.sceneIx(plan0), 1, 'then one not done yet');

/* ---------- GitHub, with a fake server ---------- */
['Conversation-Coach', 'conversation-coach', ' CONVERSATION-COACH ', 'someone/Conversation-Coach', 'https://github.com/someone/Conversation-Coach.git', 'github.com/someone/conversation-coach/'].forEach((n) => ok(A.C.isAppRepo(n), 'refused: ' + n));
['conversation-coach-data', 'someone/conversation-coach-data'].forEach((n) => ok(!A.C.isAppRepo(n), 'allowed: ' + n)); eq(A.C.repoName('https://github.com/me/x-data.git'), { owner: 'me', repo: 'x-data' }, 'a pasted link works');
(async () => {
  let G = github(), a = phone(G); a.connect(); a.C.takeResult(GOOD + ' 你好', false); await a.C.ghPush(false);
  eq(Object.keys(G.files).sort(), ['results.json', 'todo.json'], 'writes two files'); const f = G.json('results.json');
  ok(f.savedAt && f.v === 1 && Object.keys(f.results).length === 1 && JSON.stringify(f).includes('你好'), 'the backup holds the result'); ok(!Object.keys(G.files).some((k) => G.files[k].text.includes('FAKE-TOKEN')), 'never the token'); eq(G.json('todo.json').todo.week.n, 1, 'todo written');
  let n = G.calls.length; await a.C.ghPush(false); eq(G.calls.length, n, 'nothing new, nothing sent');
  const sha = G.files['results.json'].sha; a.C.setNow('2026-12-25T08:00:00'); await a.C.ghPush(false); eq([G.json('todo.json').todo.day, G.files['results.json'].sha], ['2026-12-25', sha], 'first open of the day refreshes todo.json only');

  const wiped = phone(G); wiped.connect(); await wiped.C.ghPush(true); eq([wiped.C.results().length, Object.keys(G.json('results.json').results).length], [1, 1], 'an empty phone gets the data back instead of wiping GitHub');
  wiped.C.takeResult(GOOD.replace('| 4 |', '| 5 |'), false); await wiped.C.ghPush(false); a.C.put('talks', 'tzzzz', { date: T, upd: at(4), said: 's', asked: 'q', how: 'flowed' }); await a.C.ghPush(false);
  eq([a.C.results().length, Object.keys(G.json('results.json').results).length, Object.keys(G.json('results.json').talks).length], [2, 2, 1], 'two phones end up with everything');
  a.C.remove(a.C.results()[0].id); await a.C.ghPush(false); await wiped.C.ghPush(true); eq(wiped.C.results().length, 1, 'a removal reaches the other phone');
  G.conflicts = 2; a.C.takeResult(GOOD.replace('| 4 |', '| 2 |'), false); await a.C.ghPush(false); eq(Object.keys(G.json('results.json').results).length, 2, 'retries when two backups collide');

  G = github({ private: false }); a = phone(G); a.connect(); a.C.takeResult(GOOD, false); await a.C.ghPush(true); eq([Object.keys(G.files).length, G.calls.length], [0, 1], 'a public repo gets nothing'); ok(/public/.test(a.C.ghMsg()), 'and it says why');
  G = github(); a = phone(G); a.connect('Conversation-Coach'); a.C.takeResult(GOOD, false); await a.C.ghPush(true); eq(G.calls.length, 0, 'the app repo is refused before any call');
  G = github({ files: { 'results.json': { sha: 'z', text: '{"hello":1}' } } }); a = phone(G); a.connect(); a.C.takeResult(GOOD, false); await a.C.ghPush(true); eq(G.files['results.json'].text, '{"hello":1}', 'a file that is not ours is left alone'); ok(/left alone/.test(a.C.ghMsg()), 'and it says so');
  for (const st of [401, 403, 404, 500]) { G = github({ status: st }); a = phone(G); a.connect(); a.C.takeResult(GOOD, false); await a.C.ghPush(true); ok(/failed/.test(a.C.ghMsg()) && a.C.results().length === 1, 'error ' + st + ' is shown and the result stays'); G.status = 0; await a.C.ghPush(false); ok(!!G.files['results.json'], 'and it goes through next time (' + st + ')'); }

  G = github({ files: { 'plan.json': { sha: 'p', text: JSON.stringify({ v: 1, level: 2, date: '2026-12-27', note: 'Good week.' }) } } }); a = phone(G); a.connect(); await a.C.planFetch(true); eq([a.C.plan().level, a.C.plan().note], [2, 'Good week.'], 'plan.json is picked up'); ok(!G.calls.some((c) => /PUT/.test(c)), 'and never written');
  G.files['plan.json'].text = '{oops'; await a.C.planFetch(true); eq(a.C.plan().level, 2, 'a broken plan leaves the last good one'); ok(/could not be read/.test(a.C.views.more()), 'and More says so');

  /* ---------- release rules ---------- */
  eq(read('sw.js').match(/CACHE = 'cc-(v\d+)'/)[1], html.match(/BUILD = '(v\d+)'/)[1], 'BUILD and CACHE match'); JSON.parse(read('manifest.json'));
  eq((html.match(/<script>/g) || []).length, 1, 'one plain script'); const bodyCss = html.slice(html.indexOf('- app -'), html.indexOf('</style>')); ok(!/#[0-9a-f]{3,6}\b[^{]*;/i.test(bodyCss.replace(/#(main|tabbar|toast)/g, '')), 'app colours are all kit tokens');
  /* the owner's Mac only: the first real plan reads cleanly */
  const pf = path.join(require('os').homedir(), 'App-Ideas', 'conversation-coach-plan-PRIVATE.json');
  if (fs.existsSync(pf)) { const o = JSON.parse(fs.readFileSync(pf, 'utf8')), c = A.C.cleanPlan(o); ok(c && c.scenes.length === o.scenes.length && c.notes.length === o.notes.length && c.date === o.date, 'the private plan is valid'); c.scenes.forEach((s) => eq(P(A.C.buildPrompt(c, s)).why, 'prompt', 'private prompt builds')); }
  console.log(fail ? fail + ' FAILED, ' + pass + ' passed' : 'ALL GREEN (' + pass + ' checks)'); process.exit(fail ? 1 : 0);
})();
