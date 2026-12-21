// BayAirn-Programm: Stationen am Flugplatz, Personen per Ziehen verteilen, Wünsche und automatische Einzelpläne.
// Alles liegt in einem Datentyp (bayProgram), damit der Abgleich nur eine Sammlung zusätzlich abfragt:
//   kind 'station' {name, area, capacity, note}
//   kind 'day'     {id: 'tag-<Datum>', date, slots: [{id, from, to}]}   Runden eines Tages der Reihe nach; Uhrzeiten sind freiwillig
//   kind 'plan'    {id: 'plan-<Datum>-<Teilnehmer>', date, person, items: {<Runde>: {st, pl, fix}}}
//                  st = Station, pl = Flugzeug (nur beim Fliegen), fix = von Hand gesetzt
// Wünsche stehen beim Teilnehmer: bayParticipant.wishes = [Station, …], der wichtigste zuerst (Fliegen steht immer vorn),
//   wishPlane = gewünschtes Flugzeug oder leer. Ist es voll, gibt es ein anderes.
// Recht: „bayairn“.

const PG_FLY = 'station-fliegen';
// Vorgaben; wer sie ändert, speichert einen Eintrag mit derselben id darüber
const PG_STATIONS = [
  { id: 'station-casino', name: 'Casino', area: 'casino', capacity: 8, note: '' },
  { id: 'station-halle-oben', name: 'Obere Halle', area: 'halle-oben', capacity: 8, note: '' },
  { id: 'station-halle-unten', name: 'Untere Halle', area: 'halle-unten', capacity: 8, note: '' },
  { id: 'station-vorfeld', name: 'Vorfeld Untere Halle', area: 'vorfeld', capacity: 8, note: '' },
  { id: PG_FLY, name: 'Fliegen', area: 'bahn', capacity: 0, note: '' },
];
const PG_SLOTS = ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'].map(id => ({ id }));
const pg = { day: '', slot: '', pick: '', query: '' };

const planeSeats = p => p.perRound || 2;
// Einsitzer dürfen nur die zugewiesenen Piloten fliegen
const mayFly = (person, plane) => !!plane.twoSeat || plane.pilots.some(n => norm(n) === norm(person.name));
const flightsOf = (p, starts) => starts.filter(f => norm(f.pilot) === norm(p.name) || norm(f.copilot) === norm(p.name));

async function loadPg(date) {
  const [people, planes, starts, duties, recs] = await Promise.all([
    DB.all('bayParticipant'), DB.all('bayPlane'), DB.all('bayStart'), DB.all('bayDuty'), DB.all('bayProgram', { includeDeleted: true })]);
  people.sort(byName);
  duties.sort(byDuty);
  const own = new Map(recs.filter(r => r.kind === 'station').map(r => [r.id, r]));
  const stations = [...PG_STATIONS.map(s => own.get(s.id) || s), ...[...own.values()].filter(r => !PG_STATIONS.some(s => s.id === r.id)).sort(byName)]
    .filter(s => !s.deleted);
  const days = recs.filter(r => r.kind === 'day' && !r.deleted && r.slots.length).sort((a, b) => a.date.localeCompare(b.date));
  // Ein neuer Tag übernimmt die Runden des letzten eingerichteten Tages davor
  const slotsOf = d => ((days.find(x => x.date === d) || days.filter(x => x.date < d).pop())?.slots || PG_SLOTS).map(({ id, from = '', to = '' }, i) =>
    ({ id, from, to, name: `Runde ${i + 1}`, label: `Runde ${i + 1}${from && ` · ${from}–${to}`}` }));
  const flying = planes.filter(p => p.flies).sort(byPlane);
  const shifts = duties.filter(d => d.date).flatMap(shiftsOf).filter(s => [NOBODY, ...people].some(p => p.id === s.shift.id)).sort(byDuty);
  const ctx = { date, people, planes: flying, starts, duties, shifts, stations, days, slotsOf, slots: slotsOf(date),
    // Ins Programm kommen nur Teilnehmer; Pläne von Leuten, die inzwischen Funktionäre sind, zählen nicht
    plans: recs.filter(r => r.kind === 'plan' && !r.deleted && people.some(p => p.id === r.person && signsUp(p))) };
  // Einträge zu gelöschten Runden, Stationen oder Flugzeugen zählen nicht mehr
  ctx.itemsOf = (pid, d = date) => {
    const items = ctx.plans.find(x => x.date === d && x.person === pid)?.items || {}, ok = {};
    for (const s of slotsOf(d)) {
      const it = items[s.id];
      if (it && stations.some(x => x.id === it.st) && (it.st !== PG_FLY || planes.some(p => p.id === it.pl))) ok[s.id] = it;
    }
    return ok;
  };
  // Dienst, der die Person in dieser Runde sperrt; ohne Uhrzeit der Runde lässt sich das nicht sagen
  ctx.busy = (pid, slot) => slot.from ? dutyAt(shifts, pid, { date, from: slot.from, to: slot.to }) : undefined;
  return ctx;
}

// Vergangene Tage bleiben, wie sie sind; sonst alles ab der gewählten Runde, frühere sind schon gelaufen
const openSlots = (ctx, from) => ctx.date < dayKey(new Date()) ? [] : ctx.slots.slice(Math.max(0, ctx.slots.findIndex(s => s.id === from)));

// ---------- Planer ----------
// people: [{id, name, wishes, wishPlane}], kept: Map id → schon belegte Runden, history: Map id → {Station: wie oft an anderen Tagen}
// blocked: Map id → Menge der Runden, in denen die Person Dienst hat
// 1. Wünsche der Reihe nach erfüllen, 2. Lücken füllen. Mehrere Anläufe mit gemischter Reihenfolge, der beste gewinnt.
// Fliegen gibt es nur auf Wunsch.
function planProgram({ people, slots, stations, planes, kept, history, blocked = new Map(), tries = 60 }) {
  const past = (p, st) => history.get(p.id)?.[st] || 0;
  let best = null;
  for (let n = 0; n < tries; n++) {
    const items = new Map(people.map(p => [p.id, {}])), used = new Map();
    const key = (slot, it) => `${slot}|${it.pl || it.st}`;
    const book = (id, slot, it) => { if (items.has(id)) items.get(id)[slot] = it; used.set(key(slot, it), (used.get(key(slot, it)) || 0) + 1); };
    kept.forEach((own, id) => Object.entries(own).forEach(([slot, it]) => book(id, slot, it)));
    // freier Platz an einer Station: {it, free} oder null
    const seat = (p, slot, st) => {
      if (blocked.get(p.id)?.has(slot)) return null;
      if (st.id !== PG_FLY) {
        const free = st.capacity - (used.get(`${slot}|${st.id}`) || 0);
        return free > 0 ? { it: { st: st.id, pl: '', fix: false }, free } : null;
      }
      const isPilot = pl => pl.pilots.some(x => norm(x) === norm(p.name));
      const [first] = planes.filter(pl => mayFly(p, pl)).map(pl => ({ pl, free: planeSeats(pl) - (used.get(`${slot}|${pl.id}`) || 0) }))
        .filter(x => x.free > 0).sort((a, b) => (b.pl.id === p.wishPlane) - (a.pl.id === p.wishPlane) || isPilot(b.pl) - isPilot(a.pl) || b.free - a.free);
      return first ? { it: { st: st.id, pl: first.pl.id, fix: false }, free: first.free } : null;
    };
    const visits = (p, st) => Object.values(items.get(p.id)).filter(it => it.st === st).length;
    const order = people.map(p => [Math.random(), p]).sort((a, b) => a[0] - b[0]).map(x => x[1]);

    const rounds = Math.max(0, ...people.map(p => p.wishes.length));
    for (let k = 0; k < rounds; k++) {
      for (const p of order.filter(x => x.wishes[k]).sort((a, b) => past(a, a.wishes[k]) - past(b, b.wishes[k]))) {
        const st = stations.find(s => s.id === p.wishes[k]);
        if (!st || visits(p, st.id)) continue;
        const [spot] = slots.filter(s => !items.get(p.id)[s.id]).map(s => ({ s, ...seat(p, s.id, st) })).filter(x => x.it).sort((a, b) => (b.it.pl === p.wishPlane) - (a.it.pl === p.wishPlane) || b.free - a.free);
        if (spot) book(p.id, spot.s.id, spot.it);
      }
    }
    slots.forEach((s, i) => order.forEach(p => {
      if (items.get(p.id)[s.id]) return;
      const rank = st => {
        const v = visits(p, st.id), twice = [slots[i - 1], slots[i + 1]].some(x => x && items.get(p.id)[x.id]?.st === st.id) ? 3 : 0; // möglichst nicht direkt hintereinander
        return twice + (p.wishes.includes(st.id) ? (v < 2 ? v : 1 + v) : v || st.id === PG_FLY ? 99 : 2);
      };
      const [spot] = stations.map(st => ({ r: rank(st), h: past(p, st.id), ...seat(p, s.id, st) })).filter(x => x.it && x.r < 99)
        .sort((a, b) => a.r - b.r || a.h - b.h || b.free - a.free);
      if (spot) book(p.id, s.id, spot.it);
    }));

    let score = 0, wishes = 0, met = 0;
    for (const p of people) {
      let any = 0;
      p.wishes.forEach((st, k) => {
        if (!stations.some(s => s.id === st)) return;
        wishes++;
        if (visits(p, st)) { met++; any = 1; score += 100 / (k + 1) / (1 + past(p, st)); }
      });
      if (p.wishPlane && Object.values(items.get(p.id)).some(it => it.pl === p.wishPlane)) score += 40;
      if (p.wishes.length && !any) score -= 300; // niemand soll ganz leer ausgehen
      score += Object.keys(items.get(p.id)).length;
    }
    if (!best || score > best.score) best = { score, items, wishes, met };
  }
  return best;
}
console.assert((() => {
  const st = [{ id: 'a', capacity: 1 }, { id: 'b', capacity: 1 }], people = ['1', '2'].map(id => ({ id, name: id, wishes: ['a'] }));
  const { items, met } = planProgram({ people, slots: [{ id: 'x' }, { id: 'y' }], stations: st, planes: [], kept: new Map(), history: new Map(), tries: 5 });
  return met === 2 && ['x', 'y'].every(s => items.get('1')[s].st !== items.get('2')[s].st);
})(), 'Programmplaner verteilt falsch');

// Pläne speichern (nur geänderte) und dabei die Runden des Tages festhalten
async function savePlans(ctx, changes) {
  if (!ctx.days.some(d => d.date === ctx.date)) await DB.save('bayProgram', { id: `tag-${ctx.date}`, kind: 'day', date: ctx.date, slots: ctx.slots.map(({ id, from, to }) => ({ id, from, to })) });
  for (const [person, items] of changes) {
    const old = ctx.plans.find(x => x.date === ctx.date && x.person === person);
    if (JSON.stringify(old?.items || {}) === JSON.stringify(items)) continue;
    await DB.save('bayProgram', { ...(old || {}), id: `plan-${ctx.date}-${person}`, kind: 'plan', date: ctx.date, person, items });
  }
}

async function autoPlan(ctx) {
  const slots = openSlots(ctx, pg.slot), open = new Set(slots.map(s => s.id));
  if (!slots.length) return toast('Dieser Tag ist schon vorbei');
  const people = ctx.people.filter(signsUp).map(p => ({ ...p, wishes: p.wishes || [] }));
  if (!people.length) return toast('Es gibt noch keine Teilnehmer');
  const blocked = new Map(people.map(p => [p.id, new Set(slots.filter(s => ctx.busy(p.id, s)).map(s => s.id))])); // Dienst geht vor
  const kept = new Map(people.map(p => [p.id, Object.fromEntries(Object.entries(ctx.itemsOf(p.id))
    .filter(([slot, it]) => !blocked.get(p.id).has(slot) && (it.fix || !open.has(slot))))]));
  // Was jemand an anderen Tagen schon hatte; beim Fliegen zählen auch die Starts aus der Startliste
  const history = new Map(people.map(p => {
    const h = {};
    for (const x of ctx.plans) if (x.person === p.id && x.date !== ctx.date) for (const it of Object.values(ctx.itemsOf(p.id, x.date))) h[it.st] = (h[it.st] || 0) + 1;
    h[PG_FLY] = Math.max(h[PG_FLY] || 0, flightsOf(p, ctx.starts).filter(f => f.start && f.date !== ctx.date).length);
    return [p.id, h];
  }));
  const res = planProgram({ people, slots, stations: ctx.stations, planes: ctx.planes, kept, history, blocked });
  await savePlans(ctx, new Map([...kept, ...res.items]));
  // Wer fliegt, aber nicht im gewünschten Flugzeug
  const other = people.filter(p => {
    const own = Object.values(res.items.get(p.id)).filter(it => it.pl);
    return p.wishPlane && own.length && !own.some(it => it.pl === p.wishPlane);
  }).length;
  toast(res.wishes ? `Programm erstellt: ${res.met} von ${res.wishes} Wünschen erfüllt${other ? `, ${other}× anderes Flugzeug als gewünscht` : ''}` : 'Programm erstellt – noch ohne Wünsche');
}

// ---------- Seite: Verteilen ----------
const pgTabs = active => `<nav class="tabs" aria-label="Programm">${[['', 'Verteilen'], ['/personen', 'Wünsche & Pläne'], ['/stationen', 'Stationen']]
  .map(([h, n]) => `<a class="${h === active ? 'active' : ''}" href="#/bayairn/programm${h}">${n}</a>`).join('')}</nav>`;
const pgDayInput = () => `<div><label for="pgDay">Tag</label><input id="pgDay" type="date" value="${pg.day}"></div>`;
const bindPgDay = render => document.getElementById('pgDay').addEventListener('change', ev => { if (ev.target.value) { pg.day = ev.target.value; ev.target.blur(); render(); } });
const placeName = st => { const n = fpArea(st.area)?.name || ''; return n === st.name ? '' : n; };

async function renderProgramm() {
  setTitle('Programm', '#/bayairn');
  pg.day ||= dayKey(new Date());
  const ctx = await loadPg(pg.day), people = ctx.people.filter(signsUp);
  if (!ctx.slots.some(s => s.id === pg.slot)) pg.slot = ctx.slots[0].id;
  if (!people.some(p => p.id === pg.pick)) pg.pick = '';
  const items = new Map(people.map(p => [p.id, ctx.itemsOf(p.id)]));
  const here = p => items.get(p.id)[pg.slot], slot = ctx.slots.find(s => s.id === pg.slot);
  const dutyText = d => `${dutyTitle(d)}, ${d.from}–${d.to}`;
  const at = (st, pl = '') => people.filter(p => here(p)?.st === st && (here(p).pl || '') === pl);
  const chip = p => {
    const band = bayBand(p.age), it = here(p), clash = it && ctx.busy(p.id, slot), others = dayOf(p, ctx.slots.filter(s => s !== slot));
    const today = slot.from ? [] : ctx.shifts.filter(d => d.date === pg.day && d.people.includes(p.id));
    return `<button class="pg-chip ${pg.pick === p.id ? 'picked' : ''}" data-p="${p.id}" aria-pressed="${pg.pick === p.id}">
      <i class="band ${band?.css || ''}"></i>${esc(p.name)}${it && p.wishes?.includes(it.st) && (!it.pl || !p.wishPlane || it.pl === p.wishPlane) ? '<span title="Wunsch">⭐</span>' : ''}${it?.fix ? '<span title="Von Hand gesetzt">📌</span>' : ''}${clash ? `<span title="${esc(dutyText(clash))}">⚠️ Dienst</span>` : ''}${today.map(d => `<span title="${esc(dutyText(d))}">🕘 ${d.from}–${d.to}</span>`).join('')}${others ? `<small>${esc(others)}</small>` : ''}</button>`;
  };
  // Wo die Person an diesem Tag schon eingeteilt ist
  const dayOf = (p, slots = ctx.slots) => slots.filter(s => items.get(p.id)[s.id]).map(s => {
    const it = items.get(p.id)[s.id], pl = ctx.planes.find(x => x.id === it.pl);
    return `${s.from || s.name}: ${pl ? planeName(pl) : ctx.stations.find(x => x.id === it.st).name}`;
  }).join(' · ');
  const zone = (st, pl, list, empty) => `<div class="pg-zone" data-st="${st}" data-pl="${pl}">${list.map(chip).join('') || `<span class="muted">${empty}</span>`}</div>`;
  const count = (n, cap) => `<span class="num ${n > cap ? 'pg-over' : 'muted'}">${n} / ${cap}</span>`;
  const todays = ctx.starts.filter(f => f.date === pg.day && f.start).length;
  const serving = people.filter(p => !here(p) && ctx.busy(p.id, slot)), pool = people.filter(p => !here(p) && !serving.includes(p));
  const picked = people.find(p => p.id === pg.pick);

  view.innerHTML = `${pgTabs('')}
    <div class="card">
      <div class="row">${pgDayInput()}
        <button class="btn primary shrink" id="pgAuto">✨ ${pg.slot === ctx.slots[0].id ? 'Automatisch planen' : `Ab ${slot.name} neu planen`}</button>
        <button class="btn shrink" id="pgSlots">🔁 Runden</button>
        <button class="btn shrink" id="pgPrint">🖨 Pläne drucken</button>
        <button class="btn danger shrink" id="pgClear">Tag leeren</button>
      </div>
      <div class="chips" role="group" aria-label="Runde">${ctx.slots.map(s => `<button class="chip ${s.id === pg.slot ? 'active' : ''}" data-slot="${s.id}">${s.label}</button>`).join('')}</div>
      <p class="muted" style="margin:10px 0 0">Person auf eine Station ziehen (am Handy kurz gedrückt halten) – oder erst die Person, dann die Station antippen.
        📌 bleibt beim automatischen Planen stehen, ⭐ ist ein Wunsch, 🕘 ein Dienst an diesem Tag.
        Unter dem Namen steht, wo die Person in den anderen Runden eingeteilt ist.</p>
    </div>
    ${people.length ? `<div id="pgBoard">
      <div class="card"><div class="card-head"><h2>Noch frei (${pool.length})</h2></div>${zone('', '', pool, 'Alle sind verteilt.')}
        ${serving.length ? `<p class="muted" style="margin:10px 0 0">⛔ Im Dienst: ${serving.map(p => `${esc(p.name)} (${esc(dutyText(ctx.busy(p.id, slot)))})`).join(' · ')}</p>` : ''}</div>
      <div class="pg-grid">${ctx.stations.map(st => st.id === PG_FLY ? `
        <div class="card pg-fly"><div class="card-head"><h2>🛫 ${esc(st.name)}</h2><a class="muted" href="#/bayairn/startliste">${todays} ${todays === 1 ? 'Start' : 'Starts'} geflogen</a></div>
          ${ctx.planes.map(pl => { const list = at(st.id, pl.id); return `<h3 class="sub-title">${esc(planeName(pl))} ${count(list.length, planeSeats(pl))}</h3>
            <p class="muted">${pl.twoSeat ? 'Doppelsitzer' : 'Einsitzer, nur zugewiesene Piloten'}${pl.pilots.length ? ` · ${pl.pilots.map(esc).join(', ')}` : ' · kein Pilot zugewiesen'}</p>${zone(st.id, pl.id, list, 'frei')}`; }).join('')
            || '<p class="muted">Kein Flugzeug fliegt gerade. <a href="#/bayairn/flugzeuge">Flugzeuge anlegen</a></p>'}</div>` : `
        <div class="card"><div class="card-head"><h2>${esc(st.name)}</h2>${count(at(st.id).length, st.capacity)}</div>
          ${placeName(st) || st.note ? `<p class="muted">${[placeName(st), st.note].filter(Boolean).map(esc).join(' · ')}</p>` : ''}${zone(st.id, '', at(st.id), 'frei')}</div>`).join('')}</div>
    </div>` : '<div class="card"><p style="margin:0">Noch keine Teilnehmer. <a href="#/bayairn/anmeldung">Zur Anmeldung</a></p></div>'}
    ${picked ? `<div class="pg-bar"><span class="grow"><strong>${esc(picked.name)}</strong><small>${esc(dayOf(picked) || 'an diesem Tag noch nicht eingeteilt')}</small></span><button class="btn small" id="pgPlan">Plan &amp; Wünsche</button><button class="btn small" id="pgUnpick">Abbrechen</button></div>` : ''}`;

  const $ = id => document.getElementById(id);
  bindPgDay(renderProgramm);
  view.querySelectorAll('[data-slot]').forEach(b => b.addEventListener('click', () => { pg.slot = b.dataset.slot; renderProgramm(); }));
  $('pgSlots').addEventListener('click', () => openSlotsEditor(ctx));
  $('pgPrint').addEventListener('click', () => printPlans(ctx, ctx.people, [pg.day]));
  $('pgAuto').addEventListener('click', async ev => { ev.currentTarget.disabled = true; await autoPlan(ctx); renderProgramm(); });
  $('pgClear').addEventListener('click', async () => {
    if (!openSlots(ctx).length) return toast('Dieser Tag ist schon vorbei');
    if (!confirm(`Alle Einteilungen am ${dayLabel(pg.day)} entfernen, auch die von Hand gesetzten?`)) return;
    await savePlans(ctx, people.map(p => [p.id, {}]));
    renderProgramm();
  });
  $('pgPlan')?.addEventListener('click', () => openPersonPlan(picked.id, renderProgramm));
  $('pgUnpick')?.addEventListener('click', () => { pg.pick = ''; renderProgramm(); });
  if (!$('pgBoard')) return;
  const move = async (pid, z) => {
    const p = people.find(x => x.id === pid), { st, pl } = z.dataset, now = here(p);
    pg.pick = '';
    if (!pg.slot || (now?.st || '') === st && (now?.pl || '') === pl) return renderProgramm();
    const duty = st && ctx.busy(pid, slot);
    if (duty) { toast(`${p.name} hat in dieser Zeit Dienst (${dutyText(duty)})`); return renderProgramm(); }
    const plane = ctx.planes.find(x => x.id === pl);
    if (plane && !mayFly(p, plane) && !confirm(`${planeName(plane)} ist ein Einsitzer und ${p.name} ist kein zugewiesener Pilot. Trotzdem einteilen?`)) return renderProgramm();
    const next = { ...items.get(pid) };
    if (st) next[pg.slot] = { st, pl, fix: true }; else delete next[pg.slot];
    await savePlans(ctx, [[pid, next]]);
    renderProgramm();
  };
  // Grün: geht. Rot: die Person hat in dieser Runde Dienst. Ohne Farbe: Einsitzer, für den sie nicht zugewiesen ist
  const mark = pid => {
    const p = people.find(x => x.id === pid), duty = ctx.busy(pid, slot);
    view.querySelectorAll('.pg-zone[data-st]:not([data-st=""])').forEach(z => {
      const plane = ctx.planes.find(x => x.id === z.dataset.pl);
      if (duty) { z.classList.add('drag-no'); z.dataset.why = `${p.name} hat in dieser Zeit Dienst (${dutyText(duty)})`; } else if (!plane || mayFly(p, plane)) z.classList.add('drag-ok');
    });
  };
  bindPgDrag($('pgBoard'), move, mark);
  if (pg.pick) mark(pg.pick);
  $('pgBoard').addEventListener('click', ev => {
    const c = ev.target.closest('.pg-chip'), z = ev.target.closest('.pg-zone');
    if (pg.pick && z && c?.dataset.p !== pg.pick) return move(pg.pick, z);
    if (c) { pg.pick = pg.pick === c.dataset.p ? '' : c.dataset.p; renderProgramm(); }
  });
}

// Ziehen mit Maus, Stift und Finger (Finger: kurz halten, sonst wird gescrollt)
// mark(Person, Chip) setzt beim Losziehen „drag-ok“ und „drag-no“ (mit data-why) an die Ziele; bottom: Kante, an der weitergescrollt wird
function bindPgDrag(board, drop, mark, bottom = () => innerHeight) {
  let drag = null;
  const zoneAt = ev => document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.pg-zone');
  const begin = () => {
    drag.on = true;
    editing = true; // solange zeichnet der Abgleich die Seite nicht neu
    const g = drag.ghost = drag.chip.cloneNode(true);
    g.classList.add('pg-ghost');
    document.body.append(g);
    drag.chip.classList.add('dragging');
    clearMarks();
    mark(drag.chip.dataset.p, drag.chip);
    drag.scroll = setInterval(() => { if (drag.y < 90) scrollBy(0, -14); else if (drag.y > bottom() - 70 && drag.y < bottom()) scrollBy(0, 14); }, 30);
    follow();
  };
  const follow = () => { drag.ghost.style.transform = `translate(${drag.x + 8}px, ${drag.y - 44}px)`; };
  const clearMarks = () => {
    board.querySelectorAll('.drag-ok, .drag-no').forEach(z => z.classList.remove('drag-ok', 'drag-no'));
    board.querySelectorAll('.dp-busy').forEach(x => x.remove());
  };
  const end = () => {
    if (!drag) return;
    if (drag.on) clearMarks();
    clearTimeout(drag.hold); clearInterval(drag.scroll);
    drag.ghost?.remove(); drag.chip.classList.remove('dragging');
    document.querySelectorAll('.pg-zone.over').forEach(z => z.classList.remove('over'));
    drag.stop.abort();
    if (drag.on) editing = null;
    drag = null;
  };
  board.addEventListener('pointerdown', ev => {
    const chip = ev.target.closest('.pg-chip');
    if (!chip || drag || ev.button) return;
    const stop = new AbortController(), opt = { signal: stop.signal };
    drag = { chip, stop, x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, id: ev.pointerId };
    if (ev.pointerType === 'touch') drag.hold = setTimeout(begin, 220);
    addEventListener('pointermove', e => {
      if (e.pointerId !== drag.id) return;
      drag.x = e.clientX; drag.y = e.clientY;
      if (!drag.on) {
        if (Math.hypot(drag.x - drag.x0, drag.y - drag.y0) < 7) return;
        if (e.pointerType === 'touch') return end(); // vor dem Halten bewegt: das ist Scrollen
        begin();
      }
      follow();
      const z = zoneAt(e);
      document.querySelectorAll('.pg-zone.over').forEach(x => x !== z && x.classList.remove('over'));
      z?.classList.add('over');
    }, opt);
    addEventListener('pointerup', e => {
      if (e.pointerId !== drag.id) return;
      const { on, chip: c } = drag, z = on && zoneAt(e), no = z && z.classList.contains('drag-no');
      end();
      if (!on) return;
      addEventListener('click', x => { x.stopPropagation(); x.preventDefault(); }, { capture: true, once: true, signal: AbortSignal.timeout(80) }); // kein Antippen nach dem Ziehen
      if (no) toast(z.dataset.why);
      else if (z) drop(c.dataset.p, z, c, e.clientX);
    }, opt);
    addEventListener('pointercancel', end, opt);
  });
  board.addEventListener('touchmove', ev => { if (drag?.on) ev.preventDefault(); }, { passive: false });
  board.addEventListener('contextmenu', ev => { if (ev.target.closest('.pg-chip')) ev.preventDefault(); });
}

// ---------- Runden eines Tages ----------
function openSlotsEditor(ctx) {
  const modal = openModal(`
    <div class="modal-head"><div class="grow"><h2>Runden</h2><span class="muted">${dayLabel(ctx.date)}</span></div>
      <button class="icon-btn" data-close aria-label="Schließen">✕</button></div>
    <p class="muted">In jeder Runde ist eine Person an einer Station. Uhrzeiten sind freiwillig. Nur bei Runden mit Uhrzeit weiß die App, wer gerade Dienst hat, und lässt diese Leute aus. Neue Tage übernehmen die Runden.</p>
    <form id="rdForm" class="ev-form"><div id="rdList"></div>
      <button class="btn" type="button" id="rdAdd">＋ Runde</button>
      <p class="form-error" hidden></p>
      <div class="modal-actions"><span class="grow"></span><button class="btn" type="button" data-close>Abbrechen</button><button class="btn primary" type="submit">Speichern</button></div>
    </form>`);
  const slots = ctx.slots.map(({ id, from, to }) => ({ id, from, to })), list = modal.querySelector('#rdList');
  const draw = () => { list.innerHTML = slots.map((s, i) => `<div class="row pg-round" data-i="${i}"><strong class="shrink">${i + 1}.</strong>
    <input type="time" data-k="from" value="${s.from}" aria-label="Beginn Runde ${i + 1}, freiwillig"><input type="time" data-k="to" value="${s.to}" aria-label="Ende Runde ${i + 1}, freiwillig">
    <button class="btn small shrink" type="button" aria-label="Runde ${i + 1} entfernen" ${slots.length > 1 ? '' : 'disabled'}>✕</button></div>`).join(''); };
  draw();
  const row = ev => +ev.target.closest('.row').dataset.i;
  list.addEventListener('input', ev => { slots[row(ev)][ev.target.dataset.k] = ev.target.value; });
  list.addEventListener('click', ev => { if (ev.target.closest('button')) { slots.splice(row(ev), 1); draw(); } });
  modal.querySelector('#rdAdd').addEventListener('click', () => { slots.push({ id: DB.uuid(), from: '', to: '' }); draw(); });
  modal.querySelector('#rdForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const timed = slots.filter(s => s.from || s.to), e = modal.querySelector('.form-error');
    e.textContent = timed.some(s => !s.from || !s.to) ? 'Bitte Beginn und Ende eintragen oder beides leer lassen.'
      : timed.some((s, i) => s.to <= s.from || (i && s.from < timed[i - 1].to)) ? 'Runden müssen vorwärts laufen und dürfen sich nicht überschneiden.' : '';
    e.hidden = !e.textContent;
    if (e.textContent) return;
    await DB.save('bayProgram', { ...(ctx.days.find(d => d.date === ctx.date) || {}), id: `tag-${ctx.date}`, kind: 'day', date: ctx.date, slots });
    closeModal();
    renderProgramm();
  });
}

// ---------- Seite: Wünsche & Pläne ----------
const stationWishes = (p, stations) => (p.wishes || []).filter(w => w !== PG_FLY && stations.some(s => s.id === w));
const wishFields = (p, { stations, planes }) => {
  const own = stationWishes(p, stations), fly = p.wishes?.includes(PG_FLY) && (planes.some(x => x.id === p.wishPlane) ? p.wishPlane : 'egal');
  const opt = (v, text) => `<option value="${v}" ${v === (fly || '') ? 'selected' : ''}>${esc(text)}</option>`;
  return `<div class="pg-wishes" data-id="${p.id}"><span class="muted">Stationen</span><div class="chips">${stations.filter(s => s.id !== PG_FLY).map(s => {
    const i = own.indexOf(s.id);
    return `<button type="button" class="chip ${i >= 0 ? 'active' : ''}" data-st="${s.id}" aria-pressed="${i >= 0}">${i >= 0 ? `${i + 1}. ` : ''}${esc(s.name)}</button>`;
  }).join('')}</div>${stations.some(s => s.id === PG_FLY) ? `<label class="muted">Fliegen<select>${opt('', 'Möchte nicht fliegen')}${opt('egal', 'Ja, Flugzeug egal')}${planes.map(x =>
    opt(x.id, planeName(x) + (x.twoSeat ? '' : ' (Einsitzer, nur zugewiesene Piloten)'))).join('')}</select></label>` : ''}</div>`;
};
// Station antippen hängt den Wunsch hinten an, nochmal antippen nimmt ihn weg
function bindWishes(root, people, ctx, save = p => DB.save('bayParticipant', p)) {
  const update = async (box, fly, change) => {
    const p = people.find(x => x.id === box.dataset.id), own = change(stationWishes(p, ctx.stations));
    p.wishes = [...(fly ? [PG_FLY] : []), ...own];
    p.wishPlane = fly === 'egal' ? '' : fly;
    box.outerHTML = wishFields(p, ctx);
    Object.assign(p, await save(p));
  };
  root.addEventListener('click', ev => {
    const c = ev.target.closest('.pg-wishes .chip'), box = c?.closest('.pg-wishes'), st = c?.dataset.st;
    if (c) update(box, box.querySelector('select')?.value || '', own => own.includes(st) ? own.filter(w => w !== st) : [...own, st]);
  });
  root.addEventListener('change', ev => {
    const box = ev.target.closest('.pg-wishes');
    if (box) update(box, ev.target.value, own => own);
  });
}

async function renderProgrammPersonen() {
  setTitle('Programm', '#/bayairn');
  pg.day ||= dayKey(new Date());
  const ctx = await loadPg(pg.day), people = ctx.people.filter(signsUp);
  view.innerHTML = `${pgTabs('/personen')}
    <div class="card">
      <div class="action-row"><a class="btn" href="#/bayairn/anmeldung">＋ Teilnehmer anlegen</a><button class="btn" id="pgAll" ${ctx.people.length ? '' : 'disabled'}>🖨 Alle Pläne drucken</button></div>
      <p class="muted" style="margin:10px 0 0">Tippe die Stationen in der Reihenfolge an, wie wichtig sie sind. Fliegen bekommt nur, wer es sich wünscht. Danach unter „Verteilen“ auf „✨ Automatisch planen“.</p>
      <input type="search" id="pgSearch" placeholder="🔍 Name oder Verein suchen …" autocomplete="off" value="${esc(pg.query)}" style="margin-top:12px">
      <ul class="list" id="pgPeople"></ul>
    </div>`;
  const list = document.getElementById('pgPeople');
  const draw = () => {
    const q = norm(pg.query), found = people.filter(p => !q || norm(`${p.name} ${p.group || ''}`).includes(q));
    list.innerHTML = found.map(p => `<li class="pg-person"><div class="grow"><strong>${esc(p.name)}</strong>${wishFields(p, ctx)}</div>
      <button class="btn small" data-plan="${p.id}">Plan</button></li>`).join('') || `<li><span class="muted">${people.length ? 'Niemand gefunden.' : 'Noch keine Teilnehmer.'}</span></li>`;
  };
  draw();
  bindWishes(list, people, ctx);
  list.addEventListener('click', ev => { const b = ev.target.closest('[data-plan]'); if (b) openPersonPlan(b.dataset.plan, renderProgrammPersonen); });
  document.getElementById('pgSearch').addEventListener('input', ev => { pg.query = ev.target.value; draw(); });
  document.getElementById('pgAll').addEventListener('click', () => printPlans(ctx, ctx.people, planDays(ctx)));
}

const planDays = ctx => [...new Set([...ctx.plans.map(p => p.date), ...ctx.starts.map(f => f.date), ...ctx.shifts.map(d => d.date)])].sort();
// Ein Tag einer Person: erst die Runden ohne Uhrzeit, dann Runden, Dienste und wirklich geflogene Starts nach Uhrzeit
function dayLines(ctx, p, date) {
  const items = ctx.itemsOf(p.id, date);
  const lines = ctx.slotsOf(date).filter(s => items[s.id]).map(s => {
    const it = items[s.id], st = ctx.stations.find(x => x.id === it.st), pl = ctx.planes.find(x => x.id === it.pl);
    return { from: s.from, when: s.label, what: st.name + (pl ? ` mit ${planeName(pl)}` : ''), more: [placeName(st), st.note].filter(Boolean).join(' · ') };
  });
  for (const f of flightsOf(p, ctx.starts)) if (f.date === date && f.start)
    lines.push({ from: f.start, when: f.start + (f.land ? `–${f.land}` : ''), what: `🛫 Start mit ${f.aircraft}`, more: `Richtung ${f.direction} · ${FP_METHODS[f.method]}` });
  for (const d of ctx.shifts) if (d.date === date && d.people.includes(p.id))
    lines.push({ from: d.from, when: `${d.from}–${d.to}`, what: dutyTitle(d), more: [fpArea(d.area)?.name, towDir(d.area) && `Richtung ${towDir(d.area)}`, d.note].filter(Boolean).join(' · ') });
  return lines.sort((a, b) => a.from.localeCompare(b.from));
}

async function openPersonPlan(id, onClose) {
  const ctx = await loadPg(pg.day), p = ctx.people.find(x => x.id === id);
  if (!p) return;
  const days = planDays(ctx).map(d => [d, dayLines(ctx, p, d)]).filter(([, l]) => l.length);
  const modal = openModal(`
    <div class="modal-head"><div class="grow"><h2>${esc(p.name)}</h2>${p.group ? `<span class="muted">${esc(p.group)}</span>` : ''}</div>
      <button class="icon-btn" data-close aria-label="Schließen">✕</button></div>
    <h3 class="sub-title">Programmwünsche</h3>${wishFields(p, ctx)}
    ${days.map(([d, l]) => `<h3 class="sub-title">${dayLabel(d)}</h3><ul class="list">${l.map(x => `<li><span class="num">${x.when}</span>
      <span class="grow"><strong>${esc(x.what)}</strong>${x.more ? `<br><span class="muted">${esc(x.more)}</span>` : ''}</span></li>`).join('')}</ul>`).join('')
      || '<h3 class="sub-title">Programm</h3><p class="muted">Noch nichts geplant.</p>'}
    <div class="modal-actions"><span class="grow"></span><button class="btn" id="ppPrint" ${days.length ? '' : 'disabled'}>🖨 Drucken</button><button class="btn primary" data-close>Fertig</button></div>`, { onClose });
  bindWishes(modal, [p], ctx);
  modal.querySelector('#ppPrint').addEventListener('click', () => printPlans(ctx, [p], days.map(([d]) => d)));
}

// Druck: je Person ein Block mit ihrem Programm
function printPlans(ctx, people, days) {
  const blocks = people.map(p => [p, days.map(d => [d, dayLines(ctx, p, d)]).filter(([, l]) => l.length)]).filter(([, d]) => d.length);
  if (!blocks.length) return toast('Es ist noch niemand eingeteilt');
  printNow(`<div class="wa-print">${blocks.map(([p, list]) => `<section class="pg-sheet">
    <h1>${esc(p.name)}</h1><p>${[p.group, p.age !== '' && p.age != null ? `Armband ${bayBand(p.age).name}` : ''].filter(Boolean).map(esc).join(' · ')}</p>
    ${list.map(([d, l]) => `<h2>${dayLabel(d)}</h2><table><tbody>${l.map(x => `<tr><td style="width:90px"><b>${x.when}</b></td><td>${esc(x.what)}</td><td>${esc(x.more)}</td></tr>`).join('')}</tbody></table>`).join('')}
  </section>`).join('')}</div>`);
}

// ---------- Seite: Stationen ----------
async function renderProgrammStationen() {
  setTitle('Programm', '#/bayairn');
  const { stations, planes } = await loadPg(dayKey(new Date()));
  view.innerHTML = `${pgTabs('/stationen')}
    <div class="card">
      <div class="card-head"><h2>Stationen</h2><button class="btn primary" id="stNew">＋ Station</button></div>
      <ul class="list">${stations.map(s => `<li><button class="fp-row" data-id="${s.id}" style="--c:${fpArea(s.area)?.color || '#8a96a3'}"><i></i><span class="grow"><strong>${esc(s.name)}</strong>
        <span class="muted">${[placeName(s), s.id === PG_FLY ? `${planes.reduce((n, p) => n + planeSeats(p), 0)} Plätze je Runde in ${planes.length} Flugzeugen` : `${s.capacity} Plätze je Runde`, s.note].filter(Boolean).map(esc).join(' · ')}</span></span><span class="muted">✎</span></button></li>`).join('')}</ul>
      <p class="muted" style="margin:10px 0 0">Die Plätze beim Fliegen kommen von den <a href="#/bayairn/flugzeuge">Flugzeugen</a>.</p>
    </div>`;
  document.getElementById('stNew').addEventListener('click', () => openStation(null));
  view.querySelectorAll('.fp-row').forEach(b => b.addEventListener('click', () => openStation(stations.find(s => s.id === b.dataset.id))));
}

function openStation(s) {
  const fly = s?.id === PG_FLY;
  const modal = openModal(`
    <div class="modal-head"><div class="grow"><h2>${s ? esc(s.name) : 'Neue Station'}</h2></div><button class="icon-btn" data-close aria-label="Schließen">✕</button></div>
    <form id="stForm" class="ev-form">
      <label for="stName">Name</label><input id="stName" required maxlength="60" autocomplete="off" value="${esc(s?.name || '')}" placeholder="z. B. Funksprechen, Fallschirm packen">
      ${fly ? '' : `<div class="row">
        <div><label for="stArea">Ort</label><select id="stArea">${FP_AREAS.filter(a => !a.inside).map(a => `<option value="${a.id}" ${a.id === (s?.area || 'casino') ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div>
        <div class="shrink" style="width:130px"><label for="stCap">Plätze je Runde</label><input id="stCap" type="number" min="1" max="500" required inputmode="numeric" value="${s?.capacity || 8}"></div>
      </div>`}
      <label for="stNote">Hinweis für die Teilnehmer (optional)</label><input id="stNote" maxlength="200" autocomplete="off" value="${esc(s?.note || '')}" placeholder="z. B. Leitung, was mitzubringen ist">
      <div class="modal-actions">${s && !fly ? '<button class="btn danger" type="button" id="stDelete">Löschen</button>' : ''}<span class="grow"></span>
        <button class="btn" type="button" data-close>Abbrechen</button><button class="btn primary" type="submit">${s ? 'Speichern' : 'Anlegen'}</button></div>
    </form>`);
  const $ = id => modal.querySelector('#' + id);
  if (!s) $('stName').focus();
  $('stForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const name = $('stName').value.trim();
    if (!name) return $('stName').focus();
    await DB.save('bayProgram', { ...(s || {}), kind: 'station', name, note: $('stNote').value.trim(), ...(fly ? {} : { area: $('stArea').value, capacity: Math.max(1, parseInt($('stCap').value, 10) || 1) }) });
    closeModal();
    renderProgrammStationen();
  });
  $('stDelete')?.addEventListener('click', async () => {
    if (!confirm(`Station „${s.name}“ löschen? Wer dort eingeteilt ist, wird wieder frei.`)) return;
    await DB.remove(await DB.save('bayProgram', { ...s, kind: 'station' })); // Vorgaben haben noch keinen eigenen Eintrag
    closeModal();
    renderProgrammStationen();
  });
}

// ---------- Stationen im Fenster eines Kartenbereichs ----------
function stationsHtml(ctx, area) {
  return ctx.stations.filter(s => s.area === area).map(s => `<h3 class="sub-title">🎯 Station ${esc(s.name)} heute</h3>${s.note ? `<p class="muted">${esc(s.note)}</p>` : ''}
    <ul class="list">${ctx.slots.map(r => {
      const who = ctx.people.filter(p => ctx.itemsOf(p.id)[r.id]?.st === s.id);
      return `<li><span class="num">${r.label}</span><span class="grow ${who.length ? '' : 'muted'}">${who.map(p => esc(p.name)).join(', ') || 'niemand eingeteilt'}</span></li>`;
    }).join('')}</ul>`).join('');
}
