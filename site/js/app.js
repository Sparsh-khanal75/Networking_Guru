// Router and page views.
import { esc, fmt, $, $$, pct, meter, loadIndex, index, loadDay, loadWeek, loadAll, readyWeeks, estimate, lessonBody } from './ui.js';
import * as store from './store.js';
import * as quiz from './quiz.js';
import subnet from './labs/subnet.js';
import journey from './labs/journey.js';
import tcp from './labs/tcp.js';
import dns from './labs/dns.js';
import sw from './labs/switch.js';
import capture from './labs/capture.js';
import tickets from './labs/tickets.js';

const LABS = [journey, subnet, sw, tickets, tcp, capture, dns];
const LATER = [['Route lookup', 44, 'Longest prefix match against a real routing table.'], ['ACL and firewall rules', 51, 'Order rules, send test packets and find the shadowed line.'], ['Cryptography bench', 80, 'Hash, encrypt and tamper with messages in the browser.'], ['SOC console', 146, 'Triage alerts from real-looking logs and map them to ATT&CK.']];
const TOTAL = 168, main = $('main');
const st = () => store.state();
const doneDay = n => st().days[n]?.done;
const ready = n => index().days.find(d => d.day === n);
const nextDay = () => index().days.find(d => !doneDay(d.day))?.day;
const score = n => st().days[n]?.score;
const objName = t => index().security.objectives[t] || index().ccna.domains.find(d => d.id === t)?.name;
const objLabel = t => /^C/.test(t) ? `CCNA ${t[1]}.0 ${objName(t)}` : `Security+ ${t} ${objName(t)}`;
let all = null;
const questions = async () => all ||= (await loadAll()).flatMap(d => d.qs);
const skillStats = qs => { const g = {}; qs.forEach(q => (g[q.sk] ||= []).push(q)); return Object.fromEntries(Object.entries(g).map(([k, v]) => [k, { ...store.mastery(v), of: v.length }])); };

// The course drawn as one packet: phases are header fields, weeks are columns, days are cells.
function courseMap() {
  const now = nextDay(), I = index();
  return `<div class="map"><div class="phases">${I.phases.map((p, i) => `<a href="#week-${p.from}" class="f${i % 5}" style="grid-column:span ${p.to - p.from + 1}"><b>${esc(p.name)}</b><span>Weeks ${p.from} to ${p.to}</span></a>`).join('')}</div>
    <div class="cells" role="img" aria-label="${I.days.filter(d => doneDay(d.day)).length} of ${TOTAL} days completed, ${I.days.length} days ready to study">${Array.from({ length: 24 }, (_, w) => `<div>${Array.from({ length: 7 }, (_, d) => { const n = w * 7 + d + 1, r = ready(n), s = score(n); return `<i class="${doneDay(n) ? (s >= 0.8 ? 'd3' : s >= 0.6 ? 'd2' : 'd1') : r ? 'rdy' : ''} ${n === now ? 'now' : ''}" title="Day ${n}${r ? ': ' + esc(r.title) : ', not written yet'}${doneDay(n) ? ', ' + pct(s) : ''}"></i>`; }).join('')}</div>`).join('')}</div>
    <p class="small legend"><span><i class="now"></i>Next</span><span><i class="rdy"></i>Ready to study</span><span><i class="d1"></i>Under 60%</span><span><i class="d2"></i>60 to 79%</span><span><i class="d3"></i>80% or more</span></p></div>`;
}

const views = {
  async today() {
    const n = nextDay(), d = n && ready(n), I = index(), qs = await questions(), sk = skillStats(qs), due = qs.filter(q => store.isDue(q.id)).length;
    const weak = Object.entries(sk).filter(([, m]) => m.n >= store.ENOUGH && m.score < 0.8).sort((a, b) => a[1].score - b[1].score).slice(0, 3);
    const s = st().days[n] || {}, steps = d ? [['Lesson', s.read], ['Hands-on task', s.task], ...(d.lab ? [['Lab', st().labs[d.lab]?.done]] : []), ['12 questions', s.done]] : [], left = steps.findIndex(x => !x[1]);
    const run = quiz.pending();
    main.innerHTML = `<section class="hero"><h1 tabindex="-1">Understand the network. Defend the system.</h1>${courseMap()}
      <dl class="nums"><div><dt>Study days</dt><dd>${TOTAL}</dd></div><div><dt>Questions planned</dt><dd>${(TOTAL * 12).toLocaleString('en')}</dd></div><div><dt>Weeks</dt><dd>24</dd></div><div><dt>Written so far</dt><dd>${I.report.days} days</dd></div></dl></section>
      ${run ? `<p class="note">You have an assessment in progress: ${esc(run.title)}. <a href="#quiz">Continue it</a></p>` : ''}
      <div class="cols wide"><section class="panel today">${d ? `<p class="small">Day ${n}, about ${estimate(d)} minutes</p><h2>${esc(d.title)}</h2><p>${esc(d.goal)}</p>
        <ol class="steps">${steps.map(([l, v], i) => `<li class="${v ? 'ok' : i === left ? 'cur' : ''}">${l}<span>${v ? 'Done' : i === left ? 'Next' : ''}</span></li>`).join('')}</ol>
        <p class="row"><a class="btn" href="#day-${n}">${s.read ? 'Continue' : 'Start'} day ${n}</a>${d.lab ? `<a class="btn ghost" href="#lab-${d.lab}">Open lab</a>` : ''}</p>` : `<h2>You have finished every lesson written so far</h2><p>Keep what you learned with adaptive practice. The next weeks are being written.</p><p class="row"><a class="btn" href="#practice">Practise now</a></p>`}</section>
      <section class="panel"><h2>Where to focus</h2>${weak.length ? `<p>Practice gives these topics more questions.</p><div class="list">${weak.map(([k, m]) => `<a class="mrow" href="#practice-${k}"><span>${esc(I.skills[k])}</span>${meter(m.score, `Mastery ${pct(m.score)}`)}<span class="mono">${pct(m.score)}</span></a>`).join('')}</div>` : `<p>${Object.keys(st().q).length ? 'No weak topic so far. Topics below 80% will appear here after six answers.' : 'Answer a few questions, and your weakest topics will appear here. Practice then favours them.'}</p>`}
        <p>${due ? `<b>${due}</b> question${due > 1 ? 's are' : ' is'} due for review.` : 'Nothing is due for review today.'}</p><p class="row"><a class="btn ghost" href="#practice">Open practice</a></p></section></div>`;
  },

  async course(_, week) {
    const I = index();
    main.innerHTML = `<h1 tabindex="-1">Course</h1><p>24 weeks, networking first. ${I.report.days} of ${TOTAL} days are written. Every day is open, so you can jump ahead.</p>
      <p><label class="field search">Search lessons<input id="cs" type="search" placeholder="subnet, ARP, handshake"></label></p><div id="cl"></div>`;
    const draw = q => {
      const hit = I.days.filter(d => !q || (d.title + ' ' + d.goal + ' ' + I.skills[d.skill]).toLowerCase().includes(q));
      $('#cl').innerHTML = I.weeks.map((w, i) => {
        const ds = hit.filter(d => d.week === i + 1), has = I.days.some(d => d.week === i + 1);
        if (q && !ds.length) return '';
        return `<section id="w${i + 1}" class="week"><h2>Week ${i + 1}: ${esc(w)}</h2>${has ? `<div class="list">${ds.map(d => `<a class="drow" href="#day-${d.day}"><span class="mono">${d.day}</span><span><b>${esc(d.title)}</b><small>${esc(I.skills[d.skill])}</small></span><span class="mono">${doneDay(d.day) ? pct(score(d.day)) : st().days[d.day]?.read ? 'Read' : ''}</span></a>`).join('')}</div>` : '<p class="soft">Not written yet.</p>'}</section>`;
      }).join('') || '<p>No lesson matches. Try a shorter word.</p>';
    };
    draw('');
    $('#cs').oninput = e => draw(e.target.value.trim().toLowerCase());
    if (week) $('#w' + week)?.scrollIntoView();
  },

  async day(_, n) {
    const meta = ready(n);
    if (!meta) { main.innerHTML = `<h1 tabindex="-1">Day ${esc(n)} is not written yet</h1><p>The course is written through day ${index().report.days}.</p><p><a class="btn" href="#course">Open course</a></p>`; return; }
    const d = await loadDay(n), s = () => st().days[n] || {}, L = LABS.find(l => l.id === d.lab);
    main.innerHTML = `<article class="lesson"><p class="crumb"><a href="#week-${d.week}">Week ${d.week}: ${esc(index().weeks[d.week - 1])}</a></p><h1 tabindex="-1">${esc(d.title)}</h1><p class="lead">${esc(d.goal)}</p>
      <p class="small">Day ${n}, about ${estimate(meta)} minutes. ${d.tags.map(objLabel).map(esc).join('. ')}.</p>
      ${lessonBody(d.body)}
      <section class="panel"><h2>Do it</h2><p>${fmt(d.task)}</p>${L ? `<p><a class="btn ghost" href="#lab-${L.id}">Open ${esc(L.title)}</a></p>` : ''}<label class="inline"><input type="checkbox" id="tk" ${s().task ? 'checked' : ''}> I have done this</label></section>
      <h2>Words to keep</h2><dl class="terms">${d.terms.map(([t, x]) => `<div><dt>${esc(t)}</dt><dd>${esc(x)}</dd></div>`).join('')}</dl>
      <p class="row"><button class="btn" id="qz">${s().done ? 'Retake' : 'Start'} the 12 questions</button>${s().done ? `<span class="small">Best score ${pct(s().score)}</span>` : ''}</p>
      <nav class="row between" aria-label="Lessons">${n > 1 ? `<a href="#day-${n - 1}">Day ${n - 1}: ${esc(ready(n - 1).title)}</a>` : '<span></span>'}${ready(n + 1) ? `<a href="#day-${n + 1}">Day ${n + 1}: ${esc(ready(n + 1).title)}</a>` : ''}</nav></article>`;
    $('#tk').onchange = e => store.day(n, { task: e.target.checked ? 1 : 0 });
    $('#qz').onclick = () => { store.day(n, { read: 1 }); quiz.begin({ title: `Day ${n}: ${d.title}`, kind: 'day', day: n, back: 'day-' + n, qs: d.qs }); };
  },

  async practice(_, skill) {
    const qs = await questions(), I = index(), sk = skillStats(qs), seen = qs.filter(q => st().q[q.id]), due = qs.filter(q => store.isDue(q.id));
    const order = Object.entries(sk).filter(([, m]) => m.of >= store.ENOUGH).sort((a, b) => (a[1].n >= store.ENOUGH ? a[1].score : 2) - (b[1].n >= store.ENOUGH ? b[1].score : 2));
    const secReady = I.security.domains.filter(d => I.report.security.find(x => x.id === d.id).questions >= d.weight * 1.5).length;
    main.innerHTML = `<h1 tabindex="-1">Practice</h1><p>Each session draws from what you have studied. Weak topics, recent mistakes and questions due for review come up more often.</p>
      <section class="panel"><h2>Adaptive session</h2>${seen.length ? `<p>${due.length} due for review, ${seen.length} questions seen so far.</p><p class="row"><button class="btn" data-n="15">Practise 15 questions</button><button class="btn ghost" data-n="30">Practise 30</button></p>` : `<p>Finish your first daily assessment to unlock this. It needs a few answers to know what to repeat.</p><p class="row"><a class="btn" href="#day-${nextDay() || 1}">Open day ${nextDay() || 1}</a></p>`}<p class="soft" id="mix"></p></section>
      <section><h2>By topic</h2><div class="list">${order.map(([k, m]) => `<div class="mrow three" id="sk-${k}"><span>${esc(I.skills[k])}</span>${meter(m.score || 0, m.n ? `Mastery ${pct(m.score)}` : 'Not started')}<span class="mono">${m.n ? pct(m.score) : 'New'}</span><button class="btn ghost sm" data-s="${k}">Practise ${Math.min(12, m.of)}</button></div>`).join('')}</div></section>
      <section class="panel"><h2>Mock exams</h2><p><b>Networking mock.</b> 60 questions in 60 minutes from the lessons written so far, weighted by the CCNA domains that have enough questions. No feedback until the end.</p><p class="row"><button class="btn" id="nx">Start networking mock</button></p>
        <p><b>Security+ mock.</b> ${I.security.questions} questions in ${I.security.minutes} minutes, weighted like the real exam. ${secReady === 5 ? '' : 'It opens when the security weeks are written, because a mock without all five domains would mislead you.'}</p>${secReady === 5 ? '<p class="row"><button class="btn" id="sx">Start Security+ mock</button></p>' : ''}
        ${st().exams.length ? `<h3>Past results</h3><div class="scroll"><table><thead><tr><th>Date</th><th>Exam</th><th>Score</th></tr></thead><tbody>${[...st().exams].reverse().slice(0, 10).map(e => `<tr><td>${new Date(e.t).toLocaleDateString()}</td><td>${esc(e.name)}</td><td>${+e.right}/${+e.of} (${pct(e.right / e.of)})</td></tr>`).join('')}</tbody></table></div>` : ''}</section>`;
    const go = (n, k) => { const p = store.pickRevision(qs, sk, n, k); if (p.length) quiz.begin({ title: k ? 'Practice: ' + I.skills[k] : 'Adaptive practice', kind: 'practice', back: 'practice', qs: p }); };
    $$('[data-n]').forEach(b => b.onclick = () => go(+b.dataset.n));
    $$('[data-s]').forEach(b => b.onclick = () => go(12, b.dataset.s));
    const w = order.find(([, m]) => m.n >= store.ENOUGH && m.score < 0.8);
    if (w) $('#mix').textContent = `Right now ${I.skills[w[0]]} gets the most weight, because you are at ${pct(w[1].score)}.`;
    const mock = (name, doms, of, count, min) => {
      const ok = doms.map(d => ({ ...d, pool: qs.filter(q => of(q) === d.id) })).filter(d => d.pool.length >= 12), sum = ok.reduce((s, d) => s + d.weight, 0);
      const out = ok.flatMap(d => d.pool.sort(() => Math.random() - 0.5).slice(0, Math.round(count * d.weight / sum)));
      // Small pools can leave a gap, so top up from what is left.
      const rest = ok.flatMap(d => d.pool).filter(q => !out.includes(q)).sort(() => Math.random() - 0.5);
      const set = [...out, ...rest].slice(0, count);
      quiz.begin({ title: name, kind: 'exam', back: 'practice', ends: Date.now() + min * 6e4, qs: set.sort(() => Math.random() - 0.5) });
    };
    $('#nx').onclick = () => mock('Networking mock', I.ccna.domains, q => q.tag, 60, 60);
    if ($('#sx')) $('#sx').onclick = () => mock('Security+ mock', I.security.domains, q => q.tag[0], I.security.questions, I.security.minutes);
    if (skill && $('#sk-' + skill)) { $('#sk-' + skill).classList.add('hl'); $('#sk-' + skill).scrollIntoView({ block: 'center' }); }
  },

  labs() {
    main.innerHTML = `<h1 tabindex="-1">Labs</h1><p>Reading about a protocol is not enough. Each lab makes you predict, then shows you what happens.</p>
      <div class="list">${LABS.map(l => `<a class="drow" href="#lab-${l.id}"><span class="mono">Day ${l.from}</span><span><b>${esc(l.title)}</b><small>${esc(l.about)}</small></span><span class="mono">${st().labs[l.id]?.done ? 'Used' : ''}</span></a>`).join('')}</div>
      <h2>Coming with later weeks</h2><div class="list">${LATER.map(([t, d, a]) => `<div class="drow soft"><span class="mono">Day ${d}</span><span><b>${t}</b><small>${a.replace('&', '&amp;')}</small></span><span></span></div>`).join('')}</div>`;
  },
  lab(id) {
    const L = LABS.find(l => l.id === id);
    if (!L) return views.labs();
    main.innerHTML = `<p class="crumb"><a href="#labs">Labs</a></p><h1 tabindex="-1">${esc(L.title)}</h1><p>${esc(L.about)}${ready(L.from) ? ` <a href="#day-${L.from}">Lesson: day ${L.from}</a>` : ''}</p><div id="lab"></div>`;
    L.mount($('#lab'));
  },

  async progress() {
    const qs = await questions(), I = index(), sk = skillStats(qs), S = st(), days = Object.values(S.days).filter(d => d.done).length;
    const tot = Object.values(S.q).reduce((a, [, r, w]) => [a[0] + r, a[1] + w], [0, 0]), n = tot[0] + tot[1];
    const dom = (list, of) => list.map(d => { const m = store.mastery(qs.filter(q => of(q) === d.id)), w = I.report[of === secOf ? 'security' : 'ccna'].find(x => x.id === d.id).questions; return `<tr><td>${esc(d.name)}</td><td>${d.weight}%</td><td>${w}</td><td>${m.n}</td><td>${m.n >= store.ENOUGH ? pct(m.score) : 'Too few answers'}</td></tr>`; }).join('');
    const secOf = q => /^\d/.test(q.tag) ? q.tag[0] : '', ccOf = q => q.tag;
    const head = '<thead><tr><th>Domain</th><th>Exam weight</th><th>Questions written</th><th>You answered</th><th>Mastery</th></tr></thead>';
    main.innerHTML = `<h1 tabindex="-1">Progress</h1><dl class="nums"><div><dt>Days completed</dt><dd>${days} of ${TOTAL}</dd></div><div><dt>Answers given</dt><dd>${n.toLocaleString('en')}</dd></div><div><dt>Correct overall</dt><dd>${n ? pct(tot[0] / n) : 'None yet'}</dd></div></dl>
      <h2>Mastery by topic</h2><p>Your latest answer to a question counts most, so this moves when you improve.</p><div class="list">${Object.entries(sk).map(([k, m]) => `<a class="mrow" href="#practice-${k}"><span>${esc(I.skills[k])}<small>${m.n} of ${m.of} questions seen</small></span>${meter(m.score || 0, m.n ? `Mastery ${pct(m.score)}` : 'Not started')}<span class="mono">${m.n ? pct(m.score) : 'New'}</span></a>`).join('')}</div>
      <h2>CCNA 200-301 v2.0</h2><div class="scroll"><table class="num">${head}<tbody>${dom(I.ccna.domains, ccOf)}</tbody></table></div>
      <h2>Security+ SY0-801</h2><div class="scroll"><table class="num">${head}<tbody>${dom(I.security.domains, secOf)}</tbody></table></div><p class="small">Security questions arrive with weeks 11 to 24. The few listed now come from networking lessons.</p>
      <h2>Reset</h2><div id="rs"><p class="row"><button class="btn ghost" id="r1">Reset all progress</button></p></div>`;
    $('#r1').onclick = () => { $('#rs').innerHTML = '<p>This deletes every answer, score and lab result. It cannot be undone.</p><p class="row"><button class="btn danger" id="r2">Delete my progress</button><button class="btn ghost" id="r3">Keep my progress</button></p>'; $('#r3').focus(); $('#r2').onclick = () => { store.reset(); quiz.discard(); location.hash = 'today'; }; $('#r3').onclick = () => views.progress(); };
  },

  async glossary() {
    const T = (await loadAll()).flatMap(d => d.terms.map(([t, x]) => [t, x, d.day])).sort((a, b) => a[0].localeCompare(b[0]));
    main.innerHTML = `<h1 tabindex="-1">Glossary and references</h1><p>${T.length} terms, each linked to the lesson that explains it.</p><p><label class="field search">Search terms<input id="gs" type="search" placeholder="MTU, duplex, prefix"></label></p><dl class="terms" id="gl"></dl>
      <h2>Primary references</h2><p>Check exam details here before you book. This course paraphrases the objectives and is not affiliated with any of these organisations.</p><div class="list">${[['CompTIA Security+', 'https://www.comptia.org/certifications/security', 'Official SY0-801 objectives and exam details'], ['Cisco CCNA v2.0 exam topics', 'https://learningnetwork.cisco.com/s/ccna-v2-exam-topics', 'First testing date: February 3, 2027'], ['Wireshark documentation', 'https://www.wireshark.org/docs/', 'User guide and display filter reference'], ['MITRE ATT&CK', 'https://attack.mitre.org/', 'Tactics and techniques seen in real intrusions'], ['NIST Cybersecurity Framework 2.0', 'https://www.nist.gov/cyberframework', 'Govern, Identify, Protect, Detect, Respond, Recover'], ['OWASP Top 10:2025', 'https://owasp.org/Top10/2025/', 'The most critical web application risks']].map(([t, u, x]) => `<a class="drow two" href="${u}" target="_blank" rel="noopener"><span><b>${esc(t)}</b><small>${x}</small></span></a>`).join('')}</div>`;
    const draw = q => $('#gl').innerHTML = T.filter(t => (t[0] + t[1]).toLowerCase().includes(q)).map(([t, x, d]) => `<div><dt>${esc(t)}</dt><dd>${esc(x)} <a href="#day-${d}">Day ${d}</a></dd></div>`).join('') || '<p>No term matches. Try fewer letters.</p>';
    draw(''); $('#gs').oninput = e => draw(e.target.value.trim().toLowerCase());
  }
};
views.week = (_, n) => views.course(_, n);
views.quiz = () => quiz.view(main);

let first = true, seq = 0;
async function route() {
  const h = decodeURIComponent(location.hash.slice(1)) || 'today', m = h.match(/^([a-z]+)(?:-([a-z0-9]+))?$/) || [], name = views[m[1]] ? m[1] : 'today', arg = m[2], id = ++seq;
  if (h === 'main') return;
  quiz.leave();
  const tab = { day: 'course', week: 'course', lab: 'labs', quiz: 'practice' }[name] || name;
  $$('nav.top a').forEach(a => a.getAttribute('href') === '#' + tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('#menu').setAttribute('aria-expanded', 'false');
  if (name !== 'week') scrollTo(0, 0);
  try {
    if (!index()) await loadIndex();
    if (id !== seq) return;
    main.classList.toggle('narrow', ['day', 'quiz', 'practice', 'progress', 'course', 'week', 'labs', 'glossary'].includes(name));
    await views[name](arg, /^\d+$/.test(arg) ? +arg : arg);
  } catch (e) {
    console.error(e);
    main.innerHTML = '<h1 tabindex="-1">This page did not load</h1><p>The lesson files could not be reached. Check your connection, then try again.</p><p><button class="btn" id="retry">Try again</button></p>';
    $('#retry').onclick = route;
  }
  if (!first) $('h1', main)?.focus({ preventScroll: true });
  first = false;
}
const foot = () => $('#saved').textContent = store.saveStatus();
store.onChange(foot);
addEventListener('hashchange', route);
$('#menu').onclick = e => { const o = e.currentTarget.getAttribute('aria-expanded') !== 'true'; e.currentTarget.setAttribute('aria-expanded', o); if (o) $('nav.top a').focus(); };
addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('#menu').getAttribute('aria-expanded') === 'true') { $('#menu').setAttribute('aria-expanded', 'false'); $('#menu').focus(); }
  if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) { const s = $('input[type=search]'); if (s) { e.preventDefault(); s.focus(); } }
});
foot();
route();
store.connect().then(() => { if (/^#?(today|progress|practice)?$/.test(location.hash)) route(); });
