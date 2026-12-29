// Troubleshooting tickets: a simulated command line on real-looking devices. Diagnose with as few commands as you can.
import { esc, $, $$ } from '../ui.js';
import { state, lab } from '../store.js';

const ipcfg = (ip, mask, gw, dns, extra = '') => `Ethernet adapter Ethernet0:\n   IPv4 Address. . . . . : ${ip}\n   Subnet Mask . . . . . : ${mask}\n   Default Gateway . . . : ${gw}\n   DNS Servers . . . . . : ${dns}${extra}`;
const ok = (ip, ms, ttl = 128) => `Pinging ${ip} with 32 bytes of data:\nReply from ${ip}: bytes=32 time=${ms}ms TTL=${ttl}\nReply from ${ip}: bytes=32 time=${ms}ms TTL=${ttl}\nLost = 0 (0% loss)`;
const lost = ip => `Pinging ${ip} with 32 bytes of data:\nRequest timed out.\nRequest timed out.\nLost = 2 (100% loss)`;
const unreach = (ip, me) => `Pinging ${ip} with 32 bytes of data:\nReply from ${me}: Destination host unreachable.\nReply from ${me}: Destination host unreachable.`;
const vlans = r => `VLAN Name        Status    Ports\n${r}`;
const T = [
  { id: 'duplex', t: 'Slow file copies', who: 'Finance, one PC', say: 'Copies to the file server crawl at under 1 MB/s. My neighbour has no trouble. Ping looks fine.',
    pc: { ipconfig: ipcfg('10.10.10.31', '255.255.255.0', '10.10.10.1', '10.10.20.5'), 'ping 10.10.20.10': ok('10.10.20.10', 2), 'show nic': 'Speed & Duplex setting: 100 Mbps Full Duplex (fixed by administrator)' },
    sw: { 'show interfaces gi1/0/7': 'GigabitEthernet1/0/7 is up, line protocol is up\n  Half-duplex, 100Mb/s, media type is 10/100/1000BaseTX\n     0 input errors, 0 CRC, 0 frame, 0 overrun\n     1874 output errors, 0 collisions, 1 interface resets\n     0 babbles, 1874 late collision, 0 deferred', 'show vlan brief': vlans('10   FINANCE     active    Gi1/0/5, Gi1/0/6, Gi1/0/7') },
    port: 'gi1/0/7', cause: 'Duplex mismatch on Gi1/0/7', wrong: ['Faulty network cable', 'File server is overloaded', 'Port is in the wrong VLAN'], key: '1874 late collision',
    why: 'The PC is fixed at 100 full, so it does not negotiate. The switch falls back to half duplex. Late collisions with no CRC errors prove it. Set both ends to auto.' },
  { id: 'vlan', t: 'New desk, no network', who: 'Sales, moved yesterday', say: 'I moved desks and nothing works. The light on the socket is green.',
    pc: { ipconfig: ipcfg('169.254.18.7', '255.255.0.0', '(none)', '(none)'), 'ipconfig /renew': 'An error occurred while renewing interface Ethernet0:\nunable to contact your DHCP server. Request has timed out.', 'ping 10.10.30.1': 'PING: transmit failed. General failure.' },
    sw: { 'show vlan brief': vlans('1    default     active    Gi1/0/12\n30   SALES       active    Gi1/0/8, Gi1/0/9, Gi1/0/10, Gi1/0/11'), 'show interfaces gi1/0/12': 'GigabitEthernet1/0/12 is up, line protocol is up\n  Full-duplex, 1000Mb/s\n     0 input errors, 0 CRC, 0 frame, 0 overrun\n     0 output errors, 0 late collision', 'show mac address-table': 'Vlan    Mac Address       Type        Ports\n   1    3c5a.b411.2233    DYNAMIC     Gi1/0/12' },
    port: 'gi1/0/12', cause: 'Port Gi1/0/12 is in VLAN 1, not VLAN 30', wrong: ['DHCP server is switched off', 'Broken wall socket', 'Wrong DNS server on the PC'], key: '1    default     active    Gi1/0/12',
    why: '169.254 means no DHCP answer. The link is clean, but the port sits in VLAN 1, so the request never reaches the Sales network. Other Sales users work, so the DHCP server is fine.' },
  { id: 'mask', t: 'Internet works, servers do not', who: 'Staff PC with a static address', say: 'Websites are fine. The file server at 10.20.19.70 is down. Please restart it.',
    pc: { ipconfig: ipcfg('10.20.18.40', '255.255.254.0', '10.20.18.1', '10.20.18.1'), 'ping 10.20.19.70': unreach('10.20.19.70', '10.20.18.40'), 'ping 10.20.18.1': ok('10.20.18.1', 1, 255), 'ping 8.8.8.8': ok('8.8.8.8', 14, 116), 'arp -a': 'Internet Address      Physical Address      Type\n10.20.18.1            00-1b-54-aa-00-01     dynamic\n10.20.19.70           (incomplete)' },
    sw: { 'show interfaces gi1/0/3': 'GigabitEthernet1/0/3 is up, line protocol is up\n  Full-duplex, 1000Mb/s\n     0 input errors, 0 CRC', 'show ip interface brief': 'Interface   IP-Address     Status  Protocol\nVlan18      10.20.18.1     up      up\nVlan19      10.20.19.65    up      up' },
    port: 'gi1/0/3', cause: 'Subnet mask on the PC is too short', wrong: ['File server is down', 'Default gateway is wrong', 'A firewall blocks the file server'], key: '255.255.254.0',
    why: 'With /23, the PC believes 10.20.19.70 is local and sends ARP for it. "Host unreachable" from its own address and the incomplete ARP entry confirm this. The mask should be 255.255.255.0.' },
  { id: 'dns', t: 'The Internet is down', who: 'Reception', say: 'No website opens. Everyone else is working.',
    pc: { ipconfig: ipcfg('10.10.40.15', '255.255.255.0', '10.10.40.1', '10.10.20.50'), 'ping 10.10.40.1': ok('10.10.40.1', 1, 255), 'ping 8.8.8.8': ok('8.8.8.8', 13, 116), 'ping example.com': 'Ping request could not find host example.com. Please check the name and try again.', 'nslookup example.com': 'DNS request timed out.\n    timeout was 2 seconds.\nServer:  UnKnown\nAddress:  10.10.20.50', 'nslookup example.com 10.10.20.5': 'Server:  dns1.corp.example\nAddress:  10.10.20.5\n\nName:    example.com\nAddress:  192.0.2.80' },
    sw: { 'show interfaces gi1/0/20': 'GigabitEthernet1/0/20 is up, line protocol is up\n  Full-duplex, 1000Mb/s\n     0 input errors, 0 CRC' },
    port: 'gi1/0/20', cause: 'Wrong DNS server address on the PC', wrong: ['Internet link is down', 'Default gateway is unreachable', 'Company DNS server has failed'], key: '10.10.20.50',
    why: 'Pinging 8.8.8.8 works, so the path is fine. The PC asks 10.10.20.50, which does not answer, while 10.10.20.5 does. Someone added a zero.' },
  { id: 'err', t: 'Port went dead after lunch', who: 'Meeting room', say: 'We plugged in our own little switch so four of us could connect. Now the socket is dead, even without it.',
    pc: { ipconfig: 'Ethernet adapter Ethernet0:\n   Media State . . . . . : Media disconnected' },
    sw: { 'show interfaces gi1/0/15': 'GigabitEthernet1/0/15 is down, line protocol is down (err-disabled)', 'show interfaces status err-disabled': 'Port       Name        Status         Reason\nGi1/0/15   MEETING-2   err-disabled   bpduguard', 'show logging': '%SPANTREE-2-BLOCK_BPDUGUARD: Received BPDU on port Gi1/0/15 with BPDU Guard enabled. Disabling port.\n%PM-4-ERR_DISABLE: bpduguard error detected on Gi1/0/15, putting Gi1/0/15 in err-disable state' },
    port: 'gi1/0/15', cause: 'BPDU Guard disabled the port', wrong: ['Wall cable is broken', 'PoE budget is used up', 'Port was shut down by an administrator'], key: 'bpduguard',
    why: 'The small switch sent a spanning tree BPDU into an edge port. BPDU Guard did its job. Keep the switch away, then use shutdown and no shutdown.' },
  { id: 'mtu', t: 'VPN connects, big files hang', who: 'Home worker', say: 'The VPN says connected. I can open small pages on the intranet, but large documents never finish.',
    pc: { ipconfig: ipcfg('10.99.0.12', '255.255.255.0', '10.99.0.1', '10.10.20.5', '\n   Connection. . . . . . : Company VPN'), 'ping 10.10.20.10': ok('10.10.20.10', 38), 'ping -f -l 1472 10.10.20.10': lost('10.10.20.10'), 'ping -f -l 1372 10.10.20.10': ok('10.10.20.10', 39).replace(/32/g, '1372'), 'nslookup intranet.corp.example': 'Server:  dns1.corp.example\nAddress:  10.10.20.5\n\nName:    intranet.corp.example\nAddress:  10.10.20.10' },
    sw: { 'show interfaces tunnel0': 'Tunnel0 is up, line protocol is up\n  MTU 1400 bytes\n     0 input errors, 0 CRC', 'show access-lists': 'Extended IP access list OUTSIDE-IN\n    10 permit udp any host 198.51.100.7 eq 500\n    20 permit udp any host 198.51.100.7 eq 4500\n    30 deny icmp any any (4182 matches)\n    40 deny ip any any' },
    port: 'tunnel0', cause: 'Path MTU problem, with ICMP blocked', wrong: ['Slow home Internet line', 'Wrong DNS server on the VPN', 'File server disk is full'], key: 'deny icmp any any',
    why: 'Small packets pass, and 1472-byte ones vanish. The tunnel carries 1400 bytes, and the access list drops the ICMP message that would tell the sender. Allow "fragmentation needed" or lower the TCP MSS.' }];

export default {
  id: 'tickets', title: 'Troubleshooting tickets', from: 13, about: 'Six broken networks and a command line. Find the evidence, name the cause and use as few commands as you can.',
  mount(root) {
    let k = 0, dev = 'pc', log = [], used = 0, over = null, hist = [];
    const saved = () => state().labs.tickets || {};
    const cmds = () => T[k][dev];
    const norm = c => c.toLowerCase().trim().replace(/\s+/g, ' ').replace(/^sh(ow)? /, 'show ').replace(/\bint(erface|erfaces)?\b/, 'interfaces').replace(/gigabitethernet\s?|gi /, 'gi').replace(/^show ip interfaces brief/, 'show ip interface brief');
    const run = raw => {
      const c = norm(raw); if (!c) return;
      hist.push(raw);
      const p = dev === 'pc' ? 'C:\\>' : 'Switch#';
      if (c === 'clear' || c === 'cls') log = [];
      else if (c === 'help' || c === '?') log.push([p, raw, 'Commands that work here:\n' + Object.keys(cmds()).map(x => '  ' + x).join('\n')]);
      else {
        const out = cmds()[c]; used++;
        log.push([p, raw, out || (dev === 'pc' ? (/^ping /.test(c) ? lost(c.split(' ').pop()) : /^nslookup/.test(c) ? 'DNS request timed out.' : `'${raw.split(' ')[0]}' gives nothing useful on this ticket. Type help to see what does.`) : '% Nothing useful from that command on this ticket. Type help or ?')]);
      }
      draw(true);
    };
    const draw = focus => {
      const t = T[k], opts = [t.cause, ...t.wrong].sort();
      root.innerHTML = `<div class="tabs scroll" role="group" aria-label="Tickets">${T.map((x, i) => `<button data-k="${i}" aria-pressed="${i === k}">${esc(x.t)}${saved()[x.id] ? ' <span class="good">solved</span>' : ''}</button>`).join('')}</div>
        <section class="panel"><h2>${esc(t.t)}</h2><p class="small">${esc(t.who)}. Switch port or interface: <code>${t.port}</code></p><p>"${esc(t.say)}"</p></section>
        <section class="term" aria-label="Command line"><div class="tabs" role="group" aria-label="Device"><button data-d="pc" aria-pressed="${dev === 'pc'}">User's PC</button><button data-d="sw" aria-pressed="${dev === 'sw'}">Network device</button></div>
          <div class="out" tabindex="0" role="log">${log.map(([p, c, o]) => `<p><b>${esc(p)} ${esc(c)}</b></p><pre>${esc(o)}</pre>`).join('') || '<p>Type a command and press Enter. Type help to list what works on this device.</p>'}</div>
          <form id="cf"><label for="cmd" class="mono">${dev === 'pc' ? 'C:\\&gt;' : 'Switch#'}</label><input id="cmd" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Command"><button class="btn">Run</button></form></section>
        <section class="panel"><h2>What is the cause?</h2>${over ? `<p class="${over.ok ? 'good' : 'bad'}"><b>${over.ok ? `Correct, with ${over.used} command${over.used === 1 ? '' : 's'}.` : `Not that. The cause is: ${esc(t.cause)}.`}</b></p><p>${esc(t.why)}</p><p class="small">The line that proves it: <code>${esc(t.key.replace(/\s+/g, ' '))}</code></p><p class="row"><button class="btn" id="nx">${k < T.length - 1 ? 'Open next ticket' : 'Back to first ticket'}</button></p>` : `<div class="row">${opts.map(o => `<button class="btn ghost" data-o="${esc(o)}">${esc(o)}</button>`).join('')}</div><p class="small">${used} command${used === 1 ? '' : 's'} used. Collect evidence before you answer.</p>`}</section>`;
      const out = $('.out'); out.scrollTop = out.scrollHeight;
      if (focus) $('#cmd').focus({ preventScroll: true });
      const reset = n => { k = n; dev = 'pc'; log = []; used = 0; over = null; draw(); };
      $$('[data-k]').forEach(b => b.onclick = () => { reset(+b.dataset.k); $(`[data-k="${k}"]`).focus(); });
      $$('[data-d]').forEach(b => b.onclick = () => { dev = b.dataset.d; draw(true); });
      $('#cf').onsubmit = e => { e.preventDefault(); run($('#cmd').value); };
      let h = hist.length;
      $('#cmd').onkeydown = e => { if (e.key === 'ArrowUp' && h) { e.preventDefault(); $('#cmd').value = hist[--h]; } else if (e.key === 'ArrowDown') { h = Math.min(hist.length, h + 1); $('#cmd').value = hist[h] || ''; } };
      $$('[data-o]').forEach(b => b.onclick = () => { over = { ok: b.dataset.o === t.cause, used }; if (over.ok) { const s = saved(); lab('tickets', { [t.id]: s[t.id] ? Math.min(s[t.id], Math.max(1, used)) : Math.max(1, used), done: 1 }); } draw(); $('#nx').focus({ preventScroll: true }); });
      if (over) $('#nx').onclick = () => { reset((k + 1) % T.length); scrollTo(0, 0); };
    };
    draw();
  }
};
