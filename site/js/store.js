// Progress store. Saves to this browser at once, and to the viewer's private
// artifact database when one is available, so progress follows them across devices.
const KEY = 'packet-shield:v1';
const blank = () => ({ start: 0, q: {}, days: {}, labs: {}, exams: [] });
let S = blank();
const subs = new Set();
let status = 'Progress is saved in this browser';

const readLocal = () => { try { return { ...blank(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return blank(); } };
const writeLocal = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { status = 'This browser is not keeping progress between visits'; } };
S = readLocal();

export const state = () => S;
export const saveStatus = () => status;
export const onChange = f => { subs.add(f); return () => subs.delete(f); };
const emit = () => subs.forEach(f => f());

// q[id] = [box, right, wrong, lastTime, lastWasRight]
export const LEITNER = [1, 3, 7, 16, 35]; // days until a question is due again
export function answer(id, ok) {
  const [box, r, w] = S.q[id] || [0, 0, 0];
  S.q[id] = [ok ? Math.min(box + 1, 4) : 0, r + (ok ? 1 : 0), w + (ok ? 0 : 1), Date.now(), ok ? 1 : 0];
  S.start ||= Date.now();
  touch('wk-' + Math.ceil(+id.split('-')[0] / 7));
}
export const isDue = id => { const s = S.q[id]; return !!s && Date.now() - s[3] > LEITNER[s[0]] * 864e5 * 0.9; };
export function day(n, patch) {
  S.days[n] = { ...S.days[n], ...patch, t: Date.now() };
  S.start ||= Date.now();
  touch('main');
}
export function lab(id, patch) { S.labs[id] = { ...S.labs[id], ...patch, t: Date.now() }; touch('main'); }
export function exam(rec) { S.exams = [...S.exams, rec].slice(-60); touch('main'); }
export function reset() {
  S = blank();
  writeLocal();
  for (const id of ALL) dirty.add(id);
  resetting = true;
  flush();
  emit();
}

// ---- private database sync ----
let db = null, base = '', timer = 0, busy = false, resetting = false;
const dirty = new Set();
const ALL = ['main', ...Array.from({ length: 24 }, (_, i) => 'wk-' + (i + 1))];
function touch(doc) { writeLocal(); emit(); dirty.add(doc); clearTimeout(timer); timer = setTimeout(flush, 1500); }
const weekOf = id => Math.ceil(+id.split('-')[0] / 7);
const payload = doc => doc === 'main'
  ? { start: S.start, days: S.days, labs: S.labs, exams: S.exams }
  : { q: Object.fromEntries(Object.entries(S.q).filter(([id]) => 'wk-' + weekOf(id) === doc)) };

async function flush() {
  if (!db || busy || !dirty.size) return;
  busy = true;
  const todo = [...dirty], wipe = resetting;
  let failed = false;
  resetting = false;
  dirty.clear();
  for (const doc of todo) {
    try {
      const body = JSON.parse(JSON.stringify(payload(doc)));
      if (wipe && doc !== 'main' && !Object.keys(body.q).length) await db.doc(base + doc).delete();
      else await db.doc(base + doc).set(body);
      status = 'Progress is saved to your account';
    } catch {
      dirty.add(doc);
      failed = true;
      if (wipe) resetting = true;
      status = 'Saved in this browser. Account sync will retry with your next answer';
    }
  }
  busy = false;
  emit();
  if (dirty.size && !failed) flush(); // answers given while this save was running
}

function mergeIn(id, d) {
  if (id === 'main') {
    S.start = Math.min(S.start || Infinity, d.start || Infinity);
    if (!isFinite(S.start)) S.start = 0;
    for (const k of ['days', 'labs']) for (const n in d[k] || {}) if ((d[k][n].t || 0) > (S[k][n]?.t || 0)) S[k][n] = { ...d[k][n] };
    const by = new Map([...(d.exams || []), ...S.exams].map(e => [e.t, e]));
    S.exams = [...by.values()].sort((a, b) => a.t - b.t).slice(-60);
  } else for (const q in d.q || {}) if (d.q[q][3] > (S.q[q]?.[3] || 0)) S.q[q] = [...d.q[q]];
}

export async function connect() {
  const c = window.claude;
  if (!c?.use) return;
  try {
    const [d, user] = await Promise.all([c.use('db'), c.use('user')]);
    const uid = user && await user.id();
    if (!d || !uid) return;
    base = `data/users/${uid}/`;
    const snap = await d.collection(`data/users/${uid}`).get();
    if (snap.metadata?.fromCache && !snap.docs.length) return;
    // A reset made before the account answered must win over what is stored there.
    if (!resetting) snap.docs.forEach(x => mergeIn(x.id, x.data()));
    db = d;
    writeLocal();
    if (Object.keys(S.days).length || S.exams.length || Object.keys(S.labs).length) dirty.add('main');
    Object.keys(S.q).forEach(id => dirty.add('wk-' + weekOf(id)));
    status = 'Progress is saved to your account';
    emit();
    flush();
  } catch { status = 'Progress is saved in this browser. Your account could not be reached'; emit(); }
}
addEventListener('visibilitychange', () => document.hidden && flush());

// ---- mastery and adaptive selection ----
// Each answered question counts 70% for the last result and 30% for the history.
export function mastery(questions) {
  let sum = 0, n = 0;
  for (const q of questions) {
    const s = S.q[q.id];
    if (!s) continue;
    sum += 0.7 * s[4] + 0.3 * s[1] / (s[1] + s[2]);
    n++;
  }
  return { n, score: n ? sum / n : null };
}
export const ENOUGH = 6; // answers needed before a skill is judged

// Weighted draw: due, recently missed and weak-skill questions come up more often.
export function pickRevision(pool, bySkill, count, skill) {
  const weight = q => {
    const s = S.q[q.id], m = bySkill[q.sk];
    const weak = m && m.n >= ENOUGH ? 1 - m.score : 0.4;
    if (!s) return skill ? 1.2 : 0;
    return (0.3 + 3 * weak) * (isDue(q.id) ? 3 : 0.5) * (s[4] ? 1 : 3);
  };
  const bag = pool.filter(q => !skill || q.sk === skill).map(q => [q, weight(q)]).filter(x => x[1] > 0);
  return bag.map(([q, w]) => [q, Math.random() ** (1 / w)]).sort((a, b) => b[1] - a[1]).slice(0, count).map(x => x[0]);
}
