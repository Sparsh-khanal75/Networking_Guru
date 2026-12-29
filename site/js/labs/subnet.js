// Subnet workbench: a live calculator, a visual range and an adaptive drill.
import { esc, $, $$, rnd, pick } from '../ui.js';
import { state, lab } from '../store.js';

export const toInt = ip => {
  const p = ip.trim().split('.');
  if (p.length !== 4 || p.some(x => !/^\d{1,3}$/.test(x) || +x > 255)) return null;
  return p.reduce((a, x) => a * 256 + +x, 0);
};
export const toIp = n => [24, 16, 8, 0].map(s => Math.floor(n / 2 ** s) % 256).join('.');
export function net(ipInt, p) {
  const size = 2 ** (32 - p), network = Math.floor(ipInt / size) * size;
  return { p, size, network, broadcast: network + size - 1, mask: 2 ** 32 - size, hosts: p === 32 ? 1 : p === 31 ? 2 : size - 2, first: p >= 31 ? network : network + 1, last: p >= 31 ? network + size - 1 : network + size - 2 };
}
const kind = n => {
  const inn = (a, p) => net(n, p).network === toInt(a);
  return inn('10.0.0.0', 8) || inn('172.16.0.0', 12) || inn('192.168.0.0', 16) ? 'Private (RFC 1918)' : inn('127.0.0.0', 8) ? 'Loopback' : inn('169.254.0.0', 16) ? 'Link-local, usually a DHCP failure' : inn('100.64.0.0', 10) ? 'Shared space for provider NAT' : n >= toInt('224.0.0.0') && n < toInt('240.0.0.0') ? 'Multicast' : inn('192.0.2.0', 24) || inn('198.51.100.0', 24) || inn('203.0.113.0', 24) ? 'Documentation' : n >= toInt('240.0.0.0') || inn('0.0.0.0', 8) ? 'Reserved' : 'Public';
};
const num = n => n.toLocaleString('en');

// ---- drill questions, level 1 to 5 ----
const randIp = () => pick([() => `10.${rnd(256)}.${rnd(256)}.${rnd(256)}`, () => `172.${16 + rnd(16)}.${rnd(256)}.${rnd(256)}`, () => `192.168.${rnd(256)}.${rnd(256)}`])();
const span = { 1: [25, 28], 2: [25, 30], 3: [17, 23], 4: [9, 30], 5: [18, 28] };
function make(level) {
  const [lo, hi] = span[level], p = lo + rnd(hi - lo + 1), ip = randIp(), N = net(toInt(ip), p);
  const oct = p > 24 ? 4 : p > 16 ? 3 : p > 8 ? 2 : 1, m = +toIp(N.mask).split('.')[oct - 1], block = 256 - m;
  const how = `/${p} has mask ${toIp(N.mask)}. The interesting octet is number ${oct}, with block size 256 − ${m} = ${block}. The network is ${toIp(N.network)}, the next one ${N.network + N.size > 4294967295 ? 'past the end' : toIp(N.network + N.size)}, so the broadcast is ${toIp(N.broadcast)}.`;
  const base = [
    { q: `What is the network address of ${ip}/${p}?`, a: toIp(N.network), how },
    { q: `What is the broadcast address for host ${ip}/${p}?`, a: toIp(N.broadcast), how }
  ];
  if (level === 1) base.push({ q: `How many usable hosts does a /${p} have?`, a: String(N.hosts), how: `32 − ${p} = ${32 - p} host bits. 2^${32 - p} − 2 = ${num(N.hosts)}.` }, { q: `Write the subnet mask for /${p}.`, a: toIp(N.mask), how: `/${p} means ${p} ones, which is ${toIp(N.mask)}.` });
  if (level >= 2) base.push({ q: `What is the last usable host in the subnet of ${ip}/${p}?`, a: toIp(N.last), how: how + ` The last usable host is one less: ${toIp(N.last)}.` });
  if (level === 4 || level === 5) {
    const need = level === 4 ? 5 + rnd(500) : 20 + rnd(3000), hb = Math.ceil(Math.log2(need + 2));
    base.push({ q: `Which prefix length wastes the fewest addresses for ${num(need)} hosts? Write it as /n.`, a: `/${32 - hb}`, how: `2^${hb} − 2 = ${num(2 ** hb - 2)}, the first power of two that covers ${num(need)}. 32 − ${hb} = ${32 - hb}.` });
  }
  if (level === 5) {
    const k = 1 + rnd(3), sp = 22 + rnd(3), n0 = net(toInt(`10.${rnd(256)}.${rnd(256)}.0`), sp - k), c = 2 ** k;
    base.push({ q: `Summarise ${c} adjacent /${sp} networks that start at ${toIp(n0.network)}. Write address/prefix.`, a: `${toIp(n0.network)}/${sp - k}`, how: `${c} networks need ${k} bit${k > 1 ? 's' : ''}, so the prefix becomes ${sp} − ${k} = ${sp - k}. The start is a multiple of the new block, so the summary is exact.` });
    const x = toInt(ip), y = N.network + rnd(N.size * 2), same = net(y, p).network === N.network;
    if (y < 4294967295) base.push({ q: `Are ${ip}/${p} and ${toIp(y)}/${p} in the same subnet? Answer yes or no.`, a: same ? 'yes' : 'no', how: `The first is in ${toIp(net(x, p).network)} and the second in ${toIp(net(y, p).network)}.` });
  }
  return pick(base);
}

export default {
  id: 'subnet', title: 'Subnet workbench', from: 16, about: 'Enter any address, see its bits and its range, then drill questions that get harder as you improve.',
  mount(root) {
    const L = state().labs.subnet || {};
    let ip = L.ip || '192.168.1.77', p = L.p || 26, level = L.level || 1, run = 0, miss = 0, cur = make(level), shown = false;
    root.innerHTML = `<div class="cols"><section class="panel"><h2>Calculator</h2>
      <div class="row end"><label class="field">IPv4 address<input id="ip" inputmode="decimal" autocomplete="off" spellcheck="false" value="${esc(ip)}"></label>
      <label class="field grow"><span>Prefix <output id="po" class="mono">/${p}</output></span><input id="px" type="range" min="8" max="32" value="${p}"></label></div>
      <p id="iperr" class="bad" role="alert"></p><div id="calc"></div></section>
      <section class="panel"><h2>Drill</h2><div id="drill"></div></section></div>`;
    const calc = () => {
      const n = toInt(ip);
      $('#iperr').textContent = n === null ? 'Use four numbers from 0 to 255, such as 10.1.4.20.' : '';
      if (n === null) return;
      const N = net(n, p), bits = n.toString(2).padStart(32, '0'), up = Math.max(8, p - 3), P = net(n, up), parts = 2 ** (p - up);
      const at = (n - N.network) / N.size * 100;
      $('#calc').innerHTML = `<div class="bits" role="img" aria-label="${p} network bits and ${32 - p} host bits">${[0, 1, 2, 3].map(o => `<span>${[...bits.slice(o * 8, o * 8 + 8)].map((b, i) => `<i class="${o * 8 + i < p ? 'n' : 'h'}">${b}</i>`).join('')}</span>`).join('')}</div>
        <p class="small"><span class="key-n">Network, ${p} bits</span> <span class="key-h">Host, ${32 - p} bits</span></p>
        <dl class="facts">${[['Network', toIp(N.network)], ['Broadcast', p >= 31 ? 'none' : toIp(N.broadcast)], ['First host', toIp(N.first)], ['Last host', toIp(N.last)], ['Mask', toIp(N.mask)], ['Wildcard', toIp(N.size - 1)], ['Usable hosts', num(N.hosts)], ['Type', kind(n)]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>
        <h3>Where it sits in ${toIp(P.network)}/${up}</h3>
        <div class="blocks">${Array.from({ length: parts }, (_, i) => { const s = P.network + i * N.size, on = s === N.network; return `<div class="${on ? 'on' : ''}"><b>${toIp(s)}</b>${on ? `<u style="left:${at}%"></u>` : ''}</div>`; }).join('')}</div>
        <p class="small">Each block is one /${p} of ${num(N.size)} address${N.size > 1 ? 'es' : ''}. The mark shows ${esc(ip)}.</p>`;
      lab('subnet', { ip, p });
    };
    $('#ip').oninput = e => { let v = e.target.value; const m = v.match(/^(.*)\/(\d{1,2})$/); if (m && +m[2] >= 8 && +m[2] <= 32) { v = m[1]; p = +m[2]; $('#px').value = p; $('#po').textContent = '/' + p; } ip = v.trim(); calc(); };
    $('#px').oninput = e => { p = +e.target.value; $('#po').textContent = '/' + p; calc(); };
    const drill = (msg = '') => {
      const l = state().labs.subnet || {};
      $('#drill').innerHTML = `<div class="qhead"><span>Level ${level} of 5</span><span>Streak ${run}, best ${l.best || 0}</span></div>
        <form id="df"><label class="field"><span class="big">${esc(cur.q)}</span><input id="ans" autocomplete="off" spellcheck="false" ${shown ? 'readonly' : ''}></label>
        <div role="status">${msg}</div><p class="row"><button class="btn">${shown ? 'Next question' : 'Check answer'}</button>
        <label class="inline">Level <select id="lv">${[1, 2, 3, 4, 5].map(x => `<option ${x === level ? 'selected' : ''}>${x}</option>`).join('')}</select></label></p></form>
        <p class="small">Three right in a row moves you up a level. Two misses move you down.</p>`;
      $('#lv').onchange = e => { level = +e.target.value; run = miss = 0; shown = false; cur = make(level); lab('subnet', { level }); drill(); $('#ans').focus(); };
      $('#df').onsubmit = e => {
        e.preventDefault();
        if (shown) { shown = false; cur = make(level); drill(); $('#ans').focus(); return; }
        const v = $('#ans').value.trim().toLowerCase().replace(/,/g, '');
        if (!v) { $('#drill [role=status]').textContent = 'Type an answer first.'; return; }
        const norm = x => x.replace(/^\//, ''), ok = norm(v) === norm(cur.a), l = state().labs.subnet || {};
        run = ok ? run + 1 : 0; miss = ok ? 0 : miss + 1;
        let note = '';
        if (ok && run % 3 === 0 && level < 5) { level++; note = ` Moving up to level ${level}.`; }
        if (miss === 2 && level > 1) { level--; miss = 0; note = ` Moving down to level ${level} for a while.`; }
        lab('subnet', { level, best: Math.max(l.best || 0, run), right: (l.right || 0) + (ok ? 1 : 0), wrong: (l.wrong || 0) + (ok ? 0 : 1), done: 1 });
        shown = true;
        drill(`<p class="${ok ? 'good' : 'bad'}"><b>${ok ? 'Correct.' : `The answer is ${esc(cur.a)}.`}</b>${note}</p><p>${esc(cur.how)}</p>`);
        $('#ans').value = v; $('#df button').focus();
      };
    };
    calc(); drill();
  }
};
