// DNS lab: walk a lookup from cache to authoritative server, with failures to diagnose.
import { esc, $, ladder } from '../ui.js';
import { lab } from '../store.js';

const names = { 'www.example.com': { tld: 'com', zone: 'example.com', a: '192.0.2.80', ttl: 300 }, 'mail.example.org': { tld: 'org', zone: 'example.org', a: '198.51.100.25', ttl: 3600 }, 'shop.example.net': { tld: 'net', zone: 'example.net', a: '203.0.113.10', ttl: 60 }, 'nope.example.com': { tld: 'com', zone: 'example.com', a: null, ttl: 900 } };
const who = ['Laptop', 'Resolver', 'Root', 'TLD', 'Authoritative'];

export default {
  id: 'dns', title: 'DNS resolution', from: 31, about: 'Step through a full lookup, repeat it from cache, change a record too early and poison a resolver.',
  mount(root) {
    let name = 'www.example.com', cache = {}, clock = 0, i = 0, steps = [], poison = false, moved = false;
    const real = n => moved && n === 'www.example.com' ? '192.0.2.99' : names[n].a;
    const plan = () => {
      const z = names[name], c = cache[name], hit = c && c.exp > clock, d = [];
      const add = (from, to, text, ms, why, fx) => d.push({ from, to, text, ms, why, fx });
      add('Laptop', 'Resolver', `A record for ${name}?`, 0, 'The laptop asks one server and expects a finished answer. This is a recursive query.');
      if (!hit) {
        const tld = cache['.' + z.tld]?.exp > clock, ns = cache['ns ' + z.zone]?.exp > clock;
        if (!ns) {
          if (!tld) { add('Resolver', 'Root', name + '?', 20, 'Nothing is cached, so the resolver starts at the top. These are iterative queries.'); add('Root', 'Resolver', `ask the .${z.tld} servers`, 20, 'The root does not know the address. It refers the resolver to the next level.', () => cache['.' + z.tld] = { v: 'name servers', exp: clock + 172800 }); }
          add('Resolver', 'TLD', name + '?', 25, `The resolver asks a .${z.tld} server.`); add('TLD', 'Resolver', `ask ns1.${z.zone}`, 25, 'The TLD server knows who is responsible for the domain, but not the host.', () => cache['ns ' + z.zone] = { v: 'ns1.' + z.zone, exp: clock + 86400 });
        }
        add('Resolver', 'Authoritative', name + '?', 30, 'The authoritative server holds the actual zone.');
        if (poison && z.a) add('Authoritative', 'Resolver', `**forged:** ${name} is 203.0.113.66`, 5, 'An attacker\'s forged reply arrives before the real one, with a guessed transaction ID and port. The resolver believes it and caches it.', () => cache[name] = { v: '203.0.113.66', exp: clock + 86400, bad: 1 });
        else add('Authoritative', 'Resolver', real(name) ? `${name} is ${real(name)}, TTL ${z.ttl}` : 'NXDOMAIN', 30, real(name) ? 'The final answer, with a TTL that says how long it may be cached.' : 'The name does not exist. This answer is cached too, for a shorter time.', () => cache[name] = { v: real(name) || 'NXDOMAIN', exp: clock + z.ttl });
      }
      d.push({ from: 'Resolver', to: 'Laptop', get text() { return cache[name]?.v || ''; }, ms: 2, why: hit ? 'The answer was in the cache, so no other server was asked.' : 'The resolver passes on the answer and keeps a copy.' });
      return d;
    };
    const draw = () => {
      const past = steps.slice(0, i), last = past.at(-1), ms = past.reduce((s, x) => s + x.ms, 0), end = steps.length && i === steps.length;
      root.innerHTML = `<p class="row end"><label class="field">Name<select id="nm">${Object.keys(names).map(n => `<option ${n === name ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <button class="btn" id="step">${!steps.length || end ? 'Look up name' : 'Next message'}</button></p>
        <section class="panel">${past.length ? ladder(who, past.map(s => ({ ...s, text: s.text, cls: /forged/.test(s.text) ? 'lost' : '' }))) : '<p>Press Look up name to send the first query.</p>'}
        <div role="status">${last ? `<p>${esc(last.why)}</p>` : ''}${end ? `<p class="${cache[name]?.bad ? 'bad' : 'good'}"><b>${cache[name]?.bad ? 'The laptop will now connect to the attacker.' : `Finished in about ${ms} ms, ${past.length} messages.`}</b> ${cache[name]?.bad ? 'DNSSEC would have exposed the forged record, because its signature would not match.' : past.length === 2 ? 'Compare this with the first lookup.' : 'Look the same name up again to see the cache at work.'}</p>` : ''}</div></section>
        <section class="panel"><h2>Resolver cache</h2>${Object.keys(cache).length ? `<div class="scroll"><table><thead><tr><th>Name</th><th>Answer</th><th>TTL left</th></tr></thead><tbody>${Object.entries(cache).map(([k, c]) => `<tr><td>${esc(k)}</td><td class="mono ${c.bad ? 'bad' : ''}">${esc(c.v)}</td><td>${c.exp > clock ? c.exp - clock + ' s' : 'expired'}</td></tr>`).join('')}</tbody></table></div>` : '<p>Empty.</p>'}
        <p class="row"><button class="btn ghost" id="wait">Let 5 minutes pass</button><button class="btn ghost" id="clr">Flush cache</button></p>
        <p class="row"><label class="inline"><input type="checkbox" id="mv" ${moved ? 'checked' : ''}> The owner moves www.example.com to 192.0.2.99</label><label class="inline"><input type="checkbox" id="ps" ${poison ? 'checked' : ''}> An attacker forges replies</label></p>
        <p class="small">Try this: look up www.example.com, move it, then look it up again. Users keep reaching the old address until the TTL runs out.</p></section>`;
      $('#nm').onchange = e => { name = e.target.value; steps = []; i = 0; draw(); };
      $('#step').onclick = () => { if (!steps.length || end) { steps = plan(); i = 0; } steps[i].fx?.(); i++; if (i === steps.length) lab('dns', { done: 1 }); draw(); $('#step').focus({ preventScroll: true }); };
      const clean = () => { steps = []; i = 0; draw(); };
      $('#wait').onclick = () => { clock += 300; clean(); }; $('#clr').onclick = () => { cache = {}; clean(); };
      $('#mv').onchange = e => { moved = e.target.checked; clean(); }; $('#ps').onchange = e => { poison = e.target.checked; clean(); };
    };
    draw();
  }
};
