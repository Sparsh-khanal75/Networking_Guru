// Route lookup: a random routing table, a packet, and one correct next hop. Longest prefix, then distance, then metric.
import { esc, $, $$, rnd, pick } from '../ui.js';
import { state, lab } from '../store.js';
import { toInt, toIp } from './subnet.js';

const AD = { C: 0, S: 1, O: 110, R: 120 }, NAME = { C: 'connected', S: 'static', O: 'OSPF', R: 'RIP' };
const mask = p => p ? (~0 << (32 - p)) >>> 0 : 0;
export const inNet = (ip, r) => ((ip & mask(r.p)) >>> 0) === r.n;
// What the router installs: for one prefix, the lowest distance, then the lowest metric.
export const best = (ip, routes) => routes.filter(r => inNet(ip, r)).sort((a, b) => b.p - a.p || AD[a.c] - AD[b.c] || a.m - b.m)[0];

function build(level) {
  const base = toInt(`10.${rnd(200) + 1}.${rnd(200) + 1}.0`), via = i => `10.255.0.${2 + i * 4}`, R = [];
  const add = (c, n, p, m = 0) => R.push({ c, n: (n & mask(p)) >>> 0, p, m: c === 'O' ? m || 10 * (1 + rnd(6)) : c === 'R' ? 1 + rnd(5) : 0 });
  if (level === 3) {
    // Candidates for one prefix, before the router has chosen.
    const p = 24, k = 2 + rnd(2);
    add('O', base, p, 20); add('O', base, p, 40);
    if (k > 2 || rnd(2)) add(pick(['S', 'R']), base, p);
    add('O', base, 16, 5); add('S', 0, 0);
  } else {
    add('S', 0, 0); add('O', base, 8); add('O', base, 16);
    add(pick(['O', 'S']), base, 24);
    const sub = 25 + rnd(level === 1 ? 2 : 4), size = 2 ** (32 - sub), k = rnd(256 / size);
    add(pick(['O', 'S']), base + k * size, sub);
    if (level === 2) { const j = (k + 1) % (256 / size); add('O', base + j * size, sub); add('O', base + 256, 24); }
  }
  // The same prefix appears once in an installed table (levels 1 and 2).
  const seen = new Set(), rs = R.filter(r => { const id = r.n + '/' + r.p; if (level !== 3 && seen.has(id)) return false; seen.add(id); return true; });
  rs.forEach((r, i) => { r.via = r.p ? via(i) : '203.0.113.1'; });
  let ip;
  do {
    const r = pick(level === 3 ? rs.slice(0, 2) : rs), size = 2 ** (32 - r.p);
    ip = r.p === 0 ? toInt(`${pick([8, 93, 151, 198])}.${rnd(250) + 1}.${rnd(250)}.${rnd(250) + 1}`) : (r.n + (r.p >= 24 ? 1 + rnd(size - 2) : rnd(size))) >>> 0;
  } while ((ip & 255) === 0 || (ip & 255) === 255);
  return { level, ip, rs: rs.sort((a, b) => a.n - b.n || a.p - b.p) };
}

export default {
  id: 'route', title: 'Route lookup', from: 44, about: 'You are the router. Pick the route for each packet, by longest prefix, then distance, then metric.',
  mount(root) {
    const s = () => state().labs.route || {};
    let level = Math.min(3, s().level || 1), streak = 0, q = build(level), sel = null;
    const why = () => {
      const w = best(q.ip, q.rs), hits = q.rs.filter(r => inNet(q.ip, r)), same = hits.filter(r => r.p === w.p);
      const a = hits.length === 1 ? 'Only one route matches this address.' : same.length === 1 ? `${hits.length} routes match. The /${w.p} is the longest, so nothing else is compared.` : `${same.length} routes tie at /${w.p}. ${same.some(r => r.c !== w.c) && same.filter(r => r.c === w.c).length === 1 ? `Then the lowest distance wins: ${NAME[w.c]} has ${AD[w.c]}.` : same.every(r => r.c === w.c) ? `They have the same source, so the lowest metric wins: ${w.m}.` : `The lowest distance is ${NAME[w.c]} with ${AD[w.c]}, and then metric ${w.m} is the best.`}`;
      return a + (w.p ? ` It covers ${toIp(w.n)} to ${toIp(w.n + 2 ** (32 - w.p) - 1)}.` : ' It is the default route.');
    };
    const draw = focus => {
      const w = best(q.ip, q.rs), done = sel !== null;
      root.innerHTML = `<div class="row end"><label class="field">Level<select id="lv">${['Longest prefix', 'Close neighbours', 'Distance and metric'].map((t, i) => `<option value="${i + 1}" ${level === i + 1 ? 'selected' : ''}>${i + 1}: ${t}</option>`).join('')}</select></label><p class="small">Streak ${streak}, best ${s().best || 0}</p></div>
        <section class="panel"><h2>A packet arrives for <span class="mono" id="dst">${toIp(q.ip)}</span></h2><p>${q.level === 3 ? 'The router has heard of these routes. Which one is used?' : 'Which line of the routing table is used?'}</p>
        <div class="routes" role="group" aria-label="Routes">${q.rs.map((r, i) => `<button class="rt ${done ? (r === w ? 'right' : i === sel ? 'wrong' : inNet(q.ip, r) ? '' : 'dim') : ''}" data-i="${i}" ${done ? 'disabled' : ''}><b>${r.c}${r.p ? '' : '*'}</b><span>${toIp(r.n)}/${r.p}</span><span>${r.c === 'C' ? 'connected' : `[${AD[r.c]}/${r.m}]`}</span><span>via ${r.via}</span><em>${done ? (r === w ? 'Used' : inNet(q.ip, r) ? 'Matches, not used' : 'No match') : ''}</em></button>`).join('')}</div>
        <div id="fb" role="status">${done ? `<p><b class="${q.rs[sel] === w ? 'good' : 'bad'}">${q.rs[sel] === w ? 'Correct.' : 'Not that one.'}</b> ${esc(why())}</p>` : ''}</div>
        ${done ? '<p class="row"><button class="btn" id="nx">Send next packet</button></p>' : '<p class="small">In brackets: distance, then metric. Codes: S static, O OSPF, R RIP.</p>'}</section>
        ${done ? `<section class="panel"><h2>Compare the bits</h2><div class="scroll"><table class="bitcmp"><tbody><tr><td>Packet</td><td>${bits(q.ip, 32)}</td></tr>${q.rs.filter(r => r.p).map(r => `<tr><td>/${r.p}</td><td>${bits(r.n, r.p, q.ip)}</td></tr>`).join('')}</tbody></table></div><p class="small">Bright digits of a route must match the packet. A red digit is the first one that does not.</p></section>` : ''}`;
      $('#lv').onchange = e => { level = +e.target.value; streak = 0; q = build(level); sel = null; draw(); $('#lv').focus(); };
      $$('.rt').forEach(b => b.onclick = () => {
        sel = +b.dataset.i;
        const ok = q.rs[sel] === w; streak = ok ? streak + 1 : 0;
        if (ok && streak % 5 === 0 && level < 3) level++;
        lab('route', { done: 1, level, best: Math.max(s().best || 0, streak) });
        draw(true);
      });
      if (done) { $('#nx').onclick = () => { q = build(level); sel = null; draw(); $('.rt').focus(); }; if (focus) $('#nx').focus({ preventScroll: true }); }
    };
    const bits = (v, p, against) => { let bad = false; return [...(v >>> 0).toString(2).padStart(32, '0')].map((b, i) => { const need = i < p, miss = need && !bad && against !== undefined && b !== (against >>> 0).toString(2).padStart(32, '0')[i]; if (miss) bad = true; return `${i && i % 8 === 0 ? ' ' : ''}<i class="${miss ? 'x' : need ? 'n' : ''}">${b}</i>`; }).join(''); };
    draw();
  }
};
