// ACL workbench: order and edit rules until every test packet gets the wanted result. First match wins, implicit deny at the end.
import { esc, $, $$ } from '../ui.js';
import { state, lab } from '../store.js';
import { toInt } from './subnet.js';

const wild = (ip, net, w) => ((toInt(ip) | toInt(w)) >>> 0) === ((toInt(net) | toInt(w)) >>> 0);
const NETS = { any: () => true };
const addr = (ip, spec) => NETS[spec] ? true : /^host /.test(spec) ? ip === spec.slice(5) : wild(ip, ...spec.split(' '));
export const match = (p, r) => (r.proto === 'ip' || r.proto === p.proto) && addr(p.src, r.src) && addr(p.dst, r.dst) && (!r.port || +r.port === p.port);
export const decide = (p, rules) => { const i = rules.findIndex(r => match(p, r)); return { i, act: i < 0 ? 'deny' : rules[i].act }; };
export const parse = t => {
  const m = t.toLowerCase().trim().replace(/\s+/g, ' ').match(/^(permit|deny) (ip|tcp|udp|icmp) (any|host \S+|[\d.]+ [\d.]+) (any|host \S+|[\d.]+ [\d.]+)(?: eq (\S+))?( log)?$/);
  if (!m) return { error: 'Write: permit or deny, protocol, source, destination, then eq and a port if needed. Example: permit tcp any host 10.0.20.9 eq 443' };
  const port = { www: 80, domain: 53, ssh: 22, telnet: 23, https: 443, smtp: 25 }[m[5]] || m[5], good = a => a === 'any' || (a.startsWith('host ') ? [a.slice(5)] : a.split(' ')).every(x => /^\d{1,3}(\.\d{1,3}){3}$/.test(x) && x.split('.').every(o => +o < 256));
  if (!good(m[3]) || !good(m[4])) return { error: 'One of the addresses is not a valid IPv4 address.' };
  if (port && !/^\d{1,5}$/.test(port)) return { error: 'The port must be a number, such as 443.' };
  if (port && !/tcp|udp/.test(m[2])) return { error: 'Ports work only with tcp or udp.' };
  return { act: m[1], proto: m[2], src: m[3], dst: m[4], port: port || '' };
};
export const text = r => `${r.act} ${r.proto} ${r.src} ${r.dst}${r.port ? ' eq ' + r.port : ''}`;
// A rule is shadowed when an earlier rule covers everything it could match.
const covers = (a, b) => {
  const c = (x, y) => { if (x === 'any') return true; if (y === 'any') return false; const [n, w] = x.startsWith('host ') ? [x.slice(5), '0.0.0.0'] : x.split(' '), [m, v] = y.startsWith('host ') ? [y.slice(5), '0.0.0.0'] : y.split(' '); return ((toInt(v) & ~toInt(w)) >>> 0) === 0 && wild(m, n, w); };
  return (a.proto === 'ip' || a.proto === b.proto) && (!a.port || a.port === b.port) && c(a.src, b.src) && c(a.dst, b.dst);
};
export const shadowedBy = (rules, i) => rules.slice(0, i).findIndex(r => covers(r, rules[i]));

const P = (proto, src, dst, port, want, note) => ({ proto, src, dst, port, want, note });
export const CASES = [
  { id: 'order', t: 'Wrong order', goal: 'Block Telnet to the server 10.0.20.9. Allow everything else from the office 10.0.10.0/24.',
    rules: ['permit ip 10.0.10.0 0.0.0.255 any', 'deny tcp 10.0.10.0 0.0.0.255 host 10.0.20.9 eq 23'], hint: 'Rule 20 never runs. Which rule catches its traffic first?',
    tests: [P('tcp', '10.0.10.5', '10.0.20.9', 23, 'deny', 'Telnet to the server'), P('tcp', '10.0.10.5', '10.0.20.9', 443, 'permit', 'HTTPS to the server'), P('tcp', '10.0.10.88', '198.51.100.20', 443, 'permit', 'A public website'), P('tcp', '172.16.9.9', '198.51.100.20', 443, 'deny', 'A forged source')] },
  { id: 'implicit', t: 'The forgotten permit', goal: 'Block the PC 10.0.10.66 completely. The rest of 10.0.10.0/24 must keep working.',
    rules: ['deny ip host 10.0.10.66 any'], hint: 'What happens to a packet that matches no rule?',
    tests: [P('tcp', '10.0.10.66', '198.51.100.20', 443, 'deny', 'The blocked PC'), P('tcp', '10.0.10.5', '198.51.100.20', 443, 'permit', 'Another PC on the web'), P('udp', '10.0.10.5', '10.0.20.5', 53, 'permit', 'Another PC asks DNS')] },
  { id: 'dns', t: 'Websites by name fail', goal: 'Staff in 10.0.10.0/24 may browse with HTTPS and use the DNS server 10.0.20.5 over UDP. Nothing else.',
    rules: ['permit tcp 10.0.10.0 0.0.0.255 any eq 443'], hint: 'A browser needs an address before it can open a connection.',
    tests: [P('tcp', '10.0.10.5', '198.51.100.20', 443, 'permit', 'HTTPS'), P('udp', '10.0.10.5', '10.0.20.5', 53, 'permit', 'DNS query'), P('udp', '10.0.10.5', '8.8.8.8', 53, 'deny', 'DNS to an outside server'), P('tcp', '10.0.10.5', '10.0.20.5', 22, 'deny', 'SSH to the DNS server')] },
  { id: 'wild', t: 'A wildcard that is too wide', goal: 'Only the 16 admin PCs, 10.0.99.16 to 10.0.99.31, may use SSH to 10.0.20.0/24. No other access.',
    rules: ['permit tcp 10.0.99.0 0.0.0.255 10.0.20.0 0.0.0.255 eq 22'], hint: '16 addresses need four free bits. What is the wildcard mask?',
    tests: [P('tcp', '10.0.99.20', '10.0.20.9', 22, 'permit', 'Admin PC .20'), P('tcp', '10.0.99.31', '10.0.20.9', 22, 'permit', 'Admin PC .31'), P('tcp', '10.0.99.32', '10.0.20.9', 22, 'deny', 'PC .32, not an admin'), P('tcp', '10.0.99.8', '10.0.20.9', 22, 'deny', 'PC .8, not an admin'), P('tcp', '10.0.99.20', '10.0.20.9', 443, 'deny', 'Admin PC, HTTPS')] },
  { id: 'guest', t: 'Guests, from nothing', goal: 'Guests in 10.0.90.0/24 may use DNS at 10.0.20.5 over UDP and the Internet. They must not reach any 10.0.0.0/8 address.',
    rules: [], hint: 'Three rules: the exception, the block, then the general permit.',
    tests: [P('udp', '10.0.90.7', '10.0.20.5', 53, 'permit', 'DNS query'), P('tcp', '10.0.90.7', '10.0.20.9', 443, 'deny', 'Internal server'), P('tcp', '10.0.90.7', '10.200.1.1', 80, 'deny', 'Another internal network'), P('tcp', '10.0.90.7', '198.51.100.20', 443, 'permit', 'A public website'), P('icmp', '10.0.90.7', '10.0.20.5', 0, 'deny', 'Ping to the DNS server'), P('tcp', '192.168.5.5', '198.51.100.20', 443, 'deny', 'A forged source')] }];

export default {
  id: 'acl', title: 'ACL and firewall rules', from: 51, about: 'Five broken rule sets. Reorder, delete and write rules until every test packet gets the right answer.',
  mount(root) {
    const s = () => state().labs.acl || {};
    let k = 0, rules, err = '', tip = false, draft = '';
    const load = i => { k = i; rules = CASES[i].rules.map(parse); err = ''; tip = false; draft = ''; };
    load(0);
    const draw = () => {
      const c = CASES[k], res = c.tests.map(p => decide(p, rules)), ok = res.filter((r, i) => r.act === c.tests[i].want).length, solved = ok === c.tests.length;
      if (solved && !s()[c.id]) lab('acl', { [c.id]: 1, done: 1 });
      root.innerHTML = `<div class="tabs scroll" role="group" aria-label="Rule sets">${CASES.map((x, i) => `<button data-k="${i}" aria-pressed="${i === k}">${esc(x.t)}${s()[x.id] ? ' <span class="good">solved</span>' : ''}</button>`).join('')}</div>
        <section class="panel"><h2>${esc(c.t)}</h2><p>${esc(c.goal)}</p>${tip ? `<p class="small">${esc(c.hint)}</p>` : '<p><button class="btn ghost sm" id="tip">Show a hint</button></p>'}</section>
        <div class="split"><section class="panel"><h2>Rules</h2><ol class="rules">${rules.map((r, i) => { const by = shadowedBy(rules, i), hits = res.filter(x => x.i === i).length; return `<li><code><b>${(i + 1) * 10}</b> <i class="${r.act}">${r.act}</i>${esc(text(r).slice(r.act.length))}</code><span class="small">${by >= 0 ? `<span class="bad">Shadowed by rule ${(by + 1) * 10}</span>` : `${hits} match${hits === 1 ? '' : 'es'}`}</span><span class="row"><button class="btn ghost sm" data-up="${i}" ${i ? '' : 'disabled'} aria-label="Move rule ${(i + 1) * 10} up">Up</button><button class="btn ghost sm" data-dn="${i}" ${i < rules.length - 1 ? '' : 'disabled'} aria-label="Move rule ${(i + 1) * 10} down">Down</button><button class="btn ghost sm" data-rm="${i}" aria-label="Delete rule ${(i + 1) * 10}">Delete</button></span></li>`; }).join('')}<li><code class="soft"><b>End</b> <i class="deny">deny</i> ip any any</code><span class="small">Always there, never shown by the device</span></li></ol>
          <form id="add"><label class="field" for="nr">Add a rule at the end<input id="nr" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="permit tcp any host 10.0.20.9 eq 443" value="${esc(draft)}" aria-describedby="nerr"></label><p id="nerr" class="bad small" role="alert">${esc(err)}</p><p class="row"><button class="btn">Add rule</button><button type="button" class="btn ghost" id="rst">Start over</button></p></form></section>
        <section class="panel"><h2>${ok} of ${c.tests.length} packets correct</h2><div class="tests">${c.tests.map((p, i) => { const r = res[i], good = r.act === p.want; return `<div><p><b>${esc(p.note)}</b><br><span class="mono small">${p.proto} ${p.src} to ${p.dst}${p.port ? ':' + p.port : ''}</span></p><p class="${good ? 'good' : 'bad'}">${good ? 'Correct' : `Should be ${p.want === 'permit' ? 'permitted' : 'denied'}`}<br><span class="small">${r.act === 'permit' ? 'Permitted' : 'Denied'} by ${r.i < 0 ? 'the implicit deny' : 'rule ' + (r.i + 1) * 10}</span></p></div>`; }).join('')}</div>
          <div role="status">${solved ? `<p class="good"><b>Solved with ${rules.length} rule${rules.length === 1 ? '' : 's'}.</b></p>` : ''}</div>${solved ? `<p class="row"><button class="btn" id="nx">${k < CASES.length - 1 ? 'Open next rule set' : 'Back to first rule set'}</button></p>` : ''}</section></div>`;
      const move = (i, d) => { [rules[i], rules[i + d]] = [rules[i + d], rules[i]]; draw(); const t = $(d < 0 ? `[data-up="${i + d}"]` : `[data-dn="${i + d}"]`); (t && !t.disabled ? t : $(d < 0 ? `[data-dn="${i + d}"]` : `[data-up="${i + d}"]`)).focus(); };
      $$('[data-k]').forEach(b => b.onclick = () => { load(+b.dataset.k); draw(); $(`[data-k="${k}"]`).focus(); });
      $$('[data-up]').forEach(b => b.onclick = () => move(+b.dataset.up, -1));
      $$('[data-dn]').forEach(b => b.onclick = () => move(+b.dataset.dn, 1));
      $$('[data-rm]').forEach(b => b.onclick = () => { rules.splice(+b.dataset.rm, 1); draw(); $('#nr').focus(); });
      $('#nr').oninput = e => { draft = e.target.value; if (err) { err = ''; $('#nerr').textContent = ''; } };
      $('#add').onsubmit = e => { e.preventDefault(); const r = parse(draft); if (r.error) err = r.error; else { rules.push(r); draft = ''; err = ''; } draw(); $('#nr').focus(); };
      $('#rst').onclick = () => { load(k); draw(); };
      if ($('#tip')) $('#tip').onclick = () => { tip = true; draw(); };
      if (solved) $('#nx').onclick = () => { load((k + 1) % CASES.length); draw(); scrollTo(0, 0); };
    };
    draw();
  }
};
