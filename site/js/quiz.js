// Question runner used by daily assessments, adaptive practice and mock exams.
import { esc, fmt, pct, $, index, hue, loadAll } from './ui.js';
import { explain } from './words.js';
import * as store from './store.js';

const KEY = 'packet-shield:session';
let R = null; // running session: {title, kind, day, ids, at, picks, ends, back}
let byId = new Map(), clock = 0;
const keep = () => { try { R ? localStorage.setItem(KEY, JSON.stringify(R)) : localStorage.removeItem(KEY); } catch { /* session stays in memory */ } };
export const pending = () => { if (R) return R; try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };

export function begin(o) {
  R = { at: 0, picks: [], t: Date.now(), ...o, ids: o.qs.map(q => q.id) };
  delete R.qs;
  keep();
  location.hash = 'quiz';
}
export const discard = () => { R = null; keep(); };

export async function view(root) {
  R = pending();
  if (!R) { root.innerHTML = `<h1 tabindex="-1">No assessment in progress</h1><p>Start one from a lesson or from Practice.</p><p><a class="btn" href="#practice">Open practice</a></p>`; return; }
  byId = new Map((await loadAll()).flatMap(d => d.qs).map(q => [q.id, q]));
  R.ids = R.ids.filter(id => byId.has(id));
  clearInterval(clock);
  R.at >= R.ids.length ? result(root) : R.kind === 'exam' ? examView(root) : question(root);
}
export const leave = () => { clearInterval(clock); removeEventListener('keydown', keys); };

const options = (q, chosen, reveal) => `<fieldset class="opts"><legend class="sr">Choose one answer</legend>${q.o.map((o, i) => {
  const cls = reveal ? (i === q.a ? 'right' : i === chosen ? 'wrong' : 'dim') : '';
  const note = reveal ? (i === q.a ? 'Correct' : i === chosen ? 'Your answer' : '') : '';
  return `<label class="opt c${[0, 1, 5, 3][i]} ${cls}"><input type="radio" name="opt" value="${i}" ${chosen === i ? 'checked' : ''} ${reveal ? 'disabled' : ''}><kbd>${i + 1}</kbd><span>${fmt(o)}</span>${note ? `<em>${note}</em>` : ''}</label>`;
}).join('')}</fieldset>`;

let act = {};
function keys(e) {
  if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'radio') return;
  if (/^[1-4]$/.test(e.key)) act.choose?.(+e.key - 1);
  else if (e.key === 'Enter' && !/BUTTON|A/.test(e.target.tagName)) { e.preventDefault(); act.next?.(); }
}

function question(root) {
  removeEventListener('keydown', keys); addEventListener('keydown', keys);
  const q = byId.get(R.ids[R.at]), done = R.picks[R.at] !== undefined;
  root.innerHTML = `<div class="quiz"><p class="crumb"><a href="#${esc(R.back)}">${esc(R.title)}</a></p>
    <div class="qhead"><span>Question ${R.at + 1} of ${R.ids.length}</span><span>${esc(index().skills[q.sk])}</span></div>
    <div class="track"><i style="width:${(R.at + (done ? 1 : 0)) / R.ids.length * 100}%"></i></div>
    <h1 class="stem" tabindex="-1">${fmt(q.q)}</h1>${options(q, R.picks[R.at], done)}
    <div class="why" role="status">${done ? `<p><b>${R.picks[R.at] === q.a ? 'Correct.' : 'Not quite.'}</b> ${fmt(q.why)}</p><p class="small"><a href="#day-${q.id.split('-')[0]}">Reread day ${q.id.split('-')[0]}</a></p>` : ''}</div>
    <p class="row"><button class="btn" id="qnext">${!done ? 'Check answer' : R.at + 1 === R.ids.length ? 'See result' : 'Next question'}</button><span class="small hint">${done ? 'Tap a word with a dotted line to see what it means' : 'Keys 1 to 4 choose, Enter continues'}</span></p></div>`;
  // Meanings appear only after the answer, because before it they would give the answer away.
  if (done) explain($('.quiz', root), +q.id.split('-')[0]);
  $('h1', root).focus({ preventScroll: true });
  act = {
    choose: i => { if (done) return; const r = $(`input[value="${i}"]`, root); r.checked = true; r.focus(); },
    next: () => {
      if (done) { R.at++; keep(); R.at >= R.ids.length ? result(root) : question(root); scrollTo(0, 0); return; }
      const c = $('input:checked', root);
      if (!c) { $('.why', root).innerHTML = '<p>Choose an answer first.</p>'; return; }
      R.picks[R.at] = +c.value;
      store.answer(q.id, +c.value === q.a);
      keep(); question(root); $('#qnext').focus({ preventScroll: true });
    }
  };
  $('#qnext').onclick = act.next;
}

// Mock exam: free navigation, flags, a timer and no feedback until the end.
function examView(root) {
  removeEventListener('keydown', keys); addEventListener('keydown', keys);
  R.flags ||= {};
  R.see ??= 0;
  const q = byId.get(R.ids[R.see]);
  root.innerHTML = `<div class="quiz"><div class="qhead"><span>${esc(R.title)}, question ${R.see + 1} of ${R.ids.length}</span><b id="left" class="mono"></b></div>
    <h1 class="stem" tabindex="-1">${fmt(q.q)}</h1>${options(q, R.picks[R.see] ?? undefined, false)}
    <p class="row"><button class="btn ghost" id="prev" ${R.see ? '' : 'disabled'}>Previous</button><button class="btn" id="qnext" ${R.see + 1 < R.ids.length ? '' : 'disabled'}>Next</button>
    <button class="btn ghost" id="flag" aria-pressed="${!!R.flags[R.see]}">${R.flags[R.see] ? 'Remove flag' : 'Flag for review'}</button></p>
    <div class="grid90" role="group" aria-label="All questions">${R.ids.map((_, i) => `<button data-go="${i}" class="${R.picks[i] != null ? 'ans' : ''} ${R.flags[i] ? 'flag' : ''}" ${i === R.see ? 'aria-current="true"' : ''} aria-label="Question ${i + 1}${R.picks[i] != null ? ', answered' : ''}${R.flags[i] ? ', flagged' : ''}">${i + 1}</button>`).join('')}</div>
    <div id="finish"><p class="row"><button class="btn ghost" id="end">Finish exam</button><span class="small">${R.ids.filter((_, i) => R.picks[i] != null).length} answered</span></p></div></div>`;
  const go = i => { R.see = i; keep(); examView(root); scrollTo(0, 0); };
  $('.opts', root).onchange = e => { R.picks[R.see] = +e.target.value; keep(); $(`[data-go="${R.see}"]`, root).classList.add('ans'); };
  root.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(+b.dataset.go));
  $('#prev').onclick = () => go(R.see - 1);
  $('#qnext').onclick = () => go(R.see + 1);
  $('#flag').onclick = () => { R.flags[R.see] = !R.flags[R.see]; keep(); examView(root); };
  const finish = () => {
    clearInterval(clock);
    R.ids.forEach((id, i) => store.answer(id, R.picks[i] === byId.get(id).a));
    R.at = R.ids.length; keep(); result(root); scrollTo(0, 0);
  };
  $('#end').onclick = () => {
    const open = R.ids.filter((_, i) => R.picks[i] == null).length;
    $('#finish').innerHTML = `<p>${open ? `${open} question${open > 1 ? 's are' : ' is'} unanswered and will count as wrong.` : 'All questions are answered.'}</p><p class="row"><button class="btn" id="yes">Finish and score</button><button class="btn ghost" id="no">Keep working</button></p>`;
    $('#yes').onclick = finish; $('#no').onclick = () => examView(root); $('#yes').focus();
  };
  act = { choose: i => { const r = $(`input[value="${i}"]`, root); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }, next: () => R.see + 1 < R.ids.length && go(R.see + 1) };
  const tick = () => {
    const s = Math.max(0, Math.round((R.ends - Date.now()) / 1000)), el = $('#left');
    if (el) el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} left`;
    if (!s) finish();
  };
  clearInterval(clock); clock = setInterval(tick, 1000); tick();
}

function result(root) {
  removeEventListener('keydown', keys);
  const qs = R.ids.map(id => byId.get(id)), ok = qs.map((q, i) => R.picks[i] === q.a), n = ok.filter(Boolean).length, score = n / qs.length;
  if (!R.logged) {
    R.logged = true;
    if (R.kind === 'day') store.day(R.day, { done: Date.now(), score: Math.max(score, store.state().days[R.day]?.score || 0) });
    if (R.kind === 'exam') {
      const dom = {};
      qs.forEach((q, i) => { const d = q.tag.startsWith('C') ? q.tag : q.tag[0]; dom[d] ||= [0, 0]; dom[d][0] += ok[i] ? 1 : 0; dom[d][1]++; });
      store.exam({ t: Date.now(), name: R.title, right: n, of: qs.length, dom });
    }
    keep();
  }
  const group = {};
  qs.forEach((q, i) => { group[q.sk] ||= [0, 0]; group[q.sk][0] += ok[i] ? 1 : 0; group[q.sk][1]++; });
  const missed = qs.map((q, i) => [q, R.picks[i]]).filter(([q, p]) => p !== q.a);
  root.innerHTML = `<div class="quiz"><p class="crumb">${esc(R.title)}</p><h1 tabindex="-1">${n} of ${qs.length} correct</h1>
    <p>${score >= 0.85 ? 'Solid. These questions will come back later, spaced further apart.' : score >= 0.6 ? 'Good base. The ones you missed will return tomorrow in Practice.' : 'Reread the lesson before moving on. The ones you missed will return tomorrow in Practice.'}</p>
    <div class="list">${Object.entries(group).map(([k, [a, b]]) => `<div class="mrow ${hue(k)}"><span><i class="chip"></i>${esc(index().skills[k])}</span>${store && meterHTML(a / b, `${a} of ${b}`)}<span class="mono">${a}/${b}</span></div>`).join('')}</div>
    <p class="row">${R.kind === 'day' ? (index().days[R.day] ? `<a class="btn" href="#day-${R.day + 1}">Go to day ${R.day + 1}</a>` : '<a class="btn" href="#practice">Open practice</a>') : '<a class="btn" href="#practice">Back to practice</a>'}<a class="btn ghost" href="#today">Today</a></p>
    ${missed.length ? `<h2>What you missed</h2><div class="list">${missed.map(([q, p]) => `<details class="miss"><summary>${fmt(q.q)}</summary><p>${p == null ? 'You did not answer.' : `You chose: ${fmt(q.o[p])}`}</p><p><b>${fmt(q.o[q.a])}</b></p><p>${fmt(q.why)}</p><p class="small"><a href="#day-${q.id.split('-')[0]}">Reread day ${q.id.split('-')[0]}</a></p></details>`).join('')}</div>` : ''}</div>`;
  root.querySelectorAll('.miss').forEach((el, i) => explain(el, +missed[i][0].id.split('-')[0]));
  $('h1', root).focus({ preventScroll: true });
  R = null; keep();
}
const meterHTML = (v, l) => `<div class="meter" role="img" aria-label="${esc(l)} correct, ${pct(v)}"><i style="width:${v * 100}%"></i></div>`;
