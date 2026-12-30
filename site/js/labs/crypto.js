// Cryptography bench: real AES, SHA-256, PBKDF2 and ECDSA from the browser, plus a key exchange small enough to follow by hand.
import { esc, $, $$, pick } from '../ui.js';
import { state, lab } from '../store.js';

const enc = new TextEncoder(), dec = new TextDecoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const groups = h => h.replace(/(.{4})(?=.)/g, '$1 ');
const sha = async t => hex(await crypto.subtle.digest('SHA-256', enc.encode(t)));
const raw = t => crypto.subtle.importKey('raw', enc.encode(t), 'PBKDF2', false, ['deriveBits', 'deriveKey']);
const slow = async (pw, salt, n) => hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: n }, await raw(pw), 256));
const aes = async pw => crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('bench'), iterations: 10000 }, await raw(pw || ' '), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
const power = (g, e, p) => { let r = 1; for (let i = 0; i < e; i++) r = r * g % p; return r; };
const done = id => lab('crypto', { done: 1, [id]: 1 });
// Only the newest calculation may draw, because typing starts a new one with every key.
const latest = () => { let n = 0; return async (work, draw) => { const me = ++n, r = await work(); if (me === n) draw(r); }; };

const KEYS = ["Asha's public key", "Asha's private key", "Ben's public key", "Ben's private key"];
const WHICH = [
  ['Asha sends Ben a secret letter. Which key locks it?', 2, 'Lock with the receiver\'s public key. Then only the receiver can open it.'],
  ['The secret letter from Asha arrives. Which key opens it?', 3, 'What the public key locked, only the private key of the same person opens.'],
  ['Asha signs a contract. Which key does she use?', 1, 'You sign with your own private key, because nobody else has it.'],
  ['Ben checks if the contract is really from Asha. Which key does he need?', 0, 'A signature is checked with the public key of the person who signed.'],
  ['Ben signs an invoice. Which key does he use?', 3, 'You sign with your own private key.'],
  ['Asha checks the signature on Ben\'s invoice. Which key does she need?', 2, 'She checks with the public key of the person who signed, and that is Ben.'],
  ['Ben sends Asha a secret photo. Which key locks it?', 0, 'He locks with the public key of the receiver, and that is Asha.'],
  ['A thief can suddenly sign letters in Asha\'s name. Which key was stolen?', 1, 'Only her private key can make her signature.'],
  ['A thief can read every secret letter that was sent to Ben. Which key was stolen?', 3, 'Letters to Ben are locked with his public key, so his private key opens them.'],
  ['Ben wants strangers to be able to write to him in secret. Which key does he put on his website?', 2, 'The public key only locks, so everyone may have it.']
];
const COMMON = ['123456', 'password', 'qwerty', 'summer', 'dragon7', 'welcome', 'football', 'monkey', 'letmein', 'sunshine'];
const USERS = [['asha', 'summer', 'k7Qz'], ['ben', 'dragon7', 'x2Lp'], ['clara', 'summer', 'm9Rt'], ['david', 'river-Lamp-41-Tango', 'b4Ws']];

const TABS = {
  hash: ['Fingerprint', root => {
    root.innerHTML = `<section class="panel"><h2>Change one letter</h2><p>A hash is a fingerprint of data. Guess first: if you change one letter, how much of the fingerprint changes?</p>
      <div class="cols"><label class="field">First text<input id="ha" value="Pay 100" autocomplete="off"></label><label class="field">Second text<input id="hb" value="Pay 900" autocomplete="off"></label></div><div id="out" role="status"></div></section>`;
    const run = latest(), go = () => run(async () => [await sha($('#ha').value), await sha($('#hb').value)], ([a, b]) => {
      const same = [...a].filter((x, i) => x === b[i]).length;
      const show = (h, o) => `<p class="mono hx">${[...h].map((x, i) => `${i && i % 4 === 0 ? ' ' : ''}<i class="${x === o[i] ? '' : 'x'}">${x}</i>`).join('')}</p>`;
      $('#out').innerHTML = `<p class="small">Fingerprint of the first text</p>${show(a, b)}<p class="small">Fingerprint of the second text</p>${show(b, a)}
        <p><b class="${a === b ? 'good' : 'bad'}">${a === b ? 'The same text gives the same fingerprint, always.' : `${64 - same} of 64 characters are different.`}</b> ${a === b ? 'Now change one letter.' : same ? `The ${same} equal ones are chance: with 16 possible characters, about 4 of 64 match by accident.` : ''} The length never changes, however long the text is.</p>`;
    });
    $$('input', root).forEach(x => x.oninput = () => { done('hash'); go(); }); go();
  }],
  pass: ['Password store', root => {
    let salted = false, tried = null, cost = null;
    const run = latest();
    const draw = () => run(() => Promise.all(USERS.map(([, p, s]) => sha((salted ? s : '') + p))), hs => {
      const dup = h => hs.filter(x => x === h).length > 1;
      root.innerHTML = `<section class="panel"><h2>A stolen list of passwords</h2><p>A website stores a hash instead of each password. An attacker steals the list. Can you see who has the same password?</p>
        <p><label class="inline"><input type="checkbox" id="sa" ${salted ? 'checked' : ''}> Add a different random value (salt) to each password</label></p>
        <div class="scroll"><table><thead><tr><th>User</th>${salted ? '<th>Random value</th>' : ''}<th>Stored hash</th><th>Found</th></tr></thead><tbody>${USERS.map(([u, p, s], i) => `<tr><td>${u}</td>${salted ? `<td class="mono">${s}</td>` : ''}<td class="mono ${dup(hs[i]) ? 'bad' : ''}">${groups(hs[i].slice(0, 16))} ...</td><td>${tried ? (tried.has(u) ? `<span class="bad mono">${p}</span>` : '<span class="good">not found</span>') : ''}</td></tr>`).join('')}</tbody></table></div>
        <p>${salted ? 'All hashes look different now, although two people still have the same password.' : 'Asha and Clara have the same hash. So they must have the same password.'}</p>
        <p class="row"><button class="btn" id="try">Try the 10 most common passwords</button></p>
        <div role="status">${tried ? `<p><b class="bad">${tried.size} of ${USERS.length} passwords found with ${salted ? COMMON.length * USERS.length : COMMON.length} hashes.</b> ${salted ? 'The random value does not save a weak password. But the attacker must start again for each user, and a ready-made list is useless.' : 'One list of ready-made hashes works against all users at once.'} David is safe, because his password is long and on no list.</p>` : ''}</div></section>
        <section class="panel"><h2>Make every guess slow</h2><p>A good store repeats the hash many times. One login still feels quick. Measure it on your device.</p><p class="row"><button class="btn ghost" id="ms">Measure one guess</button></p>
        <div role="status" id="cost">${cost || ''}</div></section>`;
      $('#sa').onchange = e => { salted = e.target.checked; tried = null; done('pass'); draw().then(() => $('#sa').focus()); };
      $('#try').onclick = async () => {
        const found = new Set();
        for (const c of COMMON) for (const [i, [u, , s]] of USERS.entries()) if (await sha((salted ? s : '') + c) === hs[i]) found.add(u);
        tried = found; done('pass'); await draw(); $('#try').focus({ preventScroll: true });
      };
      $('#ms').onclick = async () => {
        $('#ms').disabled = true; $('#cost').innerHTML = '<p>Measuring...</p>';
        const t0 = performance.now(); for (let i = 0; i < 200; i++) await sha('summer' + i);
        const t1 = performance.now(); await slow('summer', 'k7Qz', 600000); const t2 = performance.now();
        const a = Math.max(0.001, (t1 - t0) / 200), b = Math.max(1, t2 - t1), all = b * 1e6 / 864e5;
        cost = `<div class="scroll"><table><thead><tr><th>Method</th><th>One guess</th><th>A million guesses</th></tr></thead><tbody><tr><td>SHA-256 once</td><td>${a.toFixed(3)} ms</td><td>${a < 1 ? 'under 20 minutes' : 'hours'}</td></tr><tr><td>PBKDF2, 600,000 rounds</td><td>${Math.round(b)} ms</td><td>${all >= 1 ? 'about ' + all.toFixed(1) + ' days' : 'about ' + Math.max(1, Math.round(all * 24)) + ' hours'}</td></tr></tbody></table></div><p>Attackers use much faster computers than yours. But the slow method slows them down by the same factor.</p>`;
        done('pass'); $('#cost').innerHTML = cost; $('#ms').disabled = false; $('#ms').focus({ preventScroll: true });
      };
    });
    return draw();
  }],
  lock: ['One key', root => {
    let box = null, flipped = false;
    root.innerHTML = `<section class="panel"><h2>Asha locks a message</h2><div class="cols"><label class="field">Message<input id="lm" value="Meet at 8" autocomplete="off"></label><label class="field">Shared key<input id="lk" value="blue-river-42" autocomplete="off"></label></div>
      <p class="row"><button class="btn" id="lb">Lock and send</button></p></section>
      <section class="panel"><h2>What everyone on the way can see</h2><div id="mid"></div></section>
      <section class="panel"><h2>Ben opens it</h2><label class="field">Ben's key<input id="lb2" value="blue-river-42" autocomplete="off"></label><div id="got" role="status"></div></section>`;
    const run = latest();
    const open = () => run(async () => {
      if (!box) return '<p>Nothing has arrived yet.</p>';
      try { return `<p><b class="good">Opened:</b> <span class="mono">${esc(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.iv }, await aes($('#lb2').value), box.data)))}</span></p>`; }
      catch { return `<p><b class="bad">It cannot be opened.</b> ${flipped ? 'One byte was changed on the way. AES in this mode notices that, so Ben gets nothing instead of a false message.' : 'The key is not the same. One wrong letter is enough.'}</p>`; }
    }, h => { $('#got').innerHTML = h; });
    const mid = () => { $('#mid').innerHTML = box ? `<p class="mono hx">${groups(hex(box.data))}</p><p class="small">Lock the same message again. The result looks different each time, because a new random start value is added.</p><p class="row"><button class="btn ghost" id="fl" ${flipped ? 'disabled' : ''}>${flipped ? 'One byte was changed' : 'Change one byte on the way'}</button></p>` : '<p>Press Lock and send.</p>'; if (box) $('#fl').onclick = () => { box.data[0] ^= 1; flipped = true; mid(); open(); }; };
    $('#lb').onclick = async () => { const iv = crypto.getRandomValues(new Uint8Array(12)); box = { iv, data: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes($('#lk').value), enc.encode($('#lm').value))) }; flipped = false; done('lock'); mid(); open(); };
    $('#lb2').oninput = open; mid(); open();
  }],
  swap: ['Agree in public', root => {
    let a = 6, b = 15; const p = 23, g = 5;
    root.innerHTML = `<section class="panel"><h2>Two secrets, one result</h2><p>Everybody knows two numbers: ${g} and ${p}. Choose a secret number for each side. The rule: multiply ${g} by itself that many times, divide by ${p} and keep only the rest.</p>
      <div class="cols"><label class="field">Asha's secret: <b class="big" id="av"></b><input type="range" id="a" min="2" max="21" value="${a}"></label><label class="field">Ben's secret: <b class="big" id="bv"></b><input type="range" id="b" min="2" max="21" value="${b}"></label></div><div id="out"></div></section>
      <section class="panel"><h2>What the listener knows</h2><div id="ear"></div></section>`;
    const draw = () => {
      const A = power(g, a, p), B = power(g, b, p), sA = power(B, a, p), sB = power(A, b, p);
      $('#av').textContent = a; $('#bv').textContent = b;
      $('#out').innerHTML = `<div class="scroll"><table><thead><tr><th>Step</th><th>Asha</th><th>Ben</th></tr></thead><tbody>
        <tr><td>1. Work out and send</td><td>${g}<sup>${a}</sup>, rest: <b>${A}</b></td><td>${g}<sup>${b}</sup>, rest: <b>${B}</b></td></tr>
        <tr><td>2. Receive</td><td>${B}</td><td>${A}</td></tr>
        <tr><td>3. Use the own secret</td><td>${B}<sup>${a}</sup>, rest: <b class="good">${sA}</b></td><td>${A}<sup>${b}</sup>, rest: <b class="good">${sB}</b></td></tr></tbody></table></div>
        <p role="status"><b class="good">Both sides have ${sA}.</b> This number was never sent.</p>`;
      $('#ear').innerHTML = `<p>He heard ${g}, ${p}, ${A} and ${B}. The secrets ${a} and ${b} and the result ${sA} were never on the line.</p><p>With such small numbers he can simply try all 22 secrets. Real connections use numbers with more than 600 digits, or curves. Then trying takes longer than the universe is old.</p>`;
    };
    ['a', 'b'].forEach(k => $('#' + k).oninput = e => { k === 'a' ? a = +e.target.value : b = +e.target.value; done('swap'); draw(); }); draw();
  }],
  sign: ['Signature', async root => {
    const pair = () => crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    const how = { name: 'ECDSA', hash: 'SHA-256' }, [asha, thief] = await Promise.all([pair(), pair()]);
    if (!root.isConnected) return;
    let sig = null, by = 'asha'; const run = latest();
    root.innerHTML = `<section class="panel"><h2>Sign a letter</h2><label class="field">Letter<input id="sm" value="I will pay 100 euros." autocomplete="off"></label>
      <p class="row"><button class="btn" id="s1">Sign as Asha</button><button class="btn ghost" id="s2">Sign as a thief who says he is Asha</button></p><div id="sg"></div></section>
      <section class="panel"><h2>Ben checks it with Asha's public key</h2><label class="field">Letter as it arrived. Change it if you like.<input id="sr" autocomplete="off"></label><div id="sv" role="status"></div></section>`;
    const check = () => run(async () => sig && crypto.subtle.verify(how, asha.publicKey, sig, enc.encode($('#sr').value)), ok => {
      $('#sv').innerHTML = !sig ? '<p>Sign the letter first.</p>' : ok ? '<p><b class="good">The signature fits.</b> The letter is from Asha, and nobody has changed it.</p>' : `<p><b class="bad">The signature does not fit.</b> ${by === 'asha' ? 'The letter was changed after Asha signed it.' : 'It was made with another private key. The thief does not have hers.'}</p>`;
    });
    const sign = async (k, who) => { by = who; const t = $('#sm').value; sig = await crypto.subtle.sign(how, k.privateKey, enc.encode(t)); $('#sr').value = t; $('#sg').innerHTML = `<p class="small">The signature, 64 bytes</p><p class="mono hx">${groups(hex(sig))}</p><p class="small">The letter itself stays readable. A signature proves something, but it hides nothing.</p>`; done('sign'); check(); };
    $('#s1').onclick = () => sign(asha, 'asha'); $('#s2').onclick = () => sign(thief, 'thief'); $('#sr').oninput = check; check();
  }],
  which: ['Which key?', root => {
    let q = pick(WHICH), sel = null, streak = 0; const best = () => state().labs.crypto?.best || 0;
    const draw = focus => {
      root.innerHTML = `<section class="panel"><h2>${esc(q[0])}</h2><div class="keys" role="group" aria-label="Keys">${KEYS.map((k, i) => `<button class="btn ghost ${sel === null ? '' : i === q[1] ? 'yes' : i === sel ? 'no' : ''}" data-i="${i}" ${sel === null ? '' : 'disabled'}>${esc(k)}</button>`).join('')}</div>
        <div role="status" id="fb">${sel === null ? '' : `<p><b class="${sel === q[1] ? 'good' : 'bad'}">${sel === q[1] ? 'Correct.' : `No, it is ${esc(KEYS[q[1]])}.`}</b> ${esc(q[2])}</p>`}</div>
        ${sel === null ? '<p class="small">Ask first: do I want to hide something or prove something?</p>' : '<p class="row"><button class="btn" id="nx">Next question</button></p>'}<p class="small">Correct in a row: ${streak}, best ${best()}</p></section>`;
      $$('[data-i]').forEach(b => b.onclick = () => { sel = +b.dataset.i; streak = sel === q[1] ? streak + 1 : 0; lab('crypto', { done: 1, which: 1, best: Math.max(best(), streak) }); draw(true); });
      if (sel !== null) { $('#nx').onclick = () => { const old = q; while (q === old) q = pick(WHICH); sel = null; draw(); $('[data-i]').focus(); }; if (focus) $('#nx').focus({ preventScroll: true }); }
    };
    draw();
  }]
};

export default {
  id: 'crypto', title: 'Cryptography bench', from: 78, about: 'Lock messages, compare fingerprints, agree on a secret in public and try to forge a signature.',
  mount(root) {
    if (!globalThis.crypto?.subtle) { root.innerHTML = '<section class="panel"><p>Your browser offers encryption only on a secure page. Open the site with https and try again.</p></section>'; return; }
    let tab = 'lock';
    const order = ['lock', 'swap', 'hash', 'pass', 'sign', 'which'];
    root.innerHTML = `<div class="tabs scroll" role="group" aria-label="Experiments">${order.map(k => `<button data-k="${k}">${TABS[k][0]}</button>`).join('')}</div><div id="bench"></div>`;
    const show = () => { $$('[data-k]', root).forEach(b => b.setAttribute('aria-pressed', b.dataset.k === tab)); const old = $('#bench'), box = document.createElement('div'); box.id = 'bench'; old.replaceWith(box); TABS[tab][1](box); };
    $$('[data-k]', root).forEach(b => b.onclick = () => { tab = b.dataset.k; show(); });
    show();
  }
};
