// Builds byte-accurate Ethernet, ARP, IPv4, ICMP, UDP, DNS and TCP packets for the capture lab.
const be = (n, len) => Array.from({ length: len }, (_, i) => Math.floor(n / 256 ** (len - 1 - i)) % 256);
const mac = s => s.split(':').map(x => parseInt(x, 16));
const ip4 = s => s.split('.').map(Number);
const text = s => [...new TextEncoder().encode(s)];
const sum = b => { let s = 0; for (let i = 0; i < b.length; i += 2) s += (b[i] << 8) + (b[i + 1] || 0); while (s >> 16) s = (s & 0xffff) + (s >> 16); return ~s & 0xffff; };
const FL = { FIN: 1, SYN: 2, RST: 4, PSH: 8, ACK: 16 };
let ident = 0x3a10;

const eth = (p, type, body) => [...mac(p.dm), ...mac(p.sm), ...be(type, 2), ...body];
function ip(p, proto, body) {
  const h = [0x45, 0, ...be(20 + body.length, 2), ...be(ident++, 2), 0x40, 0, p.ttl || 64, proto, 0, 0, ...ip4(p.s), ...ip4(p.d)];
  h.splice(10, 2, ...be(sum(h), 2));
  return [...h, ...body];
}
const pseudo = (p, proto, seg) => [...ip4(p.s), ...ip4(p.d), 0, proto, ...be(seg.length, 2), ...seg];
const dnsName = n => [...n.split('.').flatMap(l => [l.length, ...text(l)]), 0];

export function build(p) {
  const L = [];
  let bytes;
  const ethL = t => L.push([`Ethernet II, Src: ${p.sm}, Dst: ${p.dm}`, [`Destination: ${p.dm}${/^FF/i.test(p.dm) ? ' (broadcast)' : ''}`, `Source: ${p.sm}`, `Type: ${t}`], [0, 14]]);
  if (p.t === 'arp') {
    ethL('ARP (0x0806)');
    bytes = eth(p, 0x0806, [0, 1, 8, 0, 6, 4, 0, p.op, ...mac(p.sm), ...ip4(p.s), ...(p.op === 1 ? [0, 0, 0, 0, 0, 0] : mac(p.dm)), ...ip4(p.d)]);
    while (bytes.length < 60) bytes.push(0);
    L.push([`Address Resolution Protocol (${p.op === 1 ? 'request' : 'reply'})`, [`Opcode: ${p.op === 1 ? 'request (1)' : 'reply (2)'}`, `Sender MAC: ${p.sm}`, `Sender IP: ${p.s}`, `Target MAC: ${p.op === 1 ? '00:00:00:00:00:00' : p.dm}`, `Target IP: ${p.d}`], [14, 42]]);
    return { ...p, proto: 'ARP', info: p.op === 1 ? `Who has ${p.d}? Tell ${p.s}` : `${p.s} is at ${p.sm}`, bytes, L };
  }
  ethL('IPv4 (0x0800)');
  const ipL = (name, n) => L.push([`Internet Protocol, Src: ${p.s}, Dst: ${p.d}`, ['Version: 4, header length: 20 bytes', `Total length: ${bytes.length - 14}`, 'Flags: do not fragment', `Time to live: ${p.ttl || 64}`, `Protocol: ${name} (${n})`, 'Header checksum: correct', `Source: ${p.s}`, `Destination: ${p.d}`], [14, 34]]);
  if (p.t === 'icmp') {
    const b = [p.type, p.code || 0, 0, 0, ...(p.type === 3 ? [0, 0, ...be(p.mtu || 0, 2)] : [0, 1, ...be(p.n || 1, 2)]), ...text('abcdefghijklmnopqrstuvwxyzabcdef')];
    b.splice(2, 2, ...be(sum(b), 2));
    bytes = eth(p, 0x0800, ip(p, 1, b));
    ipL('ICMP', 1);
    const nm = { 0: 'Echo (ping) reply', 8: 'Echo (ping) request', 11: 'Time to live exceeded', 3: p.code === 4 ? `Fragmentation needed, next-hop MTU ${p.mtu}` : 'Destination unreachable' }[p.type];
    L.push(['Internet Control Message Protocol', [`Type: ${p.type}`, `Code: ${p.code || 0}`, nm], [34, bytes.length]]);
    return { ...p, proto: 'ICMP', info: nm, bytes, L };
  }
  if (p.t === 'dns') {
    const q = dnsName(p.name), hd = [...be(p.id, 2), ...(p.ans ? (p.nx ? [0x81, 0x83] : [0x81, 0x80]) : [1, 0]), 0, 1, 0, p.ans && !p.nx ? 1 : 0, 0, 0, 0, 0], b = [...hd, ...q, 0, 1, 0, 1, ...(p.ans && !p.nx ? [0xc0, 0x0c, 0, 1, 0, 1, ...be(300, 4), 0, 4, ...ip4(p.ans)] : [])];
    let u = [...be(p.sp, 2), ...be(p.dp, 2), ...be(8 + b.length, 2), 0, 0, ...b];
    u.splice(6, 2, ...be(sum(pseudo(p, 17, u)) || 0xffff, 2));
    bytes = eth(p, 0x0800, ip(p, 17, u));
    ipL('UDP', 17);
    L.push([`User Datagram Protocol, Src Port: ${p.sp}, Dst Port: ${p.dp}`, [`Source port: ${p.sp}`, `Destination port: ${p.dp}`, `Length: ${u.length}`], [34, 42]]);
    L.push([`Domain Name System (${p.ans ? 'response' : 'query'})`, [`Transaction ID: 0x${p.id.toString(16).padStart(4, '0')}`, `Query: ${p.name}, type A`, ...(p.ans ? [p.nx ? 'Reply code: no such name (3)' : `Answer: ${p.name} is ${p.ans}, TTL 300`] : [])], [42, bytes.length]]);
    return { ...p, proto: 'DNS', info: p.ans ? (p.nx ? `Response, no such name ${p.name}` : `Response A ${p.ans}`) : `Query A ${p.name}`, bytes, L };
  }
  // TCP. Large payloads are truncated in the capture, as with a snap length.
  const f = p.f.split(','), pay = p.data ? text(p.data) : [], fb = f.reduce((a, x) => a + FL[x.trim()], 0), len = p.len ?? pay.length;
  const body = [...pay, ...Array(Math.max(0, Math.min(len, 64) - pay.length)).fill(0x2e)];
  const seg = [...be(p.sp, 2), ...be(p.dp, 2), ...be(p.isn + p.seq, 4), ...be(p.ack != null ? p.pisn + p.ack : 0, 4), 0x50, fb, ...be(p.win ?? 64240, 2), 0, 0, 0, 0, ...body];
  seg.splice(16, 2, ...be(sum(pseudo(p, 6, seg)), 2));
  bytes = eth(p, 0x0800, ip(p, 6, seg));
  ipL('TCP', 6);
  L.push([`Transmission Control Protocol, Src Port: ${p.sp}, Dst Port: ${p.dp}, Seq: ${p.seq}`, [`Source port: ${p.sp}`, `Destination port: ${p.dp}`, `Sequence number: ${p.seq} (relative)`, ...(p.ack != null ? [`Acknowledgement number: ${p.ack} (relative)`] : []), `Flags: ${p.f}`, `Window: ${p.win ?? 64240}`, `Payload length: ${len}${len > body.length ? ` (${body.length} captured)` : ''}`], [34, 54]]);
  const app = p.app || '';
  if (app) L.push([app === 'HTTP' ? 'Hypertext Transfer Protocol' : 'Transport Layer Security', (p.note || p.data || '').split('\r\n').filter(Boolean), [54, bytes.length]]);
  return { ...p, len, proto: app || 'TCP', info: (p.tag ? `[${p.tag}] ` : '') + (app ? p.note || p.data.split('\r\n')[0] : `${p.sp} > ${p.dp} [${p.f}] Seq=${p.seq}${p.ack != null ? ` Ack=${p.ack}` : ''}${p.win != null ? ` Win=${p.win}` : ''} Len=${len}`), bytes, L };
}

// ---- display filter: a working subset of Wireshark's syntax ----
export function compile(src) {
  const tk = src.match(/\(|\)|&&|\|\||!=|==|>=|<=|>|<|!|"[^"]*"|[\w.:/-]+/g) || [];
  if (tk.join('') !== src.replace(/\s+(?=(?:[^"]*"[^"]*")*[^"]*$)/g, '')) throw new Error('That filter contains a character I do not know.');
  let i = 0;
  const get = {
    'ip.addr': p => p.t === 'arp' ? [] : [p.s, p.d], 'ip.src': p => p.t === 'arp' ? [] : [p.s], 'ip.dst': p => p.t === 'arp' ? [] : [p.d], 'ip.ttl': p => p.t === 'arp' ? [] : [p.ttl || 64],
    'eth.src': p => [p.sm.toLowerCase()], 'eth.dst': p => [p.dm.toLowerCase()], 'eth.addr': p => [p.sm.toLowerCase(), p.dm.toLowerCase()],
    'tcp.port': p => p.t === 'tcp' ? [p.sp, p.dp] : [], 'tcp.srcport': p => p.t === 'tcp' ? [p.sp] : [], 'tcp.dstport': p => p.t === 'tcp' ? [p.dp] : [], 'udp.port': p => p.t === 'dns' ? [p.sp, p.dp] : [],
    'tcp.len': p => p.t === 'tcp' ? [p.len] : [], 'tcp.window_size': p => p.t === 'tcp' ? [p.win ?? 64240] : [], 'icmp.type': p => p.t === 'icmp' ? [p.type] : [], 'arp.opcode': p => p.t === 'arp' ? [p.op] : [],
    ...Object.fromEntries([['syn', 'SYN'], ['ack', 'ACK'], ['fin', 'FIN'], ['reset', 'RST'], ['push', 'PSH']].map(([k, f]) => ['tcp.flags.' + k, p => p.t === 'tcp' ? [p.f.includes(f) ? 1 : 0] : []])),
    'tcp.analysis.retransmission': p => p.tag === 'TCP Retransmission' ? [1] : [], 'tcp.analysis.duplicate_ack': p => p.tag === 'TCP Dup ACK' ? [1] : [], 'dns.qry.name': p => p.t === 'dns' ? [p.name] : []
  };
  const proto = { tcp: p => p.t === 'tcp', udp: p => p.t === 'dns', dns: p => p.t === 'dns', arp: p => p.t === 'arp', icmp: p => p.t === 'icmp', ip: p => p.t !== 'arp', eth: () => true, http: p => p.app === 'HTTP', tls: p => p.app === 'TLS' };
  const atom = () => {
    const t = tk[i++];
    if (t === '!' || t === 'not') { const f = atom(); return p => !f(p); }
    if (t === '(') { const f = or(); if (tk[i++] !== ')') throw new Error('A closing bracket is missing.'); return f; }
    if (!t) throw new Error('The filter ends too early.');
    if (tk[i] === 'contains') { i++; const v = (tk[i++] || '').replace(/"/g, '').toLowerCase(); return p => (p.info + ' ' + (p.data || '')).toLowerCase().includes(v); }
    if (proto[t] && !/^(==|!=|[<>]=?)$/.test(tk[i])) return proto[t];
    const g = get[t];
    if (!g) throw new Error(`Unknown field "${t}".`);
    const op = tk[i];
    if (!/^(==|!=|[<>]=?)$/.test(op || '')) return p => g(p).length > 0 && g(p)[0] !== 0;
    i++;
    const v = (tk[i++] || '').replace(/"/g, '').toLowerCase();
    if (!v) throw new Error(`Add a value after ${op}.`);
    const cmp = x => { const a = String(x).toLowerCase(), n = +x, m = +v; return op === '==' ? a === v || (!isNaN(n) && n === m) : op === '>' ? n > m : op === '<' ? n < m : op === '>=' ? n >= m : n <= m; };
    return op === '!=' ? p => g(p).length > 0 && g(p).every(x => String(x).toLowerCase() !== v) : p => g(p).some(cmp);
  };
  const and = () => { let f = atom(); while (tk[i] === '&&' || tk[i] === 'and') { i++; const a = f, b = atom(); f = p => a(p) && b(p); } return f; };
  const or = () => { let f = and(); while (tk[i] === '||' || tk[i] === 'or') { i++; const a = f, b = and(); f = p => a(p) || b(p); } return f; };
  if (!tk.length) return () => true;
  const f = or();
  if (i < tk.length) throw new Error(`I did not expect "${tk[i]}" there.`);
  return f;
}

const hex = n => n.toString(16).padStart(2, '0');
export const hexRows = b => Array.from({ length: Math.ceil(b.length / 16) }, (_, r) => ({ off: (r * 16).toString(16).padStart(4, '0'), b: b.slice(r * 16, r * 16 + 16) }));
// Text form for Wireshark's File > Import from Hex Dump.
export const hexDump = ps => ps.map(p => hexRows(p.bytes).map(r => `${r.off.padStart(6, '0')} ${r.b.map(hex).join(' ')}`).join('\n')).join('\n\n') + '\n';
export function pcap(ps) {
  const le = (n, l) => Array.from({ length: l }, (_, i) => Math.floor(n / 256 ** i) % 256), t0 = 1767225600;
  return new Uint8Array([...le(0xa1b2c3d4, 4), 2, 0, 4, 0, ...le(0, 8), ...le(65535, 4), ...le(1, 4), ...ps.flatMap(p => [...le(t0 + Math.floor(p.at), 4), ...le(Math.round((p.at % 1) * 1e6), 4), ...le(p.bytes.length, 4), ...le(p.bytes.length, 4), ...p.bytes])]);
}
