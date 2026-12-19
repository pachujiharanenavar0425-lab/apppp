(() => {
'use strict';

/* ---------- State & storage ---------- */
const KEY = 'voltwise.v1';
const DEFAULTS = { appliances: [], readings: [], settings: { rate: 6, fixed: 0, currency: 'Rs.' } };
let state = load();

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.appliances) && Array.isArray(s.readings)) {
      return { appliances: s.appliances, readings: s.readings, settings: { ...DEFAULTS.settings, ...(s.settings || {}) } };
    }
  } catch (e) { /* ignore corrupt data */ }
  return structuredClone(DEFAULTS);
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { toast('Could not save. Browser storage may be full or blocked.'); }
}

/* ---------- Helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v, d = 2) => Number(v).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
const money = v => `${esc(state.settings.currency)} ${num(v, 2)}`;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const kwh = a => (a.watts * a.qty * a.hours * a.days) / 1000;
const total = () => state.appliances.reduce((s, a) => s + kwh(a), 0);
const bill = units => units > 0 ? units * state.settings.rate + state.settings.fixed : 0;
const COLORS = ['#0b7a75', '#f5a300', '#c8442b', '#3b5b7a', '#7d8f3a', '#8e5ba6', '#5f6b73'];
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const monthIdx = ym => { const [y, m] = ym.split('-').map(Number); return y * 12 + (m - 1); };
const monthLabel = i => `${MONTHS[i % 12]} ${Math.floor(i / 12)}`;

let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ---------- Charts (plain SVG) ---------- */
function donut(items) {
  const sum = items.reduce((s, i) => s + i.value, 0);
  if (!sum) return '';
  const r = 70, c = 2 * Math.PI * r; let off = 0;
  const arcs = items.map((it, i) => {
    const len = (it.value / sum) * c;
    const seg = `<circle r="${r}" cx="100" cy="100" fill="none" stroke="${COLORS[i % COLORS.length]}" stroke-width="34"
      stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-off}" transform="rotate(-90 100 100)"/>`;
    off += len; return seg;
  }).join('');
  return `<svg viewBox="0 0 200 200" role="img" aria-label="Share of monthly energy by appliance">${arcs}</svg>`;
}
function legend(items) {
  const sum = items.reduce((s, i) => s + i.value, 0);
  return `<ul class="legend">${items.map((it, i) =>
    `<li><i style="background:${COLORS[i % COLORS.length]}"></i><span>${esc(it.label)}</span><span>${num(it.value)} kWh (${num(it.value / sum * 100, 0)}%)</span></li>`).join('')}</ul>`;
}
function lineChart(points, trend) {
  const W = 640, H = 260, L = 48, R = 16, T = 16, B = 34;
  const all = points.concat(trend ? [trend] : []);
  const xs = all.map(p => p.x), ys = all.map(p => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y1 = Math.max(...ys) * 1.15 || 1;
  const sx = x => L + (x1 === x0 ? (W - L - R) / 2 : (x - x0) / (x1 - x0) * (W - L - R));
  const sy = y => T + (1 - y / y1) * (H - T - B);
  let g = '';
  for (let i = 0; i <= 4; i++) {
    const v = y1 * i / 4, y = sy(v);
    g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="#d9e1e5"/><text x="${L - 6}" y="${y + 4}" text-anchor="end">${num(v, 0)}</text>`;
  }
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x)},${sy(p.y)}`).join(' ');
  const dots = points.map(p => `<circle cx="${sx(p.x)}" cy="${sy(p.y)}" r="4.5" fill="#0b7a75"/>`).join('');
  const labels = all.map(p => `<text x="${sx(p.x)}" y="${H - 10}" text-anchor="middle">${esc(monthLabel(p.x))}</text>`).join('');
  let t = '';
  if (trend) {
    const last = points[points.length - 1];
    t = `<line x1="${sx(last.x)}" y1="${sy(last.y)}" x2="${sx(trend.x)}" y2="${sy(trend.y)}" stroke="#f5a300" stroke-width="3" stroke-dasharray="6 5"/>
         <circle cx="${sx(trend.x)}" cy="${sy(trend.y)}" r="6" fill="#fff" stroke="#f5a300" stroke-width="3"/>`;
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Monthly meter readings in kWh">${g}
    <path d="${path}" fill="none" stroke="#0b7a75" stroke-width="3"/>${t}${dots}${labels}</svg>`;
}

/* ---------- Views ---------- */
const views = {};

views.overview = () => {
  const t = total(), items = state.appliances.map(a => ({ label: a.name, value: kwh(a) })).sort((a, b) => b.value - a.value);
  const digits = t.toFixed(2).padStart(8, '0').split('');
  const dp = digits.indexOf('.');
  const regHtml = digits.map((ch, i) => ch === '.' ? '<span class="point">.</span>' : `<span class="digit${i > dp ? ' dec' : ''}">${ch}</span>`).join('');
  const top = items[0];
  let body;
  if (!items.length) {
    body = `<div class="empty"><h2>Add your first appliance</h2>
      <p>VoltWise estimates your monthly units from each appliance's power rating and how long you use it.</p>
      <div class="actions"><a class="btn" href="#appliances">Add appliance</a><button class="btn alt" data-act="sample">Load sample home</button></div></div>`;
  } else {
    body = `<div class="grid2"><div class="panel"><h2>Where your units go</h2><div class="donutwrap">${donut(items)}${legend(items.slice(0, 7))}</div></div>
      <div class="panel"><h2>Biggest user</h2><div class="stat"><b>${esc(top.label)}</b><span>${num(top.value / t * 100, 0)}% of the total, about ${money(top.value * state.settings.rate)} a month</span></div>
      <p class="note">Open <a href="#savings">Savings lab</a> to see what cutting its hours would save.</p></div></div>`;
  }
  return `<h1>Overview</h1><p class="lede">Estimated monthly electricity use for your home, based on the appliances you entered.</p>
    <section class="register" aria-label="Estimated monthly units"><div class="cap">Estimated this month</div>
      <div class="digits" role="img" aria-label="${num(t)} kilowatt hours">${regHtml}<span class="unit">kWh</span></div>
      <div class="row"><div><b>${money(bill(t))}</b>estimated bill</div><div><b>${state.appliances.length}</b>appliances</div>
      <div><b>${money(state.settings.rate)}</b>per kWh${state.settings.fixed ? ` + ${money(state.settings.fixed)} fixed` : ''}</div></div></section>${body}`;
};

views.appliances = (editId) => {
  const e = state.appliances.find(a => a.id === editId) || { name: '', watts: '', qty: 1, hours: '', days: 30 };
  const rows = state.appliances.map(a => `<tr><td>${esc(a.name)}</td><td class="n">${num(a.watts, 0)}</td><td class="n">${a.qty}</td>
    <td class="n">${num(a.hours, 1)}</td><td class="n">${a.days}</td><td class="n">${num(kwh(a))}</td>
    <td class="n"><button class="btn alt sm" data-act="edit" data-id="${a.id}">Edit</button>
    <button class="btn danger sm" data-act="del" data-id="${a.id}">Delete</button></td></tr>`).join('');
  const presets = [['Ceiling fan', 75, 1, 8], ['Television', 100, 1, 5], ['LED bulb', 9, 4, 6], ['Refrigerator', 150, 1, 8], ['Air conditioner (1.5 ton)', 1500, 1, 6], ['Laptop', 60, 1, 6], ['Water heater', 2000, 1, 1]];
  return `<h1>Appliances</h1><p class="lede">Enter the power rating in watts (printed on the label) and how long you use each appliance.</p>
    <section class="panel"><h2>${editId ? 'Edit appliance' : 'Add appliance'}</h2>
    <form class="f" id="appl-form" novalidate><input type="hidden" name="id" value="${esc(editId || '')}">
      <label class="wide">Name<input name="name" required maxlength="60" value="${esc(e.name)}" list="presets" placeholder="e.g. Ceiling fan" autocomplete="off"></label>
      <label>Power (watts)<input name="watts" type="number" min="1" max="50000" step="any" required value="${esc(e.watts)}"></label>
      <label>Quantity<input name="qty" type="number" min="1" max="500" step="1" required value="${esc(e.qty)}"></label>
      <label>Hours per day<input name="hours" type="number" min="0" max="24" step="0.25" required value="${esc(e.hours)}"></label>
      <label>Days per month<input name="days" type="number" min="1" max="31" step="1" required value="${esc(e.days)}"></label>
      <div class="actions wide"><button class="btn" type="submit">${editId ? 'Save changes' : 'Add appliance'}</button>
      ${editId ? '<button class="btn alt" type="button" data-act="cancel">Cancel</button>' : ''}<span id="form-err" role="alert" style="color:var(--rust);font-weight:600"></span></div></form>
    <datalist id="presets">${presets.map(p => `<option value="${esc(p[0])}">`).join('')}</datalist>
    <p class="note">Formula: kWh = watts × quantity × hours per day × days ÷ 1000.</p></section>
    <section class="panel"><h2>Your appliances</h2>${state.appliances.length
      ? `<div class="scroll"><table><thead><tr><th>Name</th><th class="n">Watts</th><th class="n">Qty</th><th class="n">Hrs/day</th><th class="n">Days</th><th class="n">kWh/month</th><th></th></tr></thead><tbody>${rows}</tbody>
         <tfoot><tr><th colspan="5">Total</th><th class="n">${num(total())}</th><th></th></tr></tfoot></table></div>`
      : `<div class="empty"><p>No appliances yet. Add one above or start with a sample.</p><button class="btn alt" data-act="sample">Load sample home</button></div>`}</section>`;
};

views.analysis = () => {
  if (!state.appliances.length) return `<h1>Analysis</h1><div class="empty"><p>Add appliances to see how your usage breaks down.</p><a class="btn" href="#appliances">Add appliance</a></div>`;
  const t = total(), list = [...state.appliances].sort((a, b) => kwh(b) - kwh(a)), max = kwh(list[0]);
  const bars = list.map(a => `<div class="bar"><div class="top"><span>${esc(a.name)}</span><span>${num(kwh(a))} kWh</span></div>
    <div class="track"><div class="fill" style="width:${max ? kwh(a) / max * 100 : 0}%"></div></div></div>`).join('');
  const rows = list.map(a => `<tr><td>${esc(a.name)}</td><td class="n">${num(kwh(a))}</td><td class="n">${num(kwh(a) / t * 100, 1)}%</td><td class="n">${money(kwh(a) * state.settings.rate)}</td><td class="n">${money(kwh(a) * state.settings.rate * 12)}</td></tr>`).join('');
  return `<h1>Analysis</h1><p class="lede">Appliances ranked by monthly energy. The cost columns use the energy rate only, without fixed charges.</p>
    <section class="panel"><h2>Monthly energy by appliance</h2><div class="bars">${bars}</div></section>
    <section class="panel"><h2>Detail</h2><div class="scroll"><table><thead><tr><th>Appliance</th><th class="n">kWh/month</th><th class="n">Share</th><th class="n">Cost/month</th><th class="n">Cost/year</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
};

views.savings = () => {
  if (!state.appliances.length) return `<h1>Savings lab</h1><div class="empty"><p>Add appliances first, then test what shorter usage would save.</p><a class="btn" href="#appliances">Add appliance</a></div>`;
  return `<h1>Savings lab</h1><p class="lede">Pick an appliance and reduce its daily hours to see the effect on units and cost.</p>
    <section class="panel"><div class="grid2" style="gap:1rem">
      <label>Appliance<select id="sim-app">${state.appliances.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></label>
      <label>Reduce by <output id="sim-out"></output><input id="sim-range" type="range" min="0" step="0.25" value="0"></label></div>
      <div class="result" id="sim-result" aria-live="polite"></div>
      <p class="note">Savings use your energy rate of ${money(state.settings.rate)} per kWh. Fixed charges and taxes are not affected.</p></section>`;
};

views.history = () => {
  const rs = [...state.readings].sort((a, b) => a.month.localeCompare(b.month));
  const today = new Date().toISOString().slice(0, 7);
  let chart = '', est = '';
  if (rs.length) {
    const pts = rs.map(r => ({ x: monthIdx(r.month), y: r.kwh }));
    let trend = null;
    if (rs.length >= 3) {
      const n = pts.length, sx = pts.reduce((s, p) => s + p.x, 0), sy = pts.reduce((s, p) => s + p.y, 0);
      const sxy = pts.reduce((s, p) => s + p.x * p.y, 0), sxx = pts.reduce((s, p) => s + p.x * p.x, 0);
      const den = n * sxx - sx * sx;
      if (den) { const m = (n * sxy - sx * sy) / den, b = (sy - m * sx) / n, nx = pts[n - 1].x + 1; trend = { x: nx, y: Math.max(0, m * nx + b) }; }
    }
    chart = `<section class="panel"><h2>Meter readings</h2>${lineChart(pts, trend)}</section>`;
    est = trend
      ? `<section class="panel"><h2>Next month estimate</h2><div class="stat"><b>${num(trend.y)} kWh</b><span>${monthLabel(trend.x)}, about ${money(bill(trend.y))}</span></div>
         <p class="note">This is a straight-line trend through your readings. It does not account for season, guests, or new appliances.</p></section>`
      : `<section class="panel soft"><h2>Next month estimate</h2><p>Add ${3 - rs.length} more reading${3 - rs.length > 1 ? 's' : ''} to see a trend estimate. It needs at least three months.</p></section>`;
  }
  const rows = [...rs].reverse().map(r => `<tr><td>${esc(monthLabel(monthIdx(r.month)))}</td><td class="n">${num(r.kwh)}</td><td>${esc(r.note || '')}</td>
    <td class="n"><button class="btn danger sm" data-act="delread" data-month="${esc(r.month)}">Delete</button></td></tr>`).join('');
  return `<h1>History</h1><p class="lede">Record the units shown on your electricity bill each month to follow your real usage.</p>
    <section class="panel"><h2>Add a reading</h2><form class="f" id="read-form" novalidate>
      <label>Month<input type="month" name="month" required max="${today}" value="${today}"></label>
      <label>Units used (kWh)<input type="number" name="kwh" min="0" max="100000" step="any" required></label>
      <label>Note <span class="hint">optional</span><input name="note" maxlength="120"></label>
      <div class="actions wide"><button class="btn" type="submit">Save reading</button><span id="form-err" role="alert" style="color:var(--rust);font-weight:600"></span></div></form>
      <p class="note">Saving a month that already exists replaces its reading.</p></section>
    ${chart}${est}
    ${rs.length ? `<section class="panel"><h2>All readings</h2><div class="scroll"><table><thead><tr><th>Month</th><th class="n">kWh</th><th>Note</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></section>` : ''}`;
};

views.settings = () => {
  const s = state.settings;
  return `<h1>Settings</h1><p class="lede">Your data stays in this browser. Nothing is uploaded.</p>
    <section class="panel"><h2>Tariff</h2><form class="f" id="set-form" novalidate>
      <label>Energy rate (per kWh)<input name="rate" type="number" min="0" max="1000" step="any" required value="${esc(s.rate)}"></label>
      <label>Fixed charge per month<input name="fixed" type="number" min="0" max="100000" step="any" required value="${esc(s.fixed)}"></label>
      <label>Currency label<input name="currency" maxlength="6" required value="${esc(s.currency)}"></label>
      <div class="actions wide"><button class="btn" type="submit">Save settings</button><span id="form-err" role="alert" style="color:var(--rust);font-weight:600"></span></div></form>
      <p class="note">The default of 6 per kWh is only an example. Real bills often use slab rates, taxes and surcharges, so this is a simplified estimate. Enter the rate from your own bill for a closer figure.</p></section>
    <section class="panel"><h2>Your data</h2><div class="actions">
      <button class="btn alt" data-act="csv">Download appliance report (CSV)</button>
      <button class="btn alt" data-act="backup">Download backup (JSON)</button>
      <label class="btn alt" style="display:inline-block;cursor:pointer">Restore from backup<input type="file" id="restore" accept="application/json,.json" hidden></label>
      <button class="btn danger" data-act="reset">Erase all data</button></div>
      <p class="note">Browser storage can be cleared if you wipe site data, so download a backup now and then.</p></section>`;
};

/* ---------- Router ---------- */
const main = $('#main');
let editId = null;
function route() {
  const name = (location.hash.slice(1) || 'overview');
  const key = views[name] ? name : 'overview';
  main.innerHTML = key === 'appliances' ? views.appliances(editId) : views[key]();
  document.querySelectorAll('[data-route]').forEach(a => {
    if (a.dataset.route === key) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  document.title = `${key[0].toUpperCase() + key.slice(1)} | VoltWise`;
  if (key === 'savings') initSim();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => { editId = null; route(); });

/* ---------- Savings simulator ---------- */
function initSim() {
  const sel = $('#sim-app'), range = $('#sim-range'), out = $('#sim-out'), res = $('#sim-result');
  if (!sel) return;
  const update = () => {
    const a = state.appliances.find(x => x.id === sel.value); if (!a) return;
    range.max = a.hours; if (Number(range.value) > a.hours) range.value = a.hours;
    const cut = Number(range.value), saved = (a.watts * a.qty * cut * a.days) / 1000, t = total();
    out.textContent = `${num(cut, 2)} h/day (${num(a.hours, 2)} → ${num(a.hours - cut, 2)})`;
    res.innerHTML = `<div><b>${num(saved)} kWh</b><span>saved per month</span></div>
      <div><b>${money(saved * state.settings.rate)}</b><span>saved per month</span></div>
      <div><b>${money(saved * state.settings.rate * 12)}</b><span>saved per year</span></div>
      <div><b>${num(t - saved)} kWh</b><span>new monthly total (was ${num(t)})</span></div>`;
  };
  sel.addEventListener('change', () => { range.value = 0; update(); });
  range.addEventListener('input', update); update();
}

/* ---------- Events ---------- */
function download(name, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 500);
}
const csvCell = v => { let s = String(v); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };

main.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, id = b.dataset.id;
  if (act === 'sample') {
    state.appliances.push(
      { id: uid(), name: 'Ceiling fan', watts: 75, qty: 1, hours: 8, days: 30 },
      { id: uid(), name: 'Television', watts: 100, qty: 1, hours: 5, days: 30 },
      { id: uid(), name: 'LED bulb', watts: 9, qty: 4, hours: 6, days: 30 });
    save(); toast('Sample appliances added'); route();
  } else if (act === 'edit') { editId = id; route(); window.scrollTo(0, 0); }
  else if (act === 'cancel') { editId = null; route(); }
  else if (act === 'del') {
    const a = state.appliances.find(x => x.id === id);
    if (a && confirm(`Delete "${a.name}"?`)) { state.appliances = state.appliances.filter(x => x.id !== id); save(); toast('Appliance deleted'); route(); }
  } else if (act === 'delread') {
    if (confirm('Delete this reading?')) { state.readings = state.readings.filter(r => r.month !== b.dataset.month); save(); toast('Reading deleted'); route(); }
  } else if (act === 'csv') {
    const head = ['Appliance', 'Power (W)', 'Quantity', 'Hours per day', 'Days per month', 'Estimated monthly energy (kWh)'];
    const lines = [head.map(csvCell).join(',')].concat(state.appliances.map(a =>
      [a.name, a.watts, a.qty, a.hours, a.days, kwh(a).toFixed(2)].map(csvCell).join(',')));
    download('voltwise-appliance-report.csv', 'text/csv;charset=utf-8', '\ufeff' + lines.join('\r\n'));
  } else if (act === 'backup') {
    download(`voltwise-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json', JSON.stringify(state, null, 2));
  } else if (act === 'reset') {
    if (confirm('Erase all appliances, readings and settings from this browser? This cannot be undone.')) {
      state = structuredClone(DEFAULTS); save(); toast('All data erased'); route();
    }
  }
});

main.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target, d = Object.fromEntries(new FormData(f)), err = $('#form-err', f);
  const fail = m => { err.textContent = m; };
  if (f.id === 'appl-form') {
    const a = { name: d.name.trim(), watts: +d.watts, qty: Math.floor(+d.qty), hours: +d.hours, days: Math.floor(+d.days) };
    if (!a.name) return fail('Enter an appliance name.');
    if (!(a.watts > 0 && a.watts <= 50000)) return fail('Power must be between 1 and 50,000 watts.');
    if (!(a.qty >= 1 && a.qty <= 500)) return fail('Quantity must be at least 1.');
    if (!(a.hours >= 0 && a.hours <= 24)) return fail('Hours per day must be between 0 and 24.');
    if (!(a.days >= 1 && a.days <= 31)) return fail('Days per month must be between 1 and 31.');
    if (d.id) { const i = state.appliances.findIndex(x => x.id === d.id); if (i > -1) state.appliances[i] = { ...a, id: d.id }; }
    else state.appliances.push({ ...a, id: uid() });
    save(); toast(d.id ? 'Changes saved' : 'Appliance added'); editId = null; route();
  } else if (f.id === 'read-form') {
    const k = +d.kwh;
    if (!/^\d{4}-\d{2}$/.test(d.month)) return fail('Choose a month.');
    if (!(k >= 0 && k <= 100000) || d.kwh === '') return fail('Enter the units used as a number.');
    const r = { month: d.month, kwh: k, note: d.note.trim() };
    const i = state.readings.findIndex(x => x.month === r.month);
    if (i > -1) state.readings[i] = r; else state.readings.push(r);
    save(); toast('Reading saved'); route();
  } else if (f.id === 'set-form') {
    const rate = +d.rate, fixed = +d.fixed, cur = d.currency.trim();
    if (!(rate >= 0) || d.rate === '') return fail('Enter an energy rate of 0 or more.');
    if (!(fixed >= 0) || d.fixed === '') return fail('Enter a fixed charge of 0 or more.');
    if (!cur) return fail('Enter a currency label, such as Rs.');
    state.settings = { rate, fixed, currency: cur }; save(); toast('Settings saved'); route();
  }
});

main.addEventListener('change', e => {
  if (e.target.id !== 'restore' || !e.target.files[0]) return;
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const s = JSON.parse(rd.result);
      if (!Array.isArray(s.appliances) || !Array.isArray(s.readings)) throw new Error('bad');
      const ok = s.appliances.every(a => a && typeof a.name === 'string' && isFinite(a.watts) && isFinite(a.qty) && isFinite(a.hours) && isFinite(a.days))
        && s.readings.every(r => r && /^\d{4}-\d{2}$/.test(r.month) && isFinite(r.kwh));
      if (!ok) throw new Error('bad');
      s.appliances.forEach(a => { a.id = String(a.id || uid()); });
      state = { appliances: s.appliances, readings: s.readings, settings: { ...DEFAULTS.settings, ...(s.settings || {}) } };
      save(); toast('Backup restored'); route();
    } catch (x) { toast('That file is not a valid VoltWise backup.'); }
  };
  rd.readAsText(e.target.files[0]);
});

/* ---------- Start ---------- */
route();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
})();
