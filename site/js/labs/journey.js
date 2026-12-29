// Packet journey: step one packet across four links and watch what each device rewrites.
import { esc, $ } from '../ui.js';
import { lab } from '../store.js';

const M = { pc: '3C:5A:B4:11:22:33', r1in: '00:1B:54:AA:00:01', r1out: '00:1B:54:AA:00:02', ispin: '00:2A:6A:0C:10:01', ispout: '00:2A:6A:0C:10:02', srv: '52:54:00:7E:01:10' };
const nodes = [['Laptop', '192.168.1.20'], ['Switch', 'Layer 2'], ['Home router', '192.168.1.1 | 198.51.100.7'], ['Provider router', '198.51.100.1'], ['Server', '203.0.113.10']];
function trip(nat) {
  const out = { ds: M.pc, dd: M.r1in, s: '192.168.1.20', d: '203.0.113.10', ttl: 64, sp: 51514, dp: 443 };
  const src = nat ? { s: '198.51.100.7', sp: 40211 } : {};
  const back = { ds: M.srv, dd: M.ispout, s: '203.0.113.10', d: nat ? '198.51.100.7' : '192.168.1.20', ttl: 64, sp: 443, dp: nat ? 40211 : 51514 };
  return [
    [0, out, 'The laptop builds the packet', 'The server is not in 192.168.1.0/24, so the frame is addressed to the gateway. The packet inside is addressed to the server.'],
    [1, out, 'The switch reads the destination MAC', 'It finds the router in its MAC table and forwards the frame out of one port. Nothing in the frame changes.'],
    [2, { ...out, ds: M.r1out, dd: M.ispin, ttl: 63, ...src }, 'The home router builds a new frame', nat ? 'It removes the old frame, lowers the TTL and looks up the route. NAT replaces the private source address and port, and the router records the pair so that it can undo this later.' : 'It removes the old frame, lowers the TTL and looks up the route. With NAT off, the private source address leaves unchanged, so the server could never answer over the real Internet.'],
    [3, { ...out, ds: M.ispout, dd: M.srv, ttl: 62, ...src }, 'The provider router does the same', 'New source and destination MAC, TTL minus one. The IP addresses and ports are untouched.'],
    [4, { ...out, ds: M.ispout, dd: M.srv, ttl: 62, ...src }, 'The server unwraps it', 'Ethernet, then IP, then TCP. Port 443 tells it which program gets the data.'],
    [3, back, 'The reply starts back', nat ? 'Source and destination have swapped. The server only knows the public address.' : 'The reply is addressed to 192.168.1.20. On the real Internet the provider would drop it, because private ranges are not routed.'],
    ...(nat ? [[2, { ...back, ds: M.r1in, dd: M.pc, ttl: 62, d: '192.168.1.20', dp: 51514 }, 'The home router reverses the translation', 'It finds port 40211 in its table and restores 192.168.1.20 and port 51514.'],
    [0, { ...back, ds: M.r1in, dd: M.pc, ttl: 62, d: '192.168.1.20', dp: 51514 }, 'The laptop receives the reply', 'The server answered a public address, but the laptop sees only its own. NAT is invisible to both ends.']] : [])
  ];
}
const F = [['Ethernet', [['ds', 'Source MAC'], ['dd', 'Destination MAC']]], ['IPv4', [['s', 'Source IP'], ['d', 'Destination IP'], ['ttl', 'TTL']]], ['TCP', [['sp', 'Source port'], ['dp', 'Destination port']]]];

export default {
  id: 'journey', title: 'Packet journey', from: 1, about: 'Follow one packet from a laptop to a server and back. See which header fields each device rewrites.',
  mount(root) {
    let i = 0, nat = true, hide = false, open = false;
    const draw = () => {
      const T = trip(nat); i = Math.min(i, T.length - 1);
      const [at, h, title, text] = T[i], prev = i ? T[i - 1][1] : h, changed = F.flatMap(f => f[1]).filter(([k]) => h[k] !== prev[k]).map(x => x[0]);
      const ask = hide && !open && changed.length;
      root.innerHTML = `<div class="path">${nodes.map(([a, b], n) => `<div class="${n === at ? 'on' : ''}" ${n === at ? 'aria-current="step"' : ''}><b>${a}</b><span class="mono">${b}</span></div>`).join('')}</div>
        <section class="panel"><div class="qhead"><span>Step ${i + 1} of ${T.length}</span></div><h2>${title}</h2><p>${text}</p>
        <div class="nest">${F.map(([n, fs]) => `<div><h3>${n}</h3>${fs.map(([k, l]) => { const c = changed.includes(k); return `<p class="${c && !ask ? 'chg' : ''}"><span>${l}</span><b class="mono">${ask && c ? '?' : esc(h[k])}</b>${c && !ask ? `<em>was ${esc(prev[k])}</em>` : ''}</p>`; }).join('')}`).join('')}<div class="pay"><h3>Data</h3><p>GET /</p></div></div></div></div></div>
        <p class="small" role="status">${ask ? `${changed.length} field${changed.length > 1 ? 's' : ''} changed. Work out the new values, then reveal.` : i ? changed.length ? `${changed.length} field${changed.length > 1 ? 's' : ''} changed at this step.` : 'Nothing changed at this step.' : ''}</p>
        <p class="row"><button class="btn ghost" id="b" ${i ? '' : 'disabled'}>Back</button><button class="btn" id="n">${ask ? 'Reveal values' : i === T.length - 1 ? 'Start again' : 'Next step'}</button>
        <label class="inline"><input type="checkbox" id="nat" ${nat ? 'checked' : ''}> NAT on the home router</label><label class="inline"><input type="checkbox" id="hd" ${hide ? 'checked' : ''}> Make me predict changes</label></p></section>`;
      $('#b').onclick = () => { i--; open = false; draw(); };
      $('#n').onclick = () => { if (ask) open = true; else { open = false; if (i === T.length - 1) { i = 0; lab('journey', { done: 1 }); } else i++; if (i === T.length - 1) lab('journey', { done: 1 }); } draw(); $('#n').focus(); };
      $('#nat').onchange = e => { nat = e.target.checked; i = 0; draw(); };
      $('#hd').onchange = e => { hide = e.target.checked; draw(); };
    };
    draw();
  }
};
