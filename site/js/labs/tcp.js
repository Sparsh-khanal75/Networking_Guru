// TCP lab: predict sequence and acknowledgement numbers, then flood a server.
import { esc, $, $$, rnd, ladder } from '../ui.js';
import { lab } from '../store.js';

const flags = m => `**${m.f}** seq=${m.s}${m.a != null ? ` ack=${m.a}` : ''}${m.len ? `, ${m.len} bytes` : ''}`;
function script(kind) {
  const c = 1000 + rnd(80) * 100, s = 5000 + rnd(80) * 100, L = 200 + rnd(7) * 100, C = 'Client', V = 'Server';
  const hs = [
    { from: C, to: V, f: 'SYN', s: c, why: 'The client picks a random initial sequence number.' },
    { from: V, to: C, f: 'SYN, ACK', s, a: c + 1, ask: 'a', why: 'A SYN uses up one sequence number, so the server expects the next one.' },
    { from: C, to: V, f: 'ACK', s: c + 1, a: s + 1, ask: 'a', why: 'The client confirms the server\'s SYN in the same way. Both sides are now ESTABLISHED.' }];
  const data = [
    { from: C, to: V, f: 'PSH, ACK', s: c + 1, a: s + 1, len: L, why: `The first ${L} bytes of data.` },
    { from: V, to: C, f: 'ACK', s: s + 1, a: c + 1 + L, ask: 'a', why: 'The acknowledgement is the sequence number plus the bytes received.' }];
  const D = c + 1;
  return {
    data: [...hs, ...data, { from: V, to: C, f: 'PSH, ACK', s: s + 1, a: D + L, len: 1200, why: 'The server sends its answer.' }, { from: C, to: V, f: 'ACK', s: D + L, a: s + 1201, ask: 'a', why: 'The client acknowledges 1200 bytes.' }],
    loss: [...hs, { from: C, to: V, f: 'ACK', s: D, a: s + 1, len: L, why: 'Segment one arrives.' }, { from: V, to: C, f: 'ACK', s: s + 1, a: D + L, ask: 'a', why: 'The server expects the next byte.' },
      { from: C, to: V, f: 'ACK', s: D + L, a: s + 1, len: L, cls: 'lost', why: 'Segment two is lost on the way.' }, { from: C, to: V, f: 'ACK', s: D + 2 * L, a: s + 1, len: L, why: 'Segment three arrives, but there is a gap before it.' },
      { from: V, to: C, f: 'ACK', s: s + 1, a: D + L, ask: 'a', why: 'Acknowledgements are cumulative. The server repeats the byte it is still missing: a duplicate ACK.' },
      { from: C, to: V, f: 'ACK', s: D + L, a: s + 1, len: L, ask: 's', why: 'After three duplicate ACKs, or a timeout, the client resends the missing segment.' },
      { from: V, to: C, f: 'ACK', s: s + 1, a: D + 3 * L, ask: 'a', why: 'Segment three was already waiting, so the acknowledgement jumps past both.' }],
    close: [{ from: C, to: V, f: 'FIN, ACK', s: c, a: s, why: 'The client has finished sending.' }, { from: V, to: C, f: 'ACK', s, a: c + 1, ask: 'a', why: 'A FIN uses up one sequence number, like a SYN. The server may still send data.' },
      { from: V, to: C, f: 'FIN, ACK', s, a: c + 1, why: 'Now the server has finished too.' }, { from: C, to: V, f: 'ACK', s: c + 1, a: s + 1, ask: 'a', why: 'The client waits in TIME_WAIT before it forgets the connection.' }],
    refuse: [{ from: C, to: V, f: 'SYN', s: c, why: 'The client asks for port 8080.' }, { from: V, to: C, f: 'RST, ACK', s: 0, a: c + 1, ask: 'a', why: 'Nothing listens on that port. The host is up, and the port is closed.' }],
    filter: [{ from: C, to: V, f: 'SYN', s: c, cls: 'lost', why: 'A firewall drops the packet without a word.' }, { from: C, to: V, f: 'SYN', s: c, cls: 'lost', ask: 's', why: 'After a timeout the client tries again with the same number. Silence means filtered, not closed.' }]
  }[kind];
}
const names = { data: 'Handshake and data', loss: 'A lost segment', close: 'Closing a connection', refuse: 'Closed port', filter: 'Filtered port', flood: 'SYN flood' };

export default {
  id: 'tcp', title: 'TCP conversation', from: 25, about: 'Predict each acknowledgement number before it is shown. Then lose a segment, meet a closed port and flood a server.',
  mount(root) {
    let kind = 'data', msgs = script(kind), i = 0, ok = 0, bad = 0;
    root.innerHTML = `<p class="row"><label class="inline">Scenario <select id="sc">${Object.entries(names).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label></p><section class="panel" id="tp"></section>`;
    $('#sc').onchange = e => { kind = e.target.value; i = ok = bad = 0; if (kind === 'flood') return flood(); msgs = script(kind); draw(); };
    const draw = (msg = '') => {
      const next = msgs[i], done = !next, past = msgs.slice(0, i).map(m => ({ ...m, text: flags(m) + (m.cls ? ' (lost)' : '') }));
      const ask = next?.ask;
      $('#tp').innerHTML = `${ladder(['Client', 'Server'], past)}<div role="status">${msg}</div>
        ${done ? `<p><b>${bad ? `${ok} right, ${bad} missed.` : 'Every number right.'}</b> Run it again with new numbers, or pick another scenario.</p><p class="row"><button class="btn" id="again">Run again</button></p>`
        : ask ? `<form id="tf"><label class="field">${esc(next.from)} sends ${esc(next.f)}${ask === 'a' ? ` with seq=${next.s}. What is the acknowledgement number?` : '. What is the sequence number?'}<input id="ta" inputmode="numeric" autocomplete="off"></label><p class="row"><button class="btn">Check number</button></p></form>`
        : `<p class="row"><button class="btn" id="go">${i ? 'Next packet' : 'Send first packet'}</button></p>`}`;
      if (done) { lab('tcp', { done: 1 }); $('#again').onclick = () => { msgs = script(kind); i = ok = bad = 0; draw(); }; }
      else if (ask) {
        if (msg) $('#ta').focus({ preventScroll: true });
        $('#tf').onsubmit = e => {
          e.preventDefault(); const v = $('#ta').value.trim();
          if (!/^\d+$/.test(v)) return void ($('#tp [role=status]').textContent = 'Type a whole number.');
          const right = +v === next[ask]; right ? ok++ : bad++; i++;
          draw(`<p class="${right ? 'good' : 'bad'}"><b>${right ? 'Correct.' : `It is ${next[ask]}.`}</b> ${esc(next.why)}</p>`);
        };
      } else $('#go').onclick = () => { i++; draw(`<p>${esc(next.why)}</p>`); $('#go')?.focus({ preventScroll: true }); };
    };
    const flood = () => {
      let half = 0, cookies = false, real = '';
      const SIZE = 64, show = () => {
        const full = !cookies && half >= SIZE;
        $('#tp').innerHTML = `<h2>Half-open connections on the server</h2><p>The server remembers each SYN it has answered until the final ACK arrives. This one has room for ${SIZE}.</p>
          <div class="slots" role="img" aria-label="${half} of ${SIZE} slots used">${Array.from({ length: SIZE }, (_, n) => `<i class="${n < half ? 'x' : ''}"></i>`).join('')}</div>
          <p class="mono">${half} of ${SIZE} in SYN_RECEIVED${cookies ? ', SYN cookies on' : ''}</p>
          <p class="row"><button class="btn" id="atk">Send 24 forged SYNs</button><button class="btn ghost" id="usr">Connect as a real user</button><label class="inline"><input type="checkbox" id="ck" ${cookies ? 'checked' : ''}> SYN cookies</label></p><div role="status">${real}</div>`;
        $('#atk').onclick = () => { if (!cookies) half = Math.min(SIZE, half + 24); real = cookies ? '<p>24 SYNs answered. Nothing was stored, because the state is inside the server\'s sequence number.</p>' : half >= SIZE ? '<p class="bad"><b>The table is full.</b> The forged addresses will never send the final ACK.</p>' : '<p>Each one takes a slot and never finishes.</p>'; show(); $('#atk').focus(); lab('tcp', { done: 1 }); };
        $('#usr').onclick = () => { real = full ? '<p class="bad"><b>Connection timed out.</b> There is no slot left for a genuine user. This is denial of service.</p>' : '<p class="good"><b>Connected.</b> SYN, SYN-ACK and ACK completed, so no slot stays in use.</p>'; show(); $('#usr').focus(); };
        $('#ck').onchange = e => { cookies = e.target.checked; if (cookies) half = 0; real = ''; show(); $('#ck').focus(); };
      };
      show();
    };
    draw();
  }
};
