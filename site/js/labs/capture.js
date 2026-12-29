// Packet capture lab: a small analyser with working display filters over generated captures.
import { esc, $, $$ } from '../ui.js';
import { state, lab } from '../store.js';
import { build, compile, hexRows, hexDump, pcap } from '../packets.js';

const PC = ['3C:5A:B4:11:22:33', '192.168.1.20'], GW = ['00:1B:54:AA:00:01', '192.168.1.1'], BAD = ['A4:5E:60:00:00:0D', '192.168.1.66'], ALL = 'FF:FF:FF:FF:FF:FF';
const WEB = '203.0.113.10';
const up = (at, o) => ({ at, sm: PC[0], dm: GW[0], s: PC[1], ...o });
const down = (at, o) => ({ at, sm: GW[0], dm: PC[0], d: PC[1], ttl: 54, ...o });
function flow(srv, dp, sp) {
  const ci = 0x1a2b3c00, si = 0x5e6f7000;
  return { c: (at, f, seq, ack, o = {}) => up(at, { t: 'tcp', d: srv, sp, dp, f, seq, ack, isn: ci, pisn: si, ...o }), s: (at, f, seq, ack, o = {}) => down(at, { t: 'tcp', s: srv, sp: dp, dp: sp, f, seq, ack, isn: si, pisn: ci, ...o }) };
}
const q = (at, name, id) => up(at, { t: 'dns', d: GW[1], sp: 53211, dp: 53, name, id });
const a = (at, name, id, ans, nx) => down(at, { t: 'dns', s: GW[1], sp: 53, dp: 53211, name, id, ans: ans || '0.0.0.0', nx, ttl: 64 });

const caps = {
  web: () => { const f = flow(WEB, 443, 51514); return {
    title: 'Normal web visit', brief: 'A user opens shop.example. Learn what healthy traffic looks like before you hunt for problems.',
    p: [up(0, { t: 'arp', op: 1, dm: ALL, d: GW[1] }), down(0.0008, { t: 'arp', op: 2, s: GW[1] }), q(0.001, 'shop.example', 0x4c21), a(0.022, 'shop.example', 0x4c21, WEB),
      f.c(0.023, 'SYN', 0), f.s(0.063, 'SYN,ACK', 0, 1), f.c(0.063, 'ACK', 1, 1), f.c(0.065, 'PSH,ACK', 1, 1, { app: 'TLS', note: 'Client Hello (SNI=shop.example)', len: 517 }), f.s(0.105, 'ACK', 1, 518), f.s(0.108, 'PSH,ACK', 1, 518, { app: 'TLS', note: 'Server Hello, encrypted extensions', len: 1460 }),
      f.c(0.109, 'ACK', 518, 1461), f.c(0.112, 'PSH,ACK', 518, 1461, { app: 'TLS', note: 'Application Data', len: 310 }), f.s(0.468, 'PSH,ACK', 1461, 828, { app: 'TLS', note: 'Application Data', len: 1460 }), f.c(0.469, 'ACK', 828, 2921), f.c(0.902, 'FIN,ACK', 828, 2921), f.s(0.942, 'FIN,ACK', 2921, 829), f.c(0.942, 'ACK', 829, 2922)],
    ask: [['What is the network round-trip time? Use SYN and SYN-ACK.', ['40 ms', '21 ms', '356 ms', '942 ms'], 0, 'SYN at 0.023, SYN-ACK at 0.063. The operating system answers, so this is almost pure network time.'],
      ['Which stage was the slowest?', ['The server preparing its answer', 'The DNS lookup', 'The TCP handshake', 'The ARP exchange'], 0, 'The encrypted request left at 0.112 and the answer came at 0.468: 356 ms, of which only 40 ms is the path.'],
      ['Which packet reveals the site name although the session is encrypted?', ['The Client Hello', 'The SYN', 'The first Application Data', 'The FIN'], 0, 'Server Name Indication is sent before encryption begins.']] }; },
  scan: () => { const ports = [21, 22, 23, 25, 80, 110, 139, 443, 445, 3389], open = [22, 443], p = []; let t = 0;
    ports.forEach((dp, i) => { const b = { sm: BAD[0], s: BAD[1], dm: PC[0], d: PC[1], t: 'tcp', sp: 40112, dp, isn: 0x20000000, pisn: 0x30000000 }, r = { sm: PC[0], s: PC[1], dm: BAD[0], d: BAD[1], t: 'tcp', sp: dp, dp: 40112, isn: 0x30000000, pisn: 0x20000000, ttl: 128 };
      t += 0.002; p.push({ at: t, ...b, f: 'SYN', seq: 0, win: 1024 }); if (dp === 3389) return; t += 0.0004;
      if (open.includes(dp)) { p.push({ at: t, ...r, f: 'SYN,ACK', seq: 0, ack: 1 }); t += 0.0003; p.push({ at: t, ...b, f: 'RST', seq: 1, win: 0 }); } else p.push({ at: t, ...r, f: 'RST,ACK', seq: 0, ack: 1, win: 0 }); });
    return { title: 'Port scan', brief: 'An alert says 192.168.1.66 is contacting one PC on many ports. Decide what it found.', p,
      ask: [['Which ports are open on 192.168.1.20?', ['22 and 443', '80 and 443', '22, 443 and 3389', 'All ten ports'], 0, 'Only 22 and 443 return SYN, ACK. Try the filter tcp.flags.syn==1 && tcp.flags.ack==1.'],
        ['What is the state of port 3389?', ['Filtered', 'Closed', 'Open', 'Unknown to TCP'], 0, 'The SYN gets no answer at all, so a firewall is dropping it. A closed port answers with RST.'],
        ['Why does the scanner send RST after a SYN-ACK?', ['To avoid completing the connection', 'To report an error in the packet', 'To raise the port number', 'To encrypt the session'], 0, 'This is a half-open or SYN scan. Many applications log only completed connections.']] }; },
  arp: () => { const f = flow(WEB, 80, 51600), via = x => ({ ...x, dm: BAD[0] }), p = [up(0, { t: 'arp', op: 1, dm: ALL, d: GW[1] }), down(0.001, { t: 'arp', op: 2, s: GW[1] })];
    [2, 4, 6].forEach(t => p.push({ at: t, t: 'arp', op: 2, sm: BAD[0], dm: PC[0], s: GW[1], d: PC[1] }));
    p.push(via(f.c(6.5, 'SYN', 0)), { ...f.s(6.542, 'SYN,ACK', 0, 1), sm: BAD[0], ttl: 53 }, via(f.c(6.542, 'ACK', 1, 1)), via(f.c(6.544, 'PSH,ACK', 1, 1, { app: 'HTTP', data: 'POST /login HTTP/1.1\r\nHost: intranet.example\r\n\r\nuser=asha&pass=Spring2026', note: 'POST /login HTTP/1.1' })), { at: 8, t: 'arp', op: 2, sm: BAD[0], dm: PC[0], s: GW[1], d: PC[1] });
    return { title: 'Odd ARP traffic', brief: 'Users on one floor report that the intranet feels different. Find out who is in the middle.', p,
      ask: [['Which MAC address belongs to the attacker?', ['A4:5E:60:00:00:0D', '00:1B:54:AA:00:01', '3C:5A:B4:11:22:33', 'FF:FF:FF:FF:FF:FF'], 0, 'It repeats "192.168.1.1 is at A4:5E:60:00:00:0D" without being asked, and contradicts the first reply.'],
        ['What did the attacker obtain?', ['A user name and password', 'The gateway\'s private key', 'The switch configuration', 'Nothing, the login was encrypted'], 0, 'The login form used plain HTTP. Open the POST packet and read the bytes.'],
        ['Which control would have stopped this at the switch?', ['Dynamic ARP Inspection', 'Spanning tree', 'A longer password', 'A larger subnet'], 0, 'DAI compares ARP replies with the DHCP snooping table and drops false ones.']] }; },
  slow: () => { const f = flow('198.51.100.25', 443, 51720), p = [f.c(0, 'SYN', 0), f.s(0.08, 'SYN,ACK', 0, 1), f.c(0.08, 'ACK', 1, 1), f.c(0.083, 'PSH,ACK', 1, 1, { app: 'TLS', note: 'Client Hello (SNI=files.example)', len: 517 }), f.s(0.164, 'ACK', 1, 518), f.c(0.3, 'ACK', 518, 1, { len: 1460 }), down(0.341, { t: 'icmp', type: 3, code: 4, mtu: 1400, s: '198.51.100.1', ttl: 63 }), f.c(0.342, 'ACK', 518, 1, { len: 1360, tag: 'TCP Retransmission' }), f.s(0.424, 'ACK', 1, 1878), f.c(0.425, 'ACK', 1878, 1, { len: 1360 }), f.c(0.426, 'ACK', 3238, 1, { len: 1360 }), f.c(0.427, 'ACK', 4598, 1, { len: 1360 }), f.c(0.428, 'ACK', 5958, 1, { len: 1360 }), f.s(0.507, 'ACK', 1, 3238), f.s(0.508, 'ACK', 1, 3238, { tag: 'TCP Dup ACK' }), f.s(0.509, 'ACK', 1, 3238, { tag: 'TCP Dup ACK' }), f.s(0.51, 'ACK', 1, 3238, { tag: 'TCP Dup ACK' }), f.c(0.511, 'ACK', 3238, 1, { len: 1360, tag: 'TCP Retransmission' }), f.s(0.592, 'ACK', 1, 7318, { win: 0 }), f.s(2.8, 'ACK', 1, 7318, { win: 64240 })];
    return { title: 'Slow upload', brief: 'An upload over a VPN is slow. Three different problems are hidden here. Find each one.', p,
      ask: [['What does packet 7 tell the sender?', ['Use smaller packets, at most 1400 bytes', 'The destination port is closed', 'The TTL reached zero', 'The server is overloaded'], 0, 'ICMP type 3 code 4 is path MTU discovery at work. Blocking ICMP would have hidden this message.'],
        ['Which event caused the three duplicate ACKs?', ['The segment starting at 3238 was lost', 'The server ran out of memory', 'The client closed the connection', 'The DNS answer was too large'], 0, 'The server keeps asking for byte 3238 while later segments arrive. The client then resends it.'],
        ['What caused the pause of more than two seconds at the end?', ['The server announced a zero window', 'The path lost every packet', 'The client\'s cable was unplugged', 'A new TLS handshake'], 0, 'Win=0 tells the sender to stop. The receiving application was not keeping up, so this delay belongs to the host.']] }; }
};
const cls = p => p.tag || (p.win === 0 && !p.f?.includes('RST')) || p.t === 'icmp' ? 'warnrow' : '';

export default {
  id: 'capture', title: 'Packet capture', from: 28, about: 'Read real packet bytes with Wireshark-style filters. Diagnose a scan, a spoofed gateway and a slow upload.',
  mount(root) {
    let key = 'web', cap, ps, sel = 0, filt = '', lay = null, qi = 0, right = 0;
    const load = k => { key = k; cap = caps[k](); ps = cap.p.map(build); sel = 0; filt = ''; lay = null; qi = right = 0; shell(); };
    const shell = () => {
      root.innerHTML = `<p class="row end"><label class="field">Capture<select id="cp">${Object.entries(caps).map(([k, f]) => `<option value="${k}" ${k === key ? 'selected' : ''}>${f().title}</option>`).join('')}</select></label>
        <label class="field grow">Display filter<input id="fl" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="tcp.flags.syn==1"></label></p>
        <p id="ferr" class="small" role="status"></p><p>${esc(cap.brief)}</p>
        <div class="split"><section class="panel flush"><div class="scroll tall"><table class="pkts"><thead><tr><th>No.</th><th>Time</th><th>Source</th><th>Destination</th><th>Protocol</th><th>Info</th></tr></thead><tbody></tbody></table></div></section>
        <section class="panel" id="det" aria-label="Packet details"></section></div>
        <section class="panel" id="qa"></section>
        <p class="row"><button class="btn ghost" id="save">${window.claude ? 'Save hex dump for Wireshark' : 'Save pcap file'}</button><span class="small" id="svmsg" role="status">${window.claude ? 'In Wireshark, open it with File, Import from Hex Dump, encapsulation Ethernet.' : ''}</span></p>`;
      $('#cp').onchange = e => { load(e.target.value); $('#cp').focus(); };
      $('#fl').oninput = e => { filt = e.target.value; rows(); };
      $('#save').onclick = save;
      rows(); det(); qa();
    };
    const rows = () => {
      let f; const er = $('#ferr');
      try { f = compile(filt.trim()); er.className = 'small'; } catch (x) { er.className = 'small bad'; er.textContent = x.message; return; }
      const vis = ps.map((p, i) => [p, i]).filter(([p]) => f(p));
      er.textContent = filt ? `${vis.length} of ${ps.length} packets shown.` : `${ps.length} packets. Try dns, tcp.port==443, ip.src==192.168.1.20 or !arp. Combine with && and ||.`;
      $('.pkts tbody').innerHTML = vis.map(([p, i]) => `<tr data-i="${i}" tabindex="${i === sel ? 0 : -1}" aria-selected="${i === sel}" class="${cls(p)}"><td>${i + 1}</td><td>${p.at.toFixed(3)}</td><td>${p.t === 'arp' ? p.sm : p.s}</td><td>${p.t === 'arp' ? (/^FF/.test(p.dm) ? 'Broadcast' : p.dm) : p.d}</td><td>${p.proto}</td><td>${esc(p.info)}</td></tr>`).join('') || '<tr><td colspan="6">No packet matches this filter.</td></tr>';
      const tr = $$('.pkts tbody tr[data-i]');
      if (tr.length && !tr.some(r => +r.dataset.i === sel)) tr[0].tabIndex = 0;
      const go = (r, focus) => { sel = +r.dataset.i; lay = null; tr.forEach(x => { x.setAttribute('aria-selected', x === r); x.tabIndex = x === r ? 0 : -1; }); if (focus) r.focus(); det(); };
      tr.forEach((r, n) => { r.onclick = () => go(r); r.onkeydown = e => { const t = { ArrowDown: tr[n + 1], ArrowUp: tr[n - 1], Enter: r, ' ': r }[e.key]; if (t) { e.preventDefault(); go(t, true); } }; });
    };
    const det = () => {
      const p = ps[sel], [s, e] = lay != null ? p.L[lay][2] : [-1, -1];
      $('#det').innerHTML = `<h2>Packet ${sel + 1}</h2>${p.L.map((l, i) => `<details class="layer" data-l="${i}" ${lay === i || (lay == null && i === p.L.length - 1) ? 'open' : ''}><summary>${esc(l[0])}</summary><ul>${l[1].map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>`).join('')}
        <pre class="hex" tabindex="0" aria-label="Packet bytes">${hexRows(p.bytes).map((r, y) => `<span class="off">${r.off}</span>  ${r.b.map((b, x) => { const n = y * 16 + x, h = b.toString(16).padStart(2, '0'); return n >= s && n < e ? `<mark>${h}</mark>` : h; }).join(' ').padEnd(47)}  ${r.b.map(b => b > 32 && b < 127 ? esc(String.fromCharCode(b)) : '.').join('')}`).join('\n')}</pre>
        <p class="small">Choose a layer to mark its bytes.</p>`;
      $$('.layer summary').forEach((x, i) => x.onclick = ev => { ev.preventDefault(); lay = lay === i ? null : i; det(); $$('.layer summary')[i].focus(); });
    };
    const qa = (msg = '') => {
      const Q = cap.ask[qi], el = $('#qa');
      if (!Q) { lab('capture', { done: 1, [key]: Math.max(right, state().labs.capture?.[key] || 0) }); el.innerHTML = `<div role="status">${msg}</div><p><b>${right} of ${cap.ask.length} right.</b> ${right === cap.ask.length ? 'Pick another capture.' : 'Look through the packets again, then retry.'}</p><p class="row"><button class="btn ghost" id="re">Retry questions</button></p>`; $('#re').onclick = () => { qi = right = 0; qa(); }; return; }
      const ord = Q[1].map((x, i) => [x, i]).sort((x, y) => x[0] < y[0] ? -1 : 1);
      el.innerHTML = `<div role="status">${msg}</div><h2>${esc(Q[0])}</h2><div class="row">${ord.map(([x, i]) => `<button class="btn ghost" data-a="${i}">${esc(x)}</button>`).join('')}</div>`;
      $$('[data-a]', el).forEach(b => b.onclick = () => { const ok = +b.dataset.a === Q[2]; if (ok) right++; qi++; qa(`<p class="${ok ? 'good' : 'bad'}"><b>${ok ? 'Correct.' : `It is: ${esc(Q[1][Q[2]])}.`}</b> ${esc(Q[3])}</p>`); });
    };
    const save = async () => {
      const m = $('#svmsg'), name = 'packet-shield-' + key;
      if (!window.claude) { const u = URL.createObjectURL(new Blob([pcap(ps)])), l = Object.assign(document.createElement('a'), { href: u, download: name + '.pcap' }); l.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); m.textContent = 'Saved. Open it in Wireshark.'; return; }
      try { const d = await window.claude.use('downloads'); if (!d) throw 0; await d.save({ filename: name + '.txt', data: hexDump(ps) }); m.textContent = 'Saved. In Wireshark: File, Import from Hex Dump, encapsulation Ethernet.'; }
      catch (e) { m.textContent = e?.code === 'declined' ? 'Nothing was saved.' : 'This view cannot save files. Open the page in a browser on your computer.'; }
    };
    load('web');
  }
};
