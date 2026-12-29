// Switch and ARP lab: predict where a frame goes, then spoof the gateway.
import { esc, $, $$ } from '../ui.js';
import { state, lab } from '../store.js';

const H = [
  { n: 'PC A', ip: '192.168.1.20', mac: '3C:5A:B4:00:00:0A', p: 1 }, { n: 'PC B', ip: '192.168.1.30', mac: '3C:5A:B4:00:00:0B', p: 2 },
  { n: 'Printer', ip: '192.168.1.40', mac: '00:80:77:00:00:0C', p: 3 }, { n: 'PC D', ip: '192.168.1.66', mac: 'A4:5E:60:00:00:0D', p: 4 },
  { n: 'Gateway', ip: '192.168.1.1', mac: '00:1B:54:00:00:01', p: 5 }];

export default {
  id: 'switch', title: 'Switch and ARP', from: 10, about: 'Predict which ports a frame leaves from. Build the MAC table yourself, then watch ARP spoofing redirect a victim.',
  mount(root) {
    let table = {}, from = 0, to = '1', guess = new Set(), msg = '', streak = 0, mode = 'learn';
    let arp = { [H[4].ip]: H[4].mac }, step = 0;
    const tabs = () => `<div class="tabs" role="group" aria-label="Lab part"><button data-m="learn" aria-pressed="${mode === 'learn'}">MAC learning</button><button data-m="spoof" aria-pressed="${mode === 'spoof'}">ARP spoofing</button></div>`;
    const macTable = extra => `<section class="panel"><h2>MAC address table</h2>${Object.keys(table).length ? `<div class="scroll"><table><thead><tr><th>MAC address</th><th>Port</th></tr></thead><tbody>${Object.entries(table).map(([m, p]) => `<tr><td class="mono">${m}</td><td>${p}</td></tr>`).join('')}</tbody></table></div>` : '<p>Empty. The switch has not seen any frames.</p>'}${extra || ''}</section>`;
    const learn = () => {
      const s = H[from], bc = to === 'b', d = bc ? null : H[+to];
      root.innerHTML = `${tabs()}<p class="row end"><label class="field">Sender<select id="f">${H.map((h, i) => `<option value="${i}" ${i === from ? 'selected' : ''}>${h.n}, port ${h.p}</option>`).join('')}</select></label>
        <label class="field">Destination<select id="t">${H.map((h, i) => i === from ? '' : `<option value="${i}" ${String(i) === to ? 'selected' : ''}>${h.n}</option>`).join('')}<option value="b" ${bc ? 'selected' : ''}>Broadcast</option></select></label></p>
        <section class="panel"><h2>Out of which ports will the switch send it?</h2><p>Frame: <span class="mono">${s.mac}</span> to <span class="mono">${bc ? 'FF:FF:FF:FF:FF:FF' : d.mac}</span></p>
        <div class="ports" role="group" aria-label="Switch ports">${H.map(h => `<button data-p="${h.p}" aria-pressed="${guess.has(h.p)}" class="${h.p === s.p ? 'in' : ''}" ${h.p === s.p ? 'disabled' : ''}><b>Port ${h.p}</b><span>${h.n}</span>${h.p === s.p ? '<span>frame enters</span>' : ''}</button>`).join('')}</div>
        <div role="status">${msg}</div><p class="row"><button class="btn" id="send">Send frame</button><span class="small">Streak ${streak}, best ${state().labs.switch?.best || 0}</span></p></section>${macTable('<p class="row"><button class="btn ghost" id="clr">Clear MAC table</button></p>')}`;
      bind();
      $('#f').onchange = e => { from = +e.target.value; if (+to === from) to = String((from + 1) % 5); guess.clear(); msg = ''; learn(); $('#f').focus(); };
      $('#t').onchange = e => { to = e.target.value; guess.clear(); msg = ''; learn(); $('#t').focus(); };
      $$('.ports button').forEach(b => b.onclick = () => { const p = +b.dataset.p; guess.has(p) ? guess.delete(p) : guess.add(p); b.setAttribute('aria-pressed', guess.has(p)); });
      $('#clr').onclick = () => { table = {}; msg = ''; guess.clear(); learn(); };
      $('#send').onclick = () => {
        const known = !bc && table[d.mac], out = known ? [table[d.mac]] : H.map(h => h.p).filter(p => p !== s.p), was = table[s.mac];
        const ok = out.length === guess.size && out.every(p => guess.has(p));
        table[s.mac] = s.p; streak = ok ? streak + 1 : 0;
        lab('switch', { best: Math.max(state().labs.switch?.best || 0, streak), done: 1 });
        msg = `<p class="${ok ? 'good' : 'bad'}"><b>${ok ? 'Correct.' : `It leaves from port${out.length > 1 ? 's' : ''} ${out.join(', ')}.`}</b> ${bc ? 'A broadcast is flooded to every other port.' : known ? 'The destination is in the table, so the frame goes to one port.' : 'The destination is not in the table yet, so the switch floods.'} ${was ? 'The sender was already known.' : `The switch also learned that ${s.n} is on port ${s.p}.`}</p>`;
        guess.clear(); learn(); $('#send').focus();
      };
    };
    const story = [
      ['Before the attack', 'PC A has the correct gateway MAC in its ARP cache. Its Internet traffic goes to port 5.'],
      ['PC D sends a forged ARP reply', 'It says "192.168.1.1 is at A4:5E:60:00:00:0D". Nobody asked. PC A has no way to check, so it overwrites its cache.'],
      ['PC A browses the web', 'Frames for the gateway are now addressed to PC D. The switch does its job correctly and delivers them to port 4. PC D reads them and passes them on, so nothing seems broken.'],
      ['An analyst investigates', 'PC A\'s cache shows the gateway with a MAC that also belongs to 192.168.1.66. The MAC table gives the physical port: 4.'],
      ['The defence', 'With DHCP snooping and Dynamic ARP Inspection, the switch knows which IP belongs to each port. It drops the forged reply on arrival, and the cache stays correct.']];
    const spoof = () => {
      table = Object.fromEntries(H.map(h => [h.mac, h.p]));
      arp = { [H[4].ip]: step >= 1 && step <= 3 ? H[3].mac : H[4].mac, ...(step >= 3 ? { [H[3].ip]: H[3].mac } : {}) };
      const [t, x] = story[step], hit = step === 2 ? 4 : step === 0 ? 5 : 0;
      root.innerHTML = `${tabs()}<section class="panel"><div class="qhead"><span>Step ${step + 1} of ${story.length}</span></div><h2>${t}</h2><p>${x}</p>
        <div class="ports">${H.map(h => `<div class="${h.p === hit ? (hit === 4 ? 'hot' : 'on') : ''} ${h.p === 1 ? 'in' : ''}"><b>Port ${h.p}</b><span>${h.n}</span>${h.p === hit ? '<span>traffic goes here</span>' : ''}</div>`).join('')}</div>
        <p class="row"><button class="btn ghost" id="b" ${step ? '' : 'disabled'}>Back</button><button class="btn" id="n">${step === story.length - 1 ? 'Start again' : 'Next step'}</button></p></section>
        <div class="cols"><section class="panel"><h2>ARP cache on PC A</h2><div class="scroll"><table><thead><tr><th>IP address</th><th>MAC address</th></tr></thead><tbody>${Object.entries(arp).map(([i, m]) => `<tr><td class="mono">${i}</td><td class="mono ${i === H[4].ip && m !== H[4].mac ? 'bad' : ''}">${m}</td></tr>`).join('')}</tbody></table></div><p class="small">The real gateway is ${H[4].mac}.</p></section>${macTable()}</div>`;
      bind();
      $('#b').onclick = () => { step--; spoof(); }; $('#n').onclick = () => { step = (step + 1) % story.length; if (!step) lab('switch', { done: 1 }); spoof(); $('#n').focus({ preventScroll: true }); };
    };
    const bind = () => $$('[data-m]').forEach(b => b.onclick = () => { mode = b.dataset.m; table = {}; msg = ''; step = 0; mode === 'learn' ? learn() : spoof(); $(`[data-m=${mode}]`).focus(); });
    learn();
  }
};
