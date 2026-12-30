// The word book on the page: marks technical words and shows their meaning when tapped, clicked or opened by keyboard.
import { esc } from './ui.js';

let list = [], byForm = new Map(), re = null, box = null, opener = null;
export const book = () => list;
const low = f => f === f.toLowerCase() && /^[a-z]/.test(f);

export function setWords(w) {
  list = w;
  w.forEach(x => x.forms.forEach(f => { byForm.set(f, x); if (low(f)) byForm.set(f[0].toUpperCase() + f.slice(1), x); }));
  const q = s => s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
  // Longest first, so "SYN-ACK" wins over "SYN". "switch off" and similar are verbs, not the device.
  re = new RegExp('(' + [...byForm.keys()].sort((a, b) => b.length - a.length).map(q).join('|') + ')(?![A-Za-z0-9])', 'g');
}

const SKIP = 'h1,h2,h3,code,pre,a,button,input,select,summary,svg,kbd,dt,.w,.mono,.pkts,.term,.hex,.rules,.rt,.ports,.tabs,.cmds>div>code,#lab label';
const FIG = 'figure,table,.cmds,.stack-fig';

// Marks a short name once in each section and once in each figure. Ordinary words are marked once in a lesson.
export function explain(root, day = 999) {
  const nodes = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode(n) {
    if (n.nodeType === 3) return NodeFilter.FILTER_ACCEPT;
    if (n.tagName === 'H2') nodes.push(null);
    return n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
  } });
  while (walk.nextNode()) nodes.push(walk.currentNode);
  const once = new Set(), figs = new Map();
  let section = new Set();
  for (const n of nodes) {
    if (!n) { section = new Set(); continue; }
    const text = n.nodeValue, fig = n.parentElement.closest(FIG);
    let seen = section;
    if (fig) { if (!figs.has(fig)) figs.set(fig, new Set()); seen = figs.get(fig); }
    let at = 0, out = null, m;
    re.lastIndex = 0;
    while ((m = re.exec(text))) {
      const f = m[1], x = byForm.get(f), end = m.index + f.length, prev = text[m.index - 1] || ' ';
      const verb = /^switch$/i.test(f) && /^ (off|on|it|itself|them|to)\b/.test(text.slice(end));
      const plain = low(x.forms[0]);
      if (/[A-Za-z0-9.-]/.test(prev) || verb || (x.from && day < x.day) || (plain ? once : seen).has(x)) continue;
      (plain ? once : seen).add(x);
      out ||= document.createDocumentFragment();
      out.append(text.slice(at, m.index));
      const s = document.createElement('span');
      s.className = 'w'; s.tabIndex = 0; s.setAttribute('role', 'button'); s.setAttribute('aria-haspopup', 'dialog'); s.dataset.w = f; s.textContent = f;
      out.append(s);
      at = end;
    }
    if (out) { out.append(text.slice(at)); n.replaceWith(out); }
  }
}

// Labs redraw themselves, so mark new text after each redraw.
let eye = null;
export function watch(root) {
  eye?.disconnect();
  const run = () => { explain(root); eye.takeRecords(); };
  eye = new MutationObserver(run);
  eye.observe(root, { childList: true, subtree: true });
  run();
}

function show(el) {
  const x = byForm.get(el.dataset.w);
  hideWord();
  opener = el;
  box = document.createElement('div');
  box.id = 'word'; box.tabIndex = -1; box.setAttribute('role', 'dialog');
  const name = low(x.forms[0]) ? x.forms[0][0].toUpperCase() + x.forms[0].slice(1) : x.forms[0];
  box.setAttribute('aria-label', 'Meaning of ' + name);
  const here = location.hash === '#day-' + x.day;
  box.innerHTML = `<p class="wt"><b>${esc(name)}</b>${x.full ? `<span>${esc(x.full)}</span>` : ''}</p><p>${esc(x.say)}</p>
    <p class="wf">${here ? '<span class="small">You are learning this today.</span>' : x.day ? `<a href="#day-${x.day}">Learn more on day ${x.day}</a>` : '<span class="small">A later week teaches this.</span>'}<button class="btn ghost sm" type="button">Close</button></p>`;
  document.body.append(box);
  el.setAttribute('aria-expanded', 'true');
  if (matchMedia('(min-width:768px)').matches) {
    const r = el.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, up = r.bottom + h + 16 > innerHeight && r.top > h + 80;
    box.style.left = Math.max(12, Math.min(r.left + scrollX - 12, document.documentElement.clientWidth - w - 12)) + 'px';
    box.style.top = (up ? r.top - h - 8 : r.bottom + 8) + scrollY + 'px';
  }
  box.focus({ preventScroll: true });
}
export function hideWord(back) {
  if (!box) return;
  const o = opener;
  box.remove(); box = opener = null;
  o?.removeAttribute('aria-expanded');
  if (back && o?.isConnected) o.focus({ preventScroll: true });
}

// Capture phase, so a tap on a word does not also choose an answer or press a shortcut of the page below.
document.addEventListener('click', e => {
  const w = e.target.closest('.w');
  if (w) { e.preventDefault(); e.stopPropagation(); opener === w ? hideWord(true) : show(w); }
  else if (box && (!box.contains(e.target) || e.target.closest('button'))) hideWord(box.contains(e.target));
}, true);
document.addEventListener('keydown', e => {
  const w = e.target.closest?.('.w');
  if (w && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); show(w); }
  else if (box && e.key === 'Escape') { e.stopPropagation(); hideWord(true); }
  else if (box?.contains(e.target)) e.stopPropagation();
}, true);
document.addEventListener('focusin', e => { if (box && !box.contains(e.target) && e.target !== opener) hideWord(); });
