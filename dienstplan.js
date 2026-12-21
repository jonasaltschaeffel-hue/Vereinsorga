// BayAirn-Dienstplan: Bedarf mit Tag und Uhrzeit anlegen und freie Funktionäre per Ziehen oder Antippen für einen Zeitraum zuweisen.
// Ein Bedarf ist ein bayDuty (siehe flugplatz.js) mit skill (Fähigkeit) und need (wie viele Personen gleichzeitig).
// Funktionäre können alles, außer bei ihnen steht eine Fähigkeit aus ONLY_SKILLS: bayParticipant.skills = [Fähigkeit, …]. Dann geht nur diese.
// Recht: „bayairn“.

// Jede Fähigkeit gehört zu einem Platz auf der Karte; beim F-Schlepp bestimmt die Richtung, zu welchem der beiden
const BAY_SKILLS = [
  { id: 'windenfahrer', name: 'Windenfahrer', area: 'seilwinde' },
  { id: 'seilrueckholer', name: 'Seilrückholer', area: 'seilrueckholer' },
  { id: 'starthelfer', name: 'Starthelfer', area: 'winde' },
  { id: 'schlepppilot', name: 'Schlepppilot', area: 'fschlepp-ost' },
  { id: 'schlepphelfer', name: 'Schlepphelfer', area: 'fschlepp-ost' },
  { id: 'flugleiter', name: 'Flugleiter', area: 'flugleitung' },
  { id: 'startschreiber', name: 'Startschreiber', area: 'flugleitung' },
  { id: 'kueche', name: 'Küche', area: 'kueche' },
  { id: 'bar', name: 'Bar', area: 'bar' },
  { id: 'aufbau', name: 'Aufbau & Halle', area: 'halle-unten' },
  { id: 'putzen', name: 'Putzen', area: 'wc' },
  { id: 'technik', name: 'Technik & Leinwand', area: 'leinwand' },
  { id: 'referent', name: 'Referent', area: '' },
];
const ONLY_SKILLS = BAY_SKILLS.filter(s => ['schlepppilot', 'referent'].includes(s.id));
console.assert(FP_AREAS.every(a => !a.list || FP_LISTS[a.list].place || BAY_SKILLS.some(s => dutyAreas(a.id).includes(s.area))), 'Dienst ohne Fähigkeit');
const dp = { sel: null }; // gewählte Lücke {id: Bedarf, from, to} in Minuten

// Selbst geschriebener Bedarf hat die Fähigkeit „eigen:<Name>“ und keinen Platz auf der Karte
const OWN = 'eigen:';
const skillOf = id => BAY_SKILLS.find(s => s.id === id) || (id?.startsWith(OWN) ? { id, name: id.slice(OWN.length), area: '' } : null);
const allSkills = ctx => [...BAY_SKILLS, ...[...new Set(ctx.duties.map(d => d.skill))].filter(id => id?.startsWith(OWN)).sort().map(skillOf)];
// Einträge aus der Zeit vor den Fähigkeiten: jede, die zum Platz passt
const skillsFor = d => d.skill ? [skillOf(d.skill)].filter(Boolean) : BAY_SKILLS.filter(s => dutyAreas(d.area).includes(s.area));
// Frühere Fähigkeiten (Küche, Bar, …) zählen nicht mehr
const onlyFor = p => ONLY_SKILLS.filter(s => p.skills?.includes(s.id));
const skillNames = p => onlyFor(p).map(s => s.name).join(', ');
const canDo = (p, d) => !onlyFor(p).length || skillsFor(d).some(s => onlyFor(p).includes(s));
console.assert(canDo({}, { skill: 'bar' }) && canDo({ skills: ['kueche'] }, { skill: 'bar' }) && !canDo({ skills: ['referent'] }, { skill: 'bar' }) && canDo({ skills: ['referent'] }, { skill: 'referent' }), 'Fähigkeit falsch');
const dutyNeed = d => d.need || Math.max(1, d.people?.length || 0);

// Rechnen in Minuten: {date, from, to} → [Beginn, Ende]
const mins = x => span(x).map(t => Date.parse(t + 'Z') / 6e4);
const clock = m => new Date(m * 6e4).toISOString().slice(11, 16);
// Was von einem Zeitraum übrig bleibt, wenn man die belegten Zeiten herausnimmt
const cut = (range, busy) => busy.reduce((rest, [a, b]) => rest.flatMap(([x, y]) => b <= x || a >= y ? [[x, y]] : [[x, a], [b, y]].filter(([p, q]) => p < q)), [range]);
// Einsätze auf möglichst wenige Zeilen verteilen; so viele Personen sind höchstens gleichzeitig da
const lanesOf = shifts => [...shifts].sort((a, b) => mins(a)[0] - mins(b)[0]).reduce((lanes, s) => {
  const lane = lanes.find(l => mins(l.at(-1))[1] <= mins(s)[0]);
  if (lane) lane.push(s); else lanes.push([s]);
  return lanes;
}, []);
// Zeilen eines Bedarfs: je gebrauchter Person eine, mit Einsätzen und Lücken
const dutyLanes = (d, shifts) => {
  const lanes = lanesOf(shifts.filter(s => s.id === d.id));
  return Array.from({ length: Math.max(dutyNeed(d), lanes.length) }, (_, i) => ({ shifts: lanes[i] || [], gaps: i < dutyNeed(d) ? cut(mins(d), (lanes[i] || []).map(mins)) : [] }));
};
const gapCount = (d, shifts) => dutyLanes(d, shifts).reduce((n, l) => n + l.gaps.length, 0);
console.assert((() => {
  const d = { id: 'x', date: '2026-12-31', from: '20:00', to: '02:00', need: 2 }, s = (from, to, date = d.date) => ({ id: 'x', date, from, to });
  const l = dutyLanes(d, [s('00:00', '02:00', '2027-01-01'), s('20:00', '22:00'), s('21:00', '01:00')]);
  return l.map(x => x.gaps.map(g => g.map(clock).join('-')).join()).join('|') === '22:00-00:00|20:00-21:00,01:00-02:00';
})(), 'Lücken falsch berechnet');

// Was die Person in der Zeit x schon hat; skip = Einsätze, die gerade geändert werden
function dutyClash(ctx, p, x, skip = () => false) {
  const [a, b] = mins(x), hit = busyOf(ctx, p, x, skip).find(y => y.from < b && y.to > a);
  return hit && `${hit.text}, ${clock(hit.from)}–${clock(hit.to)}`;
}
// Alles mit Uhrzeit, was die Person rund um x schon hat: Dienste und Programmrunden (Stationen, Fliegen), {from, to, text} in Minuten
const busyOf = (ctx, p, x, skip = () => false) => p.id === NOBODY.id ? [] : [
  ...ctx.shifts.filter(s => s.shift.id === p.id && !skip(s)),
  ...[...new Set([x.date, dayOfMin(mins(x)[1] - 1)])].flatMap(date => pgItems(ctx, p, date).filter(s => s.from)),
].map(s => { const [from, to] = mins(s); return { from, to, text: s.task }; });
const pgItems = (ctx, p, date) => { const items = ctx.itemsOf(p.id, date); return ctx.slotsOf(date).filter(s => items[s.id]).map(s => {
  const it = items[s.id], pl = ctx.planes.find(y => y.id === it.pl);
  return { date, from: s.from, to: s.to, task: pl ? `Fliegen mit ${planeName(pl)}` : ctx.stations.find(y => y.id === it.st).name };
}); };
const personOf = (ctx, id) => [NOBODY, ...ctx.people].find(p => p.id === id);

async function renderDienstplan() {
  setTitle('Dienstplan', '#/bayairn');
  const today = dayKey(new Date()), ctx = await loadPg(today), staff = ctx.people.filter(canServe);
  const duties = ctx.duties.filter(d => d.date >= dayKey(new Date(Date.now() - 7 * 864e5))); // Älteres stört nur; Stellplätze haben kein Datum
  const lanes = new Map(duties.map(d => [d, dutyLanes(d, ctx.shifts)])), find = id => duties.find(d => d.id === id);
  const gaps = d => lanes.get(d).flatMap(l => l.gaps.map(([from, to]) => ({ id: d.id, from, to })));
  const all = duties.flatMap(gaps), same = g => dp.sel && g.id === dp.sel.id && g.from < dp.sel.to && g.to > dp.sel.from;
  const sel = dp.sel = all.find(same) || all.find(g => find(g.id).date >= today) || all[0] || null, cur = sel && find(sel.id);

  // Eine Karte je Aufgabe, darin eine Zeile je Tag
  const skills = allSkills(ctx), order = d => skills.findIndex(s => s.id === skillsFor(d)[0]?.id);
  const keyOf = d => [d.skill, d.task, areaName(d.area)].join('|');
  const groups = [...new Set(duties.map(keyOf))].map(k => duties.filter(d => keyOf(d) === k))
    .sort((a, b) => order(a[0]) - order(b[0]));
  const groupOf = d => groups.find(g => g.includes(d));
  const card = g => {
    const d0 = g[0], skill = skillsFor(d0)[0]?.name, open = g.reduce((n, d) => n + gaps(d).length, 0), midnight = d => mins({ date: d.date, from: '00:00', to: '00:00' })[0];
    const lo = Math.floor(Math.min(...g.map(d => mins(d)[0] - midnight(d))) / 60), hi = Math.ceil(Math.max(...g.map(d => mins(d)[1] - midnight(d))) / 60), step = Math.ceil((hi - lo) / 6);
    const place = (d, from, to) => { const m = midnight(d) + lo * 60, len = (hi - lo) * .6; return `left:${(from - m) / len}%;width:${(to - from) / len}%`; };
    const ticks = Array.from({ length: Math.floor((hi - lo - 1) / step) + 1 }, (_, i) => lo + i * step);
    const row = d => `<div class="dp-row">
      <div class="dp-label"><button class="dp-day" data-edit="${d.id}" aria-label="Bedarf ${shortDay(d.date)} bearbeiten"><strong>${shortDay(d.date)} ✎</strong><span class="muted">${[`${d.from}–${d.to}`, towDir(d.area) && `Richtung ${towDir(d.area)}`, d.note].filter(Boolean).map(esc).join(' · ')}</span></button>
        <button class="icon-btn dp-del" data-del="${d.id}" aria-label="${esc(d.task)} am ${shortDay(d.date)} löschen" title="Diesen Tag löschen">🗑</button></div>
      <div class="dp-time pg-zone" data-d="${d.id}" data-lo="${midnight(d) + lo * 60}" data-len="${(hi - lo) * 60}">${lanes.get(d).map(l => `<div class="dp-lane">
        ${l.gaps.map(([a, b]) => `<button class="dp-gap ${sel && sel.id === d.id && sel.from === a && sel.to === b ? 'active' : ''}" data-gap="${d.id}" data-from="${a}" data-to="${b}" style="${place(d, a, b)}">offen<small>${clock(a)}–${clock(b)}</small></button>`).join('')}
        ${l.shifts.map(s => { const p = personOf(ctx, s.shift.id), [a, b] = mins(s); return `<button class="pg-chip dp-shift ${p === NOBODY ? 'dp-off' : ''}" data-p="${p.id}" data-shift="${ctx.shifts.indexOf(s)}" style="${place(d, a, b)}" title="${esc(p.name)}, ${s.from}–${s.to}"><b>${esc(p.name)}</b><small>${s.from}–${s.to}</small><i class="dp-grip" data-side="from"></i><i class="dp-grip" data-side="to"></i></button>`; }).join('')}
      </div>`).join('')}</div></div>`;
    return `<section class="card dp-need" style="--c:${fpArea(d0.area)?.color || '#8a96a3'};--h:${step / (hi - lo) * 100}%">
      <div class="dp-head"><div class="grow"><h2>${esc(d0.task)}</h2><span class="muted">${[d0.skill && skill !== d0.task && skill !== areaName(d0.area) ? skill : '', areaName(d0.area) !== d0.task ? areaName(d0.area) : '', `${g.length} ${g.length === 1 ? 'Tag' : 'Tage'}`].filter(Boolean).map(esc).join(' · ')}</span></div>
        <span class="dp-count ${open ? '' : 'full'}">${open ? `${open} ${open === 1 ? 'Lücke' : 'Lücken'}` : '✓ besetzt'}</span>
        <button class="btn small danger" data-del="${g.map(d => d.id).join(' ')}" aria-label="${esc(d0.task)} ganz entfernen">🗑 Entfernen</button></div>
      <div class="dp-row dp-axis" aria-hidden="true"><span></span><div>${ticks.map(h => `<span style="left:${(h - lo) / (hi - lo) * 100}%">${String(h % 24).padStart(2, '0')}</span>`).join('')}</div></div>
      ${g.map(row).join('')}</section>`;
  };

  // Freie Zeiten einer Person in einer Lücke
  const freeIn = (p, g, old) => cut([g.from, g.to], busyOf(ctx, p, find(g.id), s => s === old).map(b => [b.from, b.to]));
  let pool = '<p class="muted">Leg zuerst einen Bedarf an. Dann siehst du hier, wer frei ist.</p>';
  if (!staff.length) pool = '<p class="muted">Noch keine Funktionäre. <a href="#/bayairn/anmeldung/funktionaere">Jetzt anlegen</a></p>';
  else if (duties.length && !sel) pool = '<p class="muted">✓ Alles ist besetzt. Zum Ändern einen Balken antippen.</p>';
  else if (sel) {
    const parts = new Map(staff.map(p => [p, freeIn(p, sel)])), whole = p => parts.get(p).length === 1 && parts.get(p)[0][1] - parts.get(p)[0][0] === sel.to - sel.from;
    const special = skillsFor(cur).some(s => ONLY_SKILLS.includes(s)), fit = staff.filter(p => canDo(p, cur)), able = p => onlyFor(p).length > 0 && canDo(p, cur), rank = who => [...who].sort((a, b) => able(b) - able(a));
    const untimed = p => pgItems(ctx, p, cur.date).filter(s => !s.from).length;
    const clash = p => dutyClash(ctx, p, { date: dayOfMin(sel.from), from: clock(sel.from), to: clock(sel.to) }) || '';
    const chip = p => `<button class="pg-chip" data-p="${p.id}">${able(p) ? '⭐ ' : ''}${esc(p.name)}<small>${esc(!canDo(p, cur) ? `nur ${skillNames(p)}` : whole(p) ? skillNames(p) || p.func : parts.get(p).length ? `nur ${parts.get(p).map(r => r.map(clock).join('–')).join(', ')}` : clash(p))}${untimed(p) ? `<br>⚠️ Programm ohne Uhrzeit: ${untimed(p)}×` : ''}</small></button>`;
    const group = (title, who, empty) => who.length || empty ? `<h3 class="sub-title">${title} (${who.length})</h3><div class="dp-people">${who.map(chip).join('') || `<span class="muted">${empty}</span>`}</div>` : '';
    const free = fit.filter(whole), none = fit.filter(p => !parts.get(p).length);
    pool = `<p class="muted">Für <b>${esc(cur.task)}</b>, ${shortDay(cur.date)} ${clock(sel.from)}–${clock(sel.to)}. Auf einen Tag ziehen, dann den Balken an den Rändern auf die Uhrzeit ziehen. Antippen: Uhrzeit eintippen.</p>
      ${special ? group(`Kann ${esc(skillsFor(cur).map(s => s.name).join(' / '))}`, free.filter(able), 'Niemand mit dieser Fähigkeit ist die ganze Zeit frei.') : ''}
      ${group(special ? 'Andere Freie' : 'Die ganze Zeit frei', free.filter(p => !able(p)), special ? '' : 'Niemand')}
      ${group('Teilweise frei', rank(fit.filter(p => parts.get(p).length && !whole(p))), '')}
      ${group('Nicht frei', none, '')}
      ${group('Nur für anderes eingetragen', staff.filter(p => !canDo(p, cur)), '')}`;
  }

  view.innerHTML = `
    <div class="card dp-top"><span class="grow">${!duties.length ? '<span class="muted">Noch kein Bedarf eingetragen.</span>' : all.length ? `<strong>${all.length} ${all.length === 1 ? 'Lücke' : 'Lücken'}</strong> <span class="muted">noch zu besetzen</span>` : '<strong>✓ Alles besetzt</strong>'}</span>
      <button class="btn" id="dpPrint" ${staff.length ? '' : 'disabled'}>🖨 Alle Pläne</button><button class="btn primary" id="dpNew">＋ Bedarf</button></div>
    <div class="dp-layout" id="dpBoard">
      <div class="dp-needs">${groups.map(card).join('') || '<div class="card"><p style="margin:0">Wann brauchst du wen? Leg mit „＋ Bedarf“ Aufgabe, Tage und Uhrzeit fest.</p></div>'}</div>
      <aside class="card dp-pool pg-zone" data-d="" aria-label="Freie Funktionäre">${sel ? `<button class="pg-chip dp-off" data-p="${NOBODY.id}">🚫 ${NOBODY.name}<small>Hier wird niemand gebraucht</small></button>` : ''}<h2>Freie Funktionäre</h2>${pool}</aside>
    </div>`;

  const board = document.getElementById('dpBoard');
  document.getElementById('dpPrint').addEventListener('click', () => printPlans(ctx, staff, planDays(ctx)));
  document.getElementById('dpNew').addEventListener('click', () => openNeed(null, {}, renderDienstplan));
  const plan = (pid, d, gap, old) => openShift(ctx, personOf(ctx, pid), d, groupOf(d), gap, old);
  const drop = async (pid, z, chip, x) => {
    const old = ctx.shifts[chip.dataset.shift], d = find(z.dataset.d);
    if (!d) return old && removeShift(ctx, old);
    if (old?.id === d.id) return;
    // Die freie Zeit an der Stelle, an der losgelassen wurde, sonst die nächstgelegene
    const r = z.getBoundingClientRect(), at = Number(z.dataset.lo) + (x - r.left) / r.width * z.dataset.len, far = g => Math.max(g.from - at, at - g.to, 0);
    const p = personOf(ctx, pid), busy = busyOf(ctx, p, d, s => s === old).find(b => b.from <= at && b.to > at);
    if (busy) return toast(`${p.name} ist da schon eingeteilt (${busy.text}, ${clock(busy.from)}–${clock(busy.to)})`);
    const gap = gaps(d).flatMap(g => freeIn(p, g, old).map(([from, to]) => ({ from, to }))).sort((a, b) => far(a) - far(b))[0];
    // Verschobene behalten ihre Uhrzeit, „Nicht besetzt“ beginnt mit einer Stunde, sonst zählt die ganze freie Zeit
    const move = old && (Date.parse(d.date) - Date.parse(find(old.id).date)) / 6e4, hour = Math.floor(Math.min(Math.max(at, gap.from), gap.to - 1) / 60) * 60;
    const want = old ? mins(old).map(m => m + move) : p === NOBODY ? [hour, hour + 60] : [gap.from, gap.to], from = Math.max(gap.from, want[0]), to = Math.min(gap.to, want[1]);
    await saveShifts(d, [...shiftsIn(ctx, d), { id: pid, ...(from < to ? { from: clock(from), to: clock(to) } : { from: clock(gap.from), to: clock(gap.to) }) }]);
    if (old) removeShift(ctx, old); else renderDienstplan();
  };
  const busyBar = (z, p, d, old) => {
    const [a, b] = mins(d), busy = busyOf(ctx, p, d, s => s === old).filter(x => x.from < b && x.to > a);
    z.insertAdjacentHTML('beforeend', busy.map(x => `<div class="dp-busy" style="${along(z, Math.max(x.from, a), Math.min(x.to, b))}">${esc(x.text)}<small>${clock(x.from)}–${clock(x.to)}</small></div>`).join(''));
    return busy;
  };
  const along = (z, from, to) => `left:${(from - z.dataset.lo) / z.dataset.len * 100}%;width:${(to - from) / z.dataset.len * 100}%`;
  // Beim Ziehen: grüner Rahmen, wo die Person noch kann, roter, wo nicht; ihre belegten Zeiten liegen rot darüber
  const mark = (pid, chip) => {
    const old = ctx.shifts[chip.dataset.shift], p = personOf(ctx, pid);
    board.querySelectorAll('.dp-time').forEach(z => {
      const d = find(z.dataset.d);
      if (old?.id === d.id) return;
      const busy = busyBar(z, p, d, old), able = canDo(p, d), ok = able && gaps(d).some(g => freeIn(p, g, old).length);
      z.classList.add(ok ? 'drag-ok' : 'drag-no');
      z.dataset.why = !able ? `${p.name} kann nur ${skillNames(p)}` : !gaps(d).length ? `${d.task} am ${shortDay(d.date)} ist schon voll besetzt` : busy.length ? `${p.name} ist da schon eingeteilt (${busy.map(x => `${x.text}, ${clock(x.from)}–${clock(x.to)}`).join('; ')})` : '';
    });
  };
  // Balken am Rand ziehen: Uhrzeit in Viertelstunden, höchstens bis zum nächsten Balken oder bis die Person woanders eingeteilt ist
  board.addEventListener('pointerdown', ev => {
    const grip = ev.target.closest('.dp-grip');
    if (!grip || ev.button) return;
    ev.stopImmediatePropagation(); // sonst würde der ganze Balken gezogen
    const chip = grip.parentElement, z = chip.closest('.dp-time'), s = ctx.shifts[chip.dataset.shift], d = find(s.id), p = personOf(ctx, s.shift.id);
    const first = grip.dataset.side === 'from', stop = new AbortController(), opt = { signal: stop.signal }, width = z.getBoundingClientRect().width, was = mins(s);
    const beside = lanes.get(d).find(l => l.shifts.includes(s)).shifts.filter(x => x !== s).map(mins);
    const room = cut(mins(d), [...beside, ...busyOf(ctx, p, d, x => x === s).map(x => [x.from, x.to])]).find(([x, y]) => x <= was[0] && y >= was[1]) || was;
    let [a, b] = was;
    editing = true; // solange zeichnet der Abgleich die Seite nicht neu
    busyBar(z, p, d, s);
    chip.classList.add('sizing');
    addEventListener('pointermove', e => {
      if (e.pointerId !== ev.pointerId) return;
      const t = Math.round(((first ? was[0] : was[1]) + (e.clientX - ev.clientX) / width * z.dataset.len) / 15) * 15;
      if (first) a = Math.max(room[0], Math.min(t, b - 15)); else b = Math.min(room[1], Math.max(t, a + 15));
      chip.style.cssText = along(z, a, b);
      chip.querySelector('small').textContent = `${clock(a)}–${clock(b)}`;
    }, opt);
    const end = async e => {
      if (e.pointerId !== ev.pointerId) return;
      stop.abort();
      editing = null;
      z.querySelectorAll('.dp-busy').forEach(x => x.remove());
      chip.classList.remove('sizing');
      if (a === was[0] && b === was[1]) return; // nur angetippt
      addEventListener('click', x => { x.stopPropagation(); x.preventDefault(); }, { capture: true, once: true, signal: AbortSignal.timeout(80) });
      if (e.type === 'pointerup') await saveShifts(d, [...shiftsIn(ctx, d, s), { ...s.shift, from: clock(a), to: clock(b) }]);
      renderDienstplan();
    };
    addEventListener('pointerup', end, opt);
    addEventListener('pointercancel', end, opt);
  });
  // Am Handy klebt die Personenliste unten; gescrollt wird dann an ihrer Oberkante
  const poolBox = board.querySelector('.dp-pool');
  bindPgDrag(board, drop, mark, () => { const r = poolBox.getBoundingClientRect(); return r.left < 60 ? r.top : innerHeight; });
  board.addEventListener('click', ev => {
    const c = ev.target.closest('.pg-chip'), edit = ev.target.closest('[data-edit]'), gap = ev.target.closest('[data-gap]'), del = ev.target.closest('[data-del]');
    if (del) return removeNeeds(del.dataset.del.split(' ').map(find), ctx.people, renderDienstplan);
    if (c?.dataset.shift) { const s = ctx.shifts[c.dataset.shift], [from, to] = mins(s); return plan(c.dataset.p, find(s.id), { from, to }, s); }
    if (c && cur && !canDo(personOf(ctx, c.dataset.p), cur)) return toast(`${personOf(ctx, c.dataset.p).name} kann nur ${skillNames(personOf(ctx, c.dataset.p))}`);
    if (c && cur) return freeIn(personOf(ctx, c.dataset.p), sel).length ? plan(c.dataset.p, cur, sel) : toast('In dieser Zeit schon eingeteilt. Zum Zuweisen auf einen grünen Tag ziehen.');
    if (edit) return openNeed(find(edit.dataset.edit), {}, renderDienstplan);
    if (gap) { dp.sel = { id: gap.dataset.gap, from: Number(gap.dataset.from), to: Number(gap.dataset.to) }; renderDienstplan(); }
  });
}

const dayOfMin = m => new Date(m * 6e4).toISOString().slice(0, 10);
const saveShifts = (d, list) => DB.save('bayDuty', { ...d, people: [], shifts: list });
const shiftsIn = (ctx, d, without) => ctx.shifts.filter(s => s.id === d.id && s !== without).map(s => s.shift);
async function removeShift(ctx, old) {
  await saveShifts(ctx.duties.find(d => d.id === old.id), shiftsIn(ctx, old, old));
  renderDienstplan();
}

// Zeitraum einer Person festlegen. gap = Vorschlag in Minuten, old = bisheriger Einsatz
function openShift(ctx, p, d, group, gap, old) {
  const free = cut([gap.from, gap.to], busyOf(ctx, p, d, s => s === old).map(b => [b.from, b.to]))[0] || [gap.from, gap.to];
  const others = old ? [] : group.filter(x => x !== d);
  const modal = openModal(`
    <div class="modal-head"><div class="grow"><h2>${esc(p.name)}</h2><span class="muted">${esc(d.task)} · ${shortDay(d.date)} · gebraucht ${d.from}–${d.to}</span></div>
      <button class="icon-btn" data-close aria-label="Schließen">✕</button></div>
    <form id="shForm" class="ev-form">
      <div class="row">
        <div><label for="shFrom">Von</label><input id="shFrom" type="time" required value="${clock(free[0])}"></div>
        <div><label for="shTo">Bis</label><input id="shTo" type="time" required value="${clock(free[1])}"></div>
      </div>
      ${others.length ? `<p class="muted" style="margin:14px 0 0">Gleich auch an anderen Tagen?</p>
      <div class="chips" id="shDays">${others.map(x => `<button type="button" class="chip" data-id="${x.id}" aria-pressed="false">${shortDay(x.date)} · ${x.from}–${x.to}</button>`).join('')}</div>` : ''}
      <p class="form-error" hidden></p>
      <div class="modal-actions">${old ? '<button class="btn danger" type="button" id="shDelete">Herausnehmen</button>' : ''}<span class="grow"></span>
        <button class="btn" type="button" data-close>Abbrechen</button><button class="btn primary" type="submit">${old ? 'Speichern' : 'Zuweisen'}</button></div>
    </form>`);
  const $ = id => modal.querySelector('#' + id);
  $('shDays')?.addEventListener('click', ev => { const c = ev.target.closest('.chip'); if (c) c.setAttribute('aria-pressed', c.classList.toggle('active')); });
  $('shDelete')?.addEventListener('click', () => { closeModal(); removeShift(ctx, old); });
  $('shForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const err = msg => { const e = modal.querySelector('.form-error'); e.textContent = msg; e.hidden = false; };
    const shift = { id: p.id, from: $('shFrom').value, to: $('shTo').value }, days = [d, ...others.filter(x => modal.querySelector(`[data-id="${x.id}"].active`))];
    if (shift.from === shift.to) return err('Beginn und Ende sind gleich.');
    for (const x of days) {
      const s = shiftsOf({ ...x, shifts: [shift] })[0], [a, b] = mins(s), [from, to] = mins(x), day = shortDay(x.date);
      if (a < from || b > to) return err(`Am ${day} wird nur von ${x.from} bis ${x.to} jemand gebraucht.`);
      const c = dutyClash(ctx, p, s, y => y === old);
      if (c) return err(`${p.name} ist am ${day} da schon eingeteilt: ${c}.`);
      if (lanesOf([...ctx.shifts.filter(y => y.id === x.id && y !== old), s]).length > dutyNeed(x)) return err(`Am ${day} sind in dieser Zeit schon genug eingeteilt.`);
    }
    for (const x of days) await saveShifts(x, [...shiftsIn(ctx, x, old), shift]);
    closeModal();
    renderDienstplan();
  });
}

// Bedarf löschen, mitsamt den Einteilungen; ein Eintrag je Tag
async function removeNeeds(list, people, done) {
  if (!confirm(`„${list[0].task}“ ${list.length > 1 ? `mit allen ${list.length} Tagen ` : ''}löschen?\n\n${[...list].sort(byDuty).map(d => `${shortDay(d.date)} ${d.from}–${d.to}: ${dutyWho(d, people) || 'niemand eingeteilt'}`).join('\n')}`)) return;
  for (const d of list) await DB.remove(d);
  toast('Bedarf gelöscht');
  closeModal();
  done();
}

// Bedarf anlegen oder bearbeiten. preset: {area}, done läuft nach dem Schließen
async function openNeed(d, preset, done) {
  const ctx = await loadPg(dayKey(new Date())), skills = allSkills(ctx), crew = d ? ctx.shifts.filter(s => s.id === d.id) : [], nameOf = s => personOf(ctx, s.shift.id).name;
  const fits = d || preset.area ? skillsFor(d || preset) : [], first = fits.find(s => norm(s.name) === norm(d?.task || '')) || fits[0];
  const modal = openModal(`
    <div class="modal-head"><div class="grow"><h2>${d ? 'Bedarf bearbeiten' : 'Neuer Bedarf'}</h2>${crew.length ? `<span class="muted">Eingeteilt: ${esc(dutyWho(d, ctx.people))}</span>` : ''}</div>
      <button class="icon-btn" data-close aria-label="Schließen">✕</button></div>
    <form id="nfForm" class="ev-form">
      <div class="row">
        <div><label for="nfSkill">Wen brauchst du?</label><select id="nfSkill" required>${first ? '' : '<option value="">— bitte wählen —</option>'}${skills.map(s => `<option value="${esc(s.id)}" ${s.id === first?.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}<option value="${OWN}">✏️ Selbst schreiben …</option></select></div>
        <div class="shrink" style="width:110px"><label for="nfNeed">Gleichzeitig</label><input id="nfNeed" type="number" required min="1" max="30" inputmode="numeric" value="${d ? dutyNeed(d) : 1}"></div>
      </div>
      <div id="nfOwnBox"><label for="nfOwn">Eigener Bedarf</label><input id="nfOwn" maxlength="60" autocomplete="off" placeholder="z. B. Parkplatz einweisen"></div>
      <div class="seg" id="nfTow" role="radiogroup" aria-label="Startrichtung">${FP_DIRECTIONS.map(x => `<label><input type="radio" name="tow" value="${x}" ${x === (towDir(d?.area || preset.area) || '05') ? 'checked' : ''}><span>Richtung ${x}</span></label>`).join('')}</div>
      <div class="row">
        <div><label for="nfDate">${d ? 'Tag' : 'Erster Tag'}</label><input id="nfDate" type="date" required value="${d?.date || dayKey(new Date())}"></div>
        ${d ? '' : `<div><label for="nfLast">Letzter Tag</label><input id="nfLast" type="date" required value="${dayKey(new Date())}"></div>`}
      </div>
      <div class="row">
        <div><label for="nfFrom">Von</label><input id="nfFrom" type="time" required value="${d?.from || ''}"></div>
        <div><label for="nfTo">Bis</label><input id="nfTo" type="time" required value="${d?.to || ''}"></div>
      </div>
      <div id="nfTaskBox"><label for="nfTask">Aufgabe genauer (optional)</label>
      <input id="nfTask" maxlength="80" autocomplete="off" value="${esc(d && d.task !== first?.name ? d.task : '')}"></div>
      <label for="nfNote">Notiz (optional)</label>
      <input id="nfNote" maxlength="200" autocomplete="off" value="${esc(d?.note || '')}" placeholder="z. B. Treffpunkt">
      <p class="form-error" hidden></p>
      <div class="modal-actions">${d ? '<button class="btn danger" type="button" id="nfDelete">Löschen</button>' : ''}<span class="grow"></span>
        <button class="btn" type="button" data-close>Abbrechen</button><button class="btn primary" type="submit">${d ? 'Speichern' : 'Anlegen'}</button></div>
    </form>`, { onClose: done });
  const $ = id => modal.querySelector('#' + id), own = () => $('nfSkill').value === OWN, skill = () => own() ? null : skillOf($('nfSkill').value);
  const show = () => {
    $('nfOwnBox').hidden = !own();
    $('nfOwn').required = own();
    $('nfTaskBox').hidden = own();
    $('nfTow').hidden = !towDir(skill()?.area);
    $('nfTask').placeholder = FP_LISTS[fpArea(skill()?.area)?.list]?.ex || '';
  };
  $('nfSkill').addEventListener('change', () => { show(); if (own()) $('nfOwn').focus(); });
  $('nfDate').addEventListener('change', ev => { if ($('nfLast')?.value < ev.target.value) $('nfLast').value = ev.target.value; });
  show();
  $('nfForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const err = msg => { const e = modal.querySelector('.form-error'); e.textContent = msg; e.hidden = false; };
    const name = $('nfOwn').value.trim();
    if (own() && !name) return err('Bitte schreib, was du brauchst.');
    const s = skill() || skills.find(x => norm(x.name) === norm(name)) || skillOf(OWN + name), area = towDir(s.area) ? FP_TOW[modal.querySelector('[name=tow]:checked').value] : s.area;
    const rec = { ...(d || {}), people: [], shifts: [], skill: s.id, area, task: !own() && $('nfTask').value.trim() || s.name, need: Number($('nfNeed').value), from: $('nfFrom').value, to: $('nfTo').value, note: $('nfNote').value.trim() };
    if (rec.from === rec.to) return err('Beginn und Ende sind gleich.');
    const dates = [$('nfDate').value], last = $('nfLast')?.value;
    if (last && last < dates[0]) return err('Der letzte Tag liegt vor dem ersten.');
    while (last && dates.at(-1) < last && dates.length < 15) dates.push(nextDay(dates.at(-1)));
    if (dates.length > 14) return err('Höchstens 14 Tage auf einmal.');
    const recs = dates.map(date => ({ ...rec, date }));
    // Wer die ganze Zeit eingeteilt war, bleibt es; andere müssen noch in den neuen Zeitraum passen
    rec.shifts = crew.map(({ shift: x }) => x.from === d.from && x.to === d.to ? { ...x, from: rec.from, to: rec.to } : x);
    if (d) recs[0].shifts = rec.shifts;
    const placed = d ? shiftsOf(recs[0]) : [];
    const unable = s.id !== d?.skill && placed.find(x => !canDo(personOf(ctx, x.shift.id), rec));
    if (unable) return err(`${nameOf(unable)} ist eingeteilt, kann aber nur ${skillNames(personOf(ctx, unable.shift.id))}.`);
    for (const x of placed) {
      const [a, b] = mins(x), [from, to] = mins(recs[0]), c = dutyClash(ctx, { id: x.shift.id }, x, y => y.id === d.id);
      if (a < from || b > to) return err(`${nameOf(x)} ist ${x.from}–${x.to} eingeteilt und passt nicht in die neue Zeit.`);
      if (c) return err(`${nameOf(x)} ist da schon eingeteilt: ${c}.`);
    }
    if (lanesOf(placed).length > rec.need) return err(`Es sind schon ${lanesOf(placed).length} Personen gleichzeitig eingeteilt.`);
    // Nur eine Schlepprichtung zur selben Zeit: überlappende Einträge ziehen mit um
    const flip = [];
    if (towDir(area)) for (let more = recs; more.length; flip.push(...more))
      more = ctx.duties.filter(x => x.id !== d?.id && !flip.includes(x) && x.date && towDir(x.area) && x.area !== area && more.some(y => overlaps(y, x)));
    if (flip.length && !confirm(`Geschleppt wird nur in eine Richtung. In dieser Zeit ist schon Richtung ${towDir(flip[0].area)} eingetragen:\n${flip.map(x => `${shortDay(x.date)} ${x.from}–${x.to} ${x.task} (${dutyWho(x, ctx.people) || 'offen'})`).join('\n')}\n\nAlles auf Richtung ${towDir(area)} umstellen?`)) return;
    for (const x of flip) await DB.save('bayDuty', { ...x, area });
    const saved = [];
    for (const r of recs) saved.push(await DB.save('bayDuty', r));
    if (!d) { const [from, to] = mins(saved[0]); dp.sel = { id: saved[0].id, from, to }; }
    toast(saved.length > 1 ? `Für ${saved.length} Tage angelegt` : 'Gespeichert');
    closeModal();
    done();
  });
  $('nfDelete')?.addEventListener('click', () => removeNeeds([d], ctx.people, done));
}
