import { setWords } from './words.js';
// Small shared helpers: escaping, inline formatting, lesson figures, content loading.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const fmt = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const pct = x => Math.round(x * 100) + '%';
export const rnd = n => Math.floor(Math.random() * n);
export const pick = a => a[rnd(a.length)];

let idx;
const weeks = new Map();
const getJSON = async f => { const r = await fetch(f); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.json(); };
export const loadIndex = async () => { const [i, w] = await Promise.all([getJSON('content/index.json'), getJSON('content/words.json')]); setWords(w); return idx = i; };
export const index = () => idx;
// One hue per topic, in course order, so neighbouring topics differ.
export const hue = skill => 'c' + Math.max(0, Object.keys(idx.skills).indexOf(skill)) % 8;
export const PHASE_HUES = ['c0', 'c3', 'c5', 'c2', 'c1', 'c6'];
const cyc = i => 'c' + [0, 2, 1, 3, 5, 6, 4, 7][i % 8];
export const loadWeek = w => {
  if (!weeks.has(w)) weeks.set(w, getJSON(`content/week-${String(w).padStart(2, '0')}.json`).catch(e => { weeks.delete(w); throw e; }));
  return weeks.get(w);
};
export const readyWeeks = () => [...new Set(idx.days.map(d => d.week))];
export const loadAll = async () => (await Promise.all(readyWeeks().map(loadWeek))).flat();
export const loadDay = async n => (await loadWeek(Math.ceil(n / 7))).find(d => d.day === n);
export const estimate = d => Math.round((d.words / 90 + 12 + 10 + (d.lab ? 10 : 0) + 8) / 5) * 5;

export const meter = (v, label) => `<div class="meter" role="img" aria-label="${esc(label)}"><i style="width:${Math.max(0, Math.min(100, v * 100))}%"></i></div>`;

// ---- lesson blocks ----
const two = (s, sep) => { const i = s.indexOf(sep); return i < 0 ? [s, ''] : [s.slice(0, i), s.slice(i + 1).trim()]; };
const figure = {
  flow: ([cap, ...n]) => `<figure><ol class="flow">${n.map((x, i) => { const [a, b] = two(x, ': '); return `<li class="${cyc(i)}"><b>${fmt(a)}</b>${b ? `<span>${fmt(b)}</span>` : ''}</li>`; }).join('')}</ol><figcaption>${fmt(cap)}</figcaption></figure>`,
  bar: ([cap, ...f]) => {
    const p = f.map(x => { const [a, b] = two(x, '='); return [a, b, parseFloat((b.match(/[\d,.]+(?=\D*$)/) || ['1'])[0].replace(/,/g, '')) || 1]; });
    const max = Math.max(...p.map(x => x[2]));
    return `<figure><ol class="fields">${p.map(([a, b, n], i) => `<li class="f${i % 5}" style="flex-grow:${(0.35 + n / max).toFixed(2)}"><b>${fmt(a)}</b><span>${fmt(b)}</span></li>`).join('')}</ol><figcaption>${fmt(cap)}</figcaption></figure>`;
  },
  stack: ([cap, ...r]) => `<figure><ol class="stack-fig">${r.map((x, i) => { const [a, b] = two(x, ';'); return `<li class="${cyc(i)}"><b>${fmt(a)}</b><span>${fmt(b)}</span></li>`; }).join('')}</ol><figcaption>${fmt(cap)}</figcaption></figure>`,
  seq: ([cap, who, ...m]) => `<figure>${ladder(who.split(',').map(x => x.trim()), m.map(x => {
    const g = x.indexOf('>'), from = x.slice(0, g).trim(), rest = x.slice(g + 1);
    const to = who.split(',').map(y => y.trim()).sort((a, b) => b.length - a.length).find(y => rest.startsWith(y)) || '';
    return { from, to, text: rest.slice(to.length).trim() };
  }))}<figcaption>${fmt(cap)}</figcaption></figure>`,
  table: ([head, ...rows]) => {
    const h = head.split(';');
    return `<div class="scroll"><table><thead><tr>${h.map(x => `<th scope="col">${fmt(x)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.split(';').map(x => `<td>${fmt(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
};
// Sequence diagram: one column per participant, one row per message.
export function ladder(who, msgs) {
  const n = who.length;
  return `<div class="scroll"><div class="ladder" style="--n:${n}"><div class="lrow lhead">${who.map((w, i) => `<b class="${cyc(i)}">${esc(w)}</b>`).join('')}</div>${msgs.map(m => {
    const a = who.indexOf(m.from), b = who.indexOf(m.to), lo = Math.min(a, b), span = Math.abs(a - b) + 1;
    return `<div class="lrow">${who.map((_, i) => `<i style="grid-column:${i + 1}"></i>`).join('')}<div class="msg ${a === b ? 'self' : b < a ? 'left' : ''} ${m.cls || ''}" style="grid-column:${lo + 1}/span ${span};margin-inline:${a === b ? '4px' : 50 / span + '%'}"><span>${fmt(m.text)}</span></div></div>`;
  }).join('')}</div></div>`;
}
// Commands and output: each line stands beside its meaning in everyday words.
const codeBlock = v => {
  const text = v.map(x => Array.isArray(x) ? x[0] : x), wide = text.some(t => t.length > 44);
  return `<div class="cmds ${wide ? 'wide' : ''}">${v.map((x, i) => `<div><code>${esc(text[i]) || '&nbsp;'}</code>${Array.isArray(x) ? `<span>${esc(x[1])}</span>` : ''}</div>`).join('')}</div>`;
};
export const lessonBody = body => body.map(([k, ...v]) =>
  k === 'h' ? `<h2>${fmt(v[0])}</h2>` :
  k === 'p' ? `<p>${fmt(v[0])}</p>` :
  k === 'key' ? `<p class="key">${fmt(v[0])}</p>` :
  k === 'ul' ? `<ul>${v.map(x => `<li>${fmt(x)}</li>`).join('')}</ul>` :
  k === 'see' ? `<p class="see"><b>How to read it.</b> ${fmt(v[0])}</p>` :
  k === 'code' ? codeBlock(v) :
  figure[k](v)).join('');
