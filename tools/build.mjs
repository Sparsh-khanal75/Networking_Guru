// Compiles content/src/week-NN.txt into site/content/*.json and validates it.
// Usage: node tools/build.mjs            checks every week written so far
//        node tools/build.mjs --full     also demands all 168 days and 2,016 questions
//        node tools/build.mjs --report   prints coverage per objective
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const bp = JSON.parse(fs.readFileSync(`${root}/content/blueprint.json`));
const full = process.argv.includes('--full');
const errors = [], warns = [];
const LABS = ['subnet', 'journey', 'tcp', 'dns', 'switch', 'route', 'acl', 'capture', 'tickets', 'soc', 'crypto'];

const hash = s => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const shuffle = (a, s) => {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = Math.floor(s / 4294967296 * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const cut = l => l.split('|').slice(1).map(x => x.trim());
const validTag = t => /^C[1-5]$/.test(t) || bp.security.objectives[t];

// The word book: every abbreviation and technical word, with a meaning in everyday language.
const rows = f => fs.readFileSync(`${root}/content/${f}`, 'utf8').split('\n').filter(l => l && !l.startsWith('#'));
const words = rows('words.txt').map(l => {
  const [forms, full, say, day, from] = l.split('|').map(x => x.trim());
  if (!say || !(+day >= 0)) errors.push(`words.txt: incomplete line "${l.slice(0, 40)}"`);
  return { forms: forms.split(',').map(x => x.trim()), full, say, day: +day, ...(from ? { from: 1 } : {}) };
});
const known = new Set(words.flatMap(w => w.forms));
// Capital-letter tokens that are names, units, placeholders or part of an example, not terms to learn.
const NAMES = new Set(rows('names.txt').flatMap(l => l.split(/\s+/)));
const commands = rows('commands.txt').map(l => { const i = l.indexOf(' => '); return [new RegExp(`^(?:${l.slice(0, i)})$`, 'i'), l.slice(i + 4)]; });
const meaning = (line, at) => {
  const t = line.trim(), m = commands.find(c => c[0].test(t));
  if (!m) { errors.push(`${at}: no plain meaning in commands.txt for "${t}"`); return line; }
  return m[1] === '-' ? line : [line, t.replace(m[0], m[1])];
};

const days = [];
for (let w = 1; w <= 24; w++) {
  const f = `${root}/content/src/week-${String(w).padStart(2, '0')}.txt`;
  if (!fs.existsSync(f)) { if (full) errors.push(`missing week ${w}`); continue; }
  let d = null;
  fs.readFileSync(f, 'utf8').split('\n').forEach((line, n) => {
    const at = `week ${w} line ${n + 1}`;
    line = line.trim();
    if (!line) return;
    if (line.startsWith('===')) {
      const [day, title, skill, tags, lab] = line.slice(3).split('|').map(x => x.trim());
      d = { day: +day, week: w, title, skill, tags: tags.split(',').map(x => x.trim()), lab: lab || null, body: [], terms: [], qs: [] };
      if (!bp.skills[skill]) errors.push(`${at}: unknown skill ${skill}`);
      d.tags.forEach(t => validTag(t) || errors.push(`${at}: unknown objective ${t}`));
      if (lab && !LABS.includes(lab)) errors.push(`${at}: unknown lab ${lab}`);
      days.push(d);
      return;
    }
    if (!d) return errors.push(`${at}: text before the first day`);
    const last = d.body.at(-1);
    let m;
    if (line.startsWith('GOAL:')) d.goal = line.slice(5).trim();
    else if (line.startsWith('EASY:')) d.easy = line.slice(5).trim();
    else if (line.startsWith('SEE:')) d.body.push(['see', line.slice(4).trim()]);
    else if (line.startsWith('DO:')) d.task = line.slice(3).trim();
    else if (line.startsWith('T|')) {
      const [t, x] = cut(line);
      if (!x) errors.push(`${at}: term needs a definition`);
      d.terms.push([t, x]);
    }
    else if ((m = line.match(/^Q(?:\[(\w+)?(?:,([\w.]+))?\])?\|/))) {
      const p = cut(line);
      if (p.length !== 6 || p.some(x => !x)) return errors.push(`${at}: question needs 6 fields, has ${p.length}`);
      const [q, right, a, b, c, why] = p;
      const sk = m[1] || d.skill, tag = m[2] || d.tags[0];
      if (!bp.skills[sk]) errors.push(`${at}: unknown skill ${sk}`);
      if (!validTag(tag)) errors.push(`${at}: unknown objective ${tag}`);
      const opts = [right, a, b, c];
      if (new Set(opts.map(x => x.toLowerCase())).size !== 4) errors.push(`${at}: duplicate options`);
      const o = shuffle(opts, hash(q));
      d.qs.push({ id: `${d.day}-${d.qs.length + 1}`, q, o, a: o.indexOf(right), why, sk, tag });
    }
    else if ((m = line.match(/^(FLOW|BAR|SEQ|TABLE|STACK)\|/))) d.body.push([m[1].toLowerCase(), ...cut(line)]);
    else if (line.startsWith('## ')) d.body.push(['h', line.slice(3)]);
    else if (line.startsWith('> ')) d.body.push(['key', line.slice(2)]);
    else if (line.startsWith('$ ')) last?.[0] === 'code' ? last.push(meaning(line.slice(2), at)) : d.body.push(['code', meaning(line.slice(2), at)]);
    else if (line.startsWith('- ')) last?.[0] === 'ul' ? last.push(line.slice(2)) : d.body.push(['ul', line.slice(2)]);
    else d.body.push(['p', line]);
  });
}

const all = days.flatMap(d => d.qs), seen = new Map();
days.forEach((d, i) => {
  if (d.day !== i + 1) errors.push(`day order: expected ${i + 1}, found ${d.day}`);
  if (Math.ceil(d.day / 7) !== d.week) errors.push(`day ${d.day} sits in week ${d.week}`);
  if (d.qs.length !== 12) errors.push(`day ${d.day}: ${d.qs.length} questions, needs 12`);
  if (!d.goal) errors.push(`day ${d.day}: no goal`);
  if (!d.task) errors.push(`day ${d.day}: no hands-on task`);
  if (d.terms.length < 3) errors.push(`day ${d.day}: fewer than 3 terms`);
  if (!d.body.some(b => ['flow', 'bar', 'seq', 'table', 'stack'].includes(b[0]))) errors.push(`day ${d.day}: no diagram or table`);
  if (!d.easy) errors.push(`day ${d.day}: no EASY opening with an everyday comparison`);
  // Diagrams stack from top to bottom on a phone, so their guide must not name a direction.
  d.body.forEach((b, i) => { if (b[0] === 'see' && ['flow', 'bar'].includes(d.body[i - 1]?.[0]) && /\b(on|to|at) the (left|right)\b|left to right/i.test(b[1])) errors.push(`day ${d.day}: the diagram guide says left or right`); });
  if (!d.body.some(b => b[0] === 'see')) errors.push(`day ${d.day}: no SEE line that explains a diagram or table`);
  // Every abbreviation a learner meets must have an entry in the word book.
  const shown = [d.title, d.goal, d.easy, d.task, ...d.body.filter(b => b[0] !== 'code').flat(9), ...d.terms.flat(), ...d.qs.flatMap(q => [q.q, ...q.o, q.why])].join(' ').replace(/`[^`]*`/g, ' ');
  for (const t of new Set(shown.match(/[A-Za-z][A-Za-z0-9]*(?:[-+/.][A-Z0-9][A-Za-z0-9]*)*\+?/g))) {
    if (known.has(t) || NAMES.has(t)) continue;
    for (const p of t.split(/[-/.]/)) if (/[A-Z].*[A-Z]/.test(p) && !known.has(p) && !NAMES.has(p)) errors.push(`day ${d.day}: "${p}" is not explained in words.txt`);
  }
  const prose = [d.easy, ...d.body.filter(b => ['p', 'ul', 'key', 'see'].includes(b[0])).flatMap(b => b.slice(1))].map(x => x.replace(/`[^`]*`/g, 'code').replace(/(\d)\.(?=\d)/g, '$1'));
  const sent = prose.flatMap(x => x.split(/(?<=[.!?:])["*)]*\s+/)).map(x => x.split(/\s+/).length);
  d.pace = sent.reduce((a, b) => a + b, 0) / sent.length;
  if (d.pace > 14) errors.push(`day ${d.day}: sentences average ${d.pace.toFixed(1)} words, limit 14`);
  const long = Math.max(...sent);
  if (long > 34) errors.push(`day ${d.day}: a sentence has ${long} words, limit 34`);
  d.words = [d.easy, ...d.body].flat(9).join(' ').split(/\s+/).length;
  if (d.words < 220) errors.push(`day ${d.day}: lesson is only ${d.words} words`);
});
all.forEach(q => {
  const k = q.q.toLowerCase().replace(/[^a-z0-9./]+/g, ' ').trim();
  if (seen.has(k)) errors.push(`duplicate question ${q.id} and ${seen.get(k)}`);
  seen.set(k, q.id);
});
const pos = [0, 0, 0, 0];
all.forEach(q => pos[q.a]++);
if (Math.max(...pos) / all.length > 0.32) errors.push(`answer positions are unbalanced: ${pos}`);
const longest = all.filter(q => q.o.every((x, i) => i === q.a || x.length < q.o[q.a].length)).length / all.length;
if (longest > 0.45) errors.push(`the correct answer is the longest option in ${(longest * 100).toFixed(0)}% of questions, limit 45%`);
const by = {};
all.forEach(q => by[q.tag] = (by[q.tag] || 0) + 1);
if (full) {
  if (days.length !== 168) errors.push(`${days.length} days, needs 168`);
  if (all.length !== 2016) errors.push(`${all.length} questions, needs 2,016`);
  for (const o in bp.security.objectives) if ((by[o] || 0) < 12) errors.push(`objective ${o}: only ${by[o] || 0} questions`);
  for (const d of bp.ccna.domains) if ((by[d.id] || 0) < 24) errors.push(`CCNA ${d.id}: only ${by[d.id] || 0} questions`);
}
// Syllabus topics: each must be taught in a lesson that carries the objective's tag, not only appear as an answer option.
const topics = Object.fromEntries(fs.readFileSync(`${root}/content/topics-sy0-801.txt`, 'utf8').split('\n').filter(l => /^\d\.\d:/.test(l)).map(l => [l.slice(0, 3), l.slice(4).split(';').map(t => t.trim())]));
for (const o in bp.security.objectives) if (!topics[o]) errors.push(`objective ${o} has no topic list`);
const missing = {};
let topicTotal = 0, topicDone = 0;
for (const [o, list] of Object.entries(topics)) {
  const text = days.filter(d => d.tags.includes(o)).map(d => [d.title, d.goal, d.easy, d.task, ...d.body.flat(9), ...d.terms.flat()].join(' ')).join(' ').replace(/\*\*|`/g, '');
  const has = v => new RegExp(`(^|[^a-z0-9])${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(text);
  const gone = list.filter(t => !(has(t) || t.split('/').some(has)));
  topicTotal += list.length; topicDone += list.length - gone.length;
  if (gone.length) missing[o] = gone;
  if (full && gone.length) errors.push(`objective ${o} does not teach: ${gone.join(', ')}`);
}
const per = id => Object.entries(by).reduce((s, [t, n]) => s + (t === id || t.startsWith(id + '.') ? n : 0), 0);
const report = {
  days: days.length, questions: all.length,
  terms: days.reduce((s, d) => s + d.terms.length, 0), words: days.reduce((s, d) => s + d.words, 0),
  answerPositions: pos, longestIsCorrect: +longest.toFixed(3),
  security: bp.security.domains.map(d => ({ id: d.id, weight: d.weight, questions: per(d.id) })),
  ccna: bp.ccna.domains.map(d => ({ id: d.id, weight: d.weight, questions: per(d.id) })),
  byObjective: by
};
if (!errors.length) {
  const out = `${root}/site/content`;
  fs.mkdirSync(out, { recursive: true });
  for (let w = 1; w <= 24; w++) {
    const ds = days.filter(d => d.week === w);
    if (ds.length) fs.writeFileSync(`${out}/week-${String(w).padStart(2, '0')}.json`, '[\n' + ds.map(d => JSON.stringify({ ...d, pace: undefined })).join(',\n') + '\n]\n');
  }
  fs.writeFileSync(`${out}/words.json`, '[\n' + words.map(w => JSON.stringify(w)).join(',\n') + '\n]\n');
  fs.writeFileSync(`${out}/index.json`, JSON.stringify({ ...bp, report, days: days.map(({ day, week, title, skill, tags, lab, goal, words }) => ({ day, week, title, skill, tags, lab, goal, words })) }, null, 1));
}
warns.forEach(w => console.log('warn  ', w));
errors.forEach(e => console.log('ERROR ', e));
console.log(errors.length ? `FAILED, ${errors.length} error(s)` : 'PASSED', `| ${days.length} days, ${all.length} questions, ${report.terms} terms, ${report.words} words | positions ${pos} | longest-is-correct ${(longest * 100).toFixed(0)}%`);
console.log(`Security+ topics taught: ${topicDone} of ${topicTotal}`);
if (process.argv.includes('--report')) console.log(JSON.stringify({ ...report, missing }, null, 1));
process.exit(errors.length ? 1 : 0);
