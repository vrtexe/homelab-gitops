/* One request a minute to /api/data fills the page. The app links come from apps.json and need no data. */
const $ = (s, e = document) => e.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
const MINUTE = 60e3, HOUR = 60 * MINUTE, OLD = 3 * MINUTE;
/* The servers in the order of the page. An unknown one comes last with its own name */
const NODES = { 'vm-control-plane-1': 'control plane', 'vm-node-1': 'worker', oracle: 'Oracle' };
const order = n => (Object.keys(NODES).indexOf(n.name) + 1) || 99;
let config = { apps: [], backups: {} }, data = null, loaded = 0, tab = 'All';

/* ---- time: ages are counted on the clock of the server ---- */
const now = () => data.time + (Date.now() - loaded);
const ago = t => { const m = Math.max(0, Math.round((now() - t) / MINUTE)); return m < 1 ? 'just now' : m < 60 ? `${m} min` : m < 48 * 60 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} days` };
const clockTime = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const percent = v => `${Math.round(v * 100)}<small>%</small>`;

/* ---- state of a check: up, down or unknown. A result that is too old counts as unknown. ---- */
const found = key => data?.checks?.find(c => c.key == key);
const state = c => !c || c.ok == null || now() - c.time > (c.group == 'backups' ? 2.5 * HOUR : 15 * MINUTE) ? 'unknown' : c.ok ? 'up' : 'down';
const title = c => config.apps.find(a => a.check == c.key)?.name || (config.backups[c.key] ? `Backup ${config.backups[c.key]}` : `${c.group}: ${c.name}`);
const down = c => c.since ? `down ${ago(c.since)}` : 'down';

/* ---- apps ---- */
function tile(a, more = '') {
  const c = a.check && found(a.check), s = a.check ? state(c) : '';
  const icon = a.icon ? `<img src="/icons/${esc(a.icon)}" alt="" data-letter="${esc(a.name[0])}">` : `<b aria-hidden="true">${esc(a.name[0].toUpperCase())}</b>`;
  const text = down(c || {});
  return `<a class="${s}" href="${esc(a.url)}"${more}><span class="icon">${icon}${s && '<i></i>'}</span><span><strong>${esc(a.name)}</strong><small>${s == 'down' ? text[0].toUpperCase() + text.slice(1) : esc(a.description)}</small></span><span class="sr">${{ up: 'works', unknown: 'state unknown' }[s] || ''}</span></a>`;
}
/* A missing icon file becomes a letter, like an app without an icon */
document.addEventListener('error', e => { if (e.target.dataset?.letter) { const b = document.createElement('b'); b.textContent = e.target.dataset.letter.toUpperCase(); e.target.replaceWith(b) } }, true);

function drawApps() {
  const rest = config.apps.filter(a => !a.favourite);
  $('#favourites .tiles').innerHTML = config.apps.filter(a => a.favourite).map(a => tile(a)).join('');
  $('#apps .tiles').innerHTML = rest.filter(a => tab == 'All' || a.group == tab).map(a => tile(a)).join('');
  $('main').classList.toggle('long', rest.length > 20);
}
function drawTabs() {
  const groups = ['All', ...new Set(config.apps.filter(a => !a.favourite).map(a => a.group))];
  $('.tabs').insertAdjacentHTML('beforeend', groups.map(g => `<label><input type="radio" name="group" value="${esc(g)}"${g == tab ? ' checked' : ''}><span>${esc(g)}</span></label>`).join(''));
  $('.tabs').onchange = e => { tab = e.target.value; drawApps() };
}

/* ---- blocks: each one returns its content, or nothing when its source has no current answer ---- */
const row = (name, value, cls = '') => `<li class="${cls}"><span>${esc(name)}</span><b>${value}</b></li>`;
function curve(points, cls) {
  const start = data.time - 6 * HOUR;
  return `<path class="${cls}" d="${points.map((p, i) => `${i && p[0] - points[i - 1][0] < 11 * MINUTE ? 'L' : 'M'}${((p[0] - start) / (6 * HOUR) * 200).toFixed(1)} ${(100 - Math.min(1, p[1]) * 100).toFixed(1)}`).join('')}"/>`;
}
const BLOCKS = {
  checks(el) {
    if (!data.checks?.length) return;
    // A check that this page expects and Gatus does not know, for example after a restart of Gatus, counts as unknown
    const expected = new Set([...config.apps.map(a => a.check).filter(Boolean), ...Object.keys(config.backups)]);
    const list = [...data.checks, ...[...expected].filter(k => !found(k)).map(key => ({ key }))];
    const of = s => list.filter(c => state(c) == s), bad = of('down'), old = of('unknown');
    el.classList.toggle('bad', bad.length > 0);
    return `<p class="big">${of('up').length}<small>/${list.length}</small></p><p class="note">${[bad.slice(0, 3).map(c => `${esc(title(c))} ${down(c)}`).join(', ') + (bad.length > 3 ? ` and ${bad.length - 3} more` : ''), old.length ? `${old.length} without a current result` : ''].filter(Boolean).join('. ') || 'All checks are good.'}</p>`;
  },
  servers() {
    if (!data.servers?.length) return;
    return `<div class="nodes">${data.servers.sort((a, b) => order(a) - order(b)).map(n => {
      const name = esc(NODES[n.name] || n.name), last = n.memory.at(-1), cpu = n.cpu.at(-1);
      if (!last || data.time - last[0] > 12 * MINUTE) return `<div class="node"><h3>${name}</h3><p class="empty">No figures${last ? ` since ${clockTime(last[0])}` : ''}.</p></div>`;
      return `<div class="node"><h3>${name}</h3><p class="figures"><span><b class="big">${percent(last[1])}</b><i class="key"></i>Memory</span><span><b class="big">${cpu ? percent(cpu[1]) : '–'}</b><i class="key cpu"></i>CPU</span></p><svg class="curve" viewBox="0 0 200 100" preserveAspectRatio="none" role="img" aria-label="Memory and CPU in the last 6 hours"><path class="grid" d="M0 .5H200M0 50H200M0 99.500H200"/>${curve(n.memory, 'mem')}${curve(n.cpu, 'cpu')}</svg></div>`;
    }).join('')}</div><p class="span">Last 6 hours</p>`;
  },
  backups(el) {
    if (!data.checks) return;
    const keys = new Set([...Object.keys(config.backups), ...data.checks.filter(c => c.group == 'backups').map(c => c.key)]);
    const rows = [...keys].map(k => { const c = found(k); return { name: config.backups[k] || c.name, c, s: state(c) } });
    const bad = rows.filter(r => r.s == 'down').length, old = rows.filter(r => r.s == 'unknown').length;
    el.classList.toggle('bad', bad > 0);
    return `<p class="big">${bad ? `${bad} failed` : old ? 'Not sure' : 'All good'}</p>${old ? `<p class="note">${old} of ${rows.length} without a current report</p>` : ''}<ul>${rows.map(r => row(r.name, { up: 'good', down: r.c?.since ? `failed ${ago(r.c.since)}` : 'failed', unknown: 'no report' }[r.s], r.s == 'down' ? 'bad' : '')).join('')}</ul>`;
  },
  memory() {
    const list = data.memory; if (!list?.length) return;
    return `<ul>${list.map(m => `<li><span title="${esc(m.name)}">${esc(m.name)}</span><svg class="bar" aria-hidden="true"><rect width="${Math.max(2, m.value / list[0].value * 100)}%" height="9" rx="4.500"/></svg><b>${(m.value / 1e9).toFixed(1)} GB</b></li>`).join('')}</ul>`;
  },
  volumes() {
    const [v] = data.volumes || [], [d] = data.disks || []; if (!v) return;
    return `<p class="big">${percent(v.value)}</p><p class="note">${esc(v.name)}, the fullest of ${data.volumes.length}</p>${d ? `<p class="note">Fullest server disk: ${Math.round(d.value * 100)}%</p>` : ''}`;
  },
  restarts() {
    const list = data.restarts; if (!list || list[0] === null) return;
    return `<p class="big">${list.reduce((s, r) => s + r.value, 0)}</p><p class="note">in 24 hours${list.length ? ': ' + list.slice(0, 3).map(r => esc(r.name)).join(', ') + (list.length > 3 ? ' and more' : '') : ''}</p>`;
  },
};
const SOURCE = { checks: 'Gatus', backups: 'Gatus' };
function draw() {
  if (data && Date.now() - loaded > OLD) data = null;
  drawApps();
  for (const [id, block] of Object.entries(BLOCKS)) {
    const el = $('#' + id); el.classList.remove('bad');
    $('.body', el).innerHTML = data && block(el) || (loaded || failed ? `<p class="empty">${data ? `No current answer from ${SOURCE[id] || 'VictoriaMetrics'}.` : 'No data.'}</p>` : '');
  }
}

/* ---- loading ---- */
let failed = false;
function hint(text) { $('#hint').hidden = !text; $('#hint span').textContent = text }
async function load() {
  try {
    const r = await fetch('/api/data', { signal: AbortSignal.timeout(20e3) });
    if (r.status == 401) { failed = true; hint('Your login has ended, so the values are no longer updated.') }
    else if (!r.ok) throw r.status;
    else { data = await r.json(); loaded = Date.now(); failed = false; hint('') }
  } catch { failed = true; hint(`No connection to the start page${loaded ? ` since ${clockTime(loaded)}` : ''}. The links still work.`) }
  draw();
}
$('#hint button').onclick = () => location.reload();
let asked = 0;
const refresh = () => { if (document.hidden || Date.now() - asked < MINUTE - 1e3) return; asked = Date.now(); load() };
setInterval(refresh, 5e3);
document.addEventListener('visibilitychange', refresh);

/* ---- clock, light and dark ---- */
function clock() { const d = new Date; $('#time').textContent = clockTime(d); $('#date').textContent = d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) }
clock(); setInterval(clock, 5e3);
const MODES = { auto: ['Auto', '<circle cx="12" cy="12" r="8.500"/><path d="M12 3.500a8.500 8.500 0 0 1 0 17z" fill="currentColor"/>'], light: ['Light', '<circle cx="12" cy="12" r="4"/><path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400"/>'], dark: ['Dark', '<path d="M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z"/>'] };
function drawTheme() { const [name, path] = MODES[theme.get()] || MODES.auto; $('#theme').innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg><span class="sr">Colours:</span>${name}`; $('#theme').title = 'Colours: automatic, light or dark' }
$('#theme').onclick = () => { const all = Object.keys(MODES); theme.set(all[(all.indexOf(theme.get()) + 1) % 3]); drawTheme() };
drawTheme();

/* ---- search: type anywhere, arrows choose, Enter opens ---- */
const q = $('#q'), box = $('#hits'); let hits = [], at = 0;
function drawHits() {
  const s = q.value.trim().toLowerCase();
  const rank = a => { const n = a.name.toLowerCase(); return n.startsWith(s) ? 0 : n.includes(' ' + s) ? 1 : n.includes(s) ? 2 : `${a.description} ${a.group}`.toLowerCase().includes(s) ? 3 : 9 };
  hits = s ? config.apps.map(a => [rank(a), a]).filter(h => h[0] < 9).sort((a, b) => a[0] - b[0]).slice(0, 6).map(h => h[1]) : [];
  box.hidden = !s; q.setAttribute('aria-expanded', !!s);
  box.innerHTML = hits.map((a, i) => tile(a, ` role="option" tabindex="-1" id="hit${i}" aria-selected="${i == at}"`)).join('') || '<p>No app with this name.</p>';
  hits.length ? q.setAttribute('aria-activedescendant', 'hit' + at) : q.removeAttribute('aria-activedescendant');
}
q.oninput = () => { at = 0; drawHits() };
q.onkeydown = e => {
  if (/^Arrow(Down|Up)$/.test(e.key)) { e.preventDefault(); if (hits.length) at = (at + (e.key == 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; drawHits() }
  if (e.key == 'Enter' && hits[at]) location.href = hits[at].url;
  if (e.key == 'Escape') { q.value = ''; drawHits() }
};
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target == q) return;
  if (e.key == '/') { e.preventDefault(); q.focus() } else if (/^[a-z0-9]$/i.test(e.key)) q.focus();
});
document.addEventListener('click', e => { if (!e.target.closest('.search')) { q.value = ''; drawHits() } });

fetch('/apps.json').then(r => r.json()).then(c => { config = c; drawTabs(); draw() }).catch(() => hint('The list of apps did not load.'));
refresh();
