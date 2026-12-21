// BayAirn-Programm: Jeder Teilnehmer fliegt einmal und macht bei einem Programm mit, beides zu festen Zeiten.
// Personen per Ziehen verteilen oder automatisch planen, Rahmenprogramm für alle, Einzelpläne zum Drucken.
// Alles liegt in einem Datentyp (bayProgram), damit der Abgleich nur eine Sammlung zusätzlich abfragt:
//   kind 'station' {name, area, capacity, duration, note}   ein Programm (oder Fliegen), area = Ort auf der Karte, capacity = Plätze je Durchgang, duration in Minuten
//   kind 'day'     {id: 'tag-<Datum>', date, from, to}   von wann bis wann das Programm an diesem Tag läuft
//   kind 'plan'    {id: 'plan-<Datum>-<Teilnehmer>', date, person, items: {fly, prog}}   je {st, pl, from, to, fix}
//                  st = Programm, pl = Flugzeug (nur beim Fliegen), fix = von Hand gesetzt
//   kind 'frame'   {name, date, from, to (oder leer), area (oder leer), note}   Rahmenprogramm wie Essen, steht auf jedem Einzelplan
// Wünsche stehen beim Teilnehmer: bayParticipant.wishes = [Programm, …], der wichtigste zuerst,
//   wishPlane = gewünschtes Flugzeug oder leer. Ist es voll, gibt es ein anderes. noFly = möchte nicht fliegen
// Recht: „bayairn“.

const PG_FLY = 'station-fliegen';
// Vorgaben; wer sie ändert, speichert einen Eintrag mit derselben id darüber
const PG_STATIONS = [{ id: PG_FLY, name: 'Fliegen', area: 'bahn', capacity: 0, note: '' }];
const pg = { day: '', pick: '', query: '', open: false };

const planeSeats = p => p.seats || 1;
// Dauer in Minuten; beim Flugzeug gilt sie für alle desselben Musters
const planeMinutes = p => p.duration || 30;
const programMinutes = s => s.duration || 60;
// Einsitzer dürfen nur die zugewiesenen Piloten fliegen
const mayFly = (person, plane) => !!plane.twoSeat || plane.pilots.some(n => norm(n) === norm(person.name));
const flightsOf = (p, starts) => starts.filter(f => norm(f.pilot) === norm(p.name) || norm(f.copilot) === norm(p.name));
const clashes = (a, b) => a.from < b.to && b.from < a.to; // beide am selben Tag

// Feste Zeiten: Durchgänge von `length` Minuten hintereinander; was in eine Sperrzeit ragen würde, beginnt danach
function sessionsOf(length, { from, to }, blocks = []) {
  const out = [], end = minutes(to);
  for (let t = minutes(from); t + length <= end;) {
    const s = { from: clock(t), to: clock(t + length) }, b = blocks.find(x => clashes(x, s));
    if (b) t = minutes(b.to); else { out.push(s); t += length; }
  }
  return out;
}
console.assert(sessionsOf(45, { from: '09:00', to: '13:00' }, [{ from: '10:00', to: '11:15' }]).map(s => s.from).join() === '09:00,11:15,12:00', 'Durchgänge falsch');

async function loadPg(date) {
  const [people, planes, starts, duties, recs] = await Promise.all([
    DB.all('bayParticipant'), DB.all('bayPlane'), DB.all('bayStart'), DB.all('bayDuty'), DB.all('bayProgram', { includeDeleted: true })]);
  people.sort(byName);
  duties.sort(byDuty);
  const own = new Map(recs.filter(r => r.kind === 'station').map(r => [r.id, r]));
  const stations = [...PG_STATIONS.map(s => own.get(s.id) || s), ...[...own.values()].filter(r => !PG_STATIONS.some(s => s.id === r.id)).sort(byName)]
    .filter(s => !s.deleted);
  // Tage aus der Zeit der Runden: Beginn der ersten bis Ende der letzten Runde. Ein neuer Tag übernimmt die Zeiten des letzten davor
  const days = recs.filter(r => r.kind === 'day' && !r.deleted).map(r => ({ ...r, from: r.from || r.slots?.[0]?.from, to: r.to || r.slots?.[r.slots.length - 1]?.to }))
    .filter(r => r.from && r.to).sort((a, b) => a.date.localeCompare(b.date));
  const { from, to } = days.filter(x => x.date <= date).pop() || { from: '09:00', to: '17:00' };
  const flying = planes.filter(p => p.flies).sort(byPlane);
  const shifts = duties.filter(d => d.date).flatMap(shiftsOf).filter(s => [NOBODY, ...people].some(p => p.id === s.shift.id)).concat(planeShifts(planes, people)).sort(byDuty);
  const frames = recs.filter(r => r.kind === 'frame' && !r.deleted).sort(byDuty);
  // Rahmenprogramm ohne Ende sperrt nichts; über Mitternacht zählt bis Tagesende
  const blocks = frames.filter(f => f.date === date && f.to).map(f => ({ ...f, to: f.to > f.from ? f.to : '23:59' }));
  const ctx = { date, people, frames, planes: flying, starts, duties, shifts, stations, days, from, to,
    // Alles, was angeboten wird, mit seinen festen Zeiten: jedes Flugzeug und jedes Programm
    units: [...flying.map(plane => ({ st: PG_FLY, pl: plane.id, plane, cap: planeSeats(plane), sessions: sessionsOf(planeMinutes(plane), { from, to }, blocks) })),
      ...stations.filter(s => s.id !== PG_FLY).map(s => ({ st: s.id, pl: '', cap: s.capacity, sessions: sessionsOf(programMinutes(s), { from, to }, blocks) }))],
    // Ins Programm kommen nur Teilnehmer; Pläne von Leuten, die inzwischen Funktionäre sind, zählen nicht
    plans: recs.filter(r => r.kind === 'plan' && !r.deleted && people.some(p => p.id === r.person && signsUp(p))) };
  // {fly, prog} der Person an einem Tag; Einträge zu gelöschten Programmen oder Flugzeugen und aus der Zeit der Runden zählen nicht
  ctx.itemsOf = (pid, d = date) => {
    const { fly, prog } = ctx.plans.find(x => x.date === d && x.person === pid)?.items || {};
    return { ...(fly && flying.some(p => p.id === fly.pl) ? { fly } : {}), ...(prog && stations.some(s => s.id === prog.st) ? { prog } : {}) };
  };
  ctx.itemName = it => it.pl ? planeName(flying.find(p => p.id === it.pl)) : stations.find(s => s.id === it.st).name;
  // Dienst, der die Person in dieser Zeit sperrt, und Rahmenprogramm, das darin liegt
  ctx.busy = (pid, x) => dutyAt(shifts, pid, { date, from: x.from, to: x.to });
  ctx.frameAt = x => blocks.find(f => clashes(f, x));
  // Was der Person über alle Tage noch fehlt; today = ihre Einteilung am gewählten Tag
  ctx.missing = (p, today = ctx.itemsOf(p.id)) => {
    const had = [today, ...ctx.plans.filter(x => x.person === p.id && x.date !== date).map(x => ctx.itemsOf(p.id, x.date))];
    return { fly: !p.noFly && !had.some(x => x.fly) && !flightsOf(p, starts).some(f => f.start), prog: !had.some(x => x.prog) };
  };
  return ctx;
}

// ---------- Planer ----------
// Jeder Teilnehmer bekommt einen Flug und ein Programm, die sich nicht überschneiden.
// people: [{id, need: {fly, prog}, spots: {fly, prog}}], spots = Zeiten, zu denen die Person könnte: [{st, pl, from, to, cap, rank}], rank 0 = liebster Wunsch
// kept: Map id → {fly, prog}, was schon feststeht. Mehrere Anläufe mit gemischter Reihenfolge, der beste gewinnt.
function planProgram({ people, kept, tries = 60 }) {
  const key = x => `${x.pl || x.st}|${x.from}`, worth = rank => 1000 + 100 / (rank + 1);
  const wanted = ['fly', 'prog'].flatMap(k => people.filter(p => p.need[k] && p.spots[k].length).map(p => ({ k, p, ranks: new Set(p.spots[k].map(x => x.rank)) })));
  const goal = wanted.reduce((n, w) => n + worth(Math.min(...w.ranks)), 0);
  let best = null;
  for (let n = 0; n < tries; n++) {
    const items = new Map(people.map(p => [p.id, { ...kept.get(p.id) }])), used = new Map(), count = x => used.get(key(x)) || 0;
    const book = x => used.set(key(x), count(x) + 1);
    items.forEach(own => Object.values(own).forEach(book));
    // Wer die wenigsten Möglichkeiten hat, kommt zuerst dran
    const order = wanted.map(w => [w.p.spots[w.k].length, Math.random(), w]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]);
    let score = 0;
    for (const k of ['fly', 'prog']) {
      const mine = order.filter(w => w.k === k);
      // Erst alle Erstwünsche, dann die Zweitwünsche …, zuletzt alle ohne erfüllbaren Wunsch
      for (const rank of [...new Set(mine.flatMap(w => [...w.ranks]))].sort((a, b) => a - b)) for (const { p, ranks } of mine) {
        const own = items.get(p.id);
        if (own[k] || !ranks.has(rank)) continue;
        // Angefangene Gruppen zuerst füllen, sonst die früheste Zeit
        let pick = null, begun = false;
        for (const x of p.spots[k]) {
          const c = count(x);
          if (x.rank !== rank || c >= x.cap || Object.values(own).some(y => clashes(x, y))) continue;
          if (!pick || (c > 0) > begun || ((c > 0) === begun && x.from < pick.from)) { pick = x; begun = c > 0; }
        }
        if (!pick) continue;
        own[k] = { st: pick.st, pl: pick.pl, from: pick.from, to: pick.to, fix: false };
        book(pick);
        score += worth(rank);
      }
    }
    if (!best || score > best.score) best = { score, items };
    if (score > goal - .001) break;
  }
  return best;
}
console.assert((() => {
  const spot = (st, pl, from, to) => ({ st, pl, from, to, cap: 1, rank: 0 }), need = { fly: true, prog: true };
  const spots = { fly: [spot(PG_FLY, 'f', '09:00', '09:30'), spot(PG_FLY, 'f', '09:30', '10:00')], prog: [spot('a', '', '09:00', '09:30'), spot('a', '', '09:30', '10:00')] };
  const { items } = planProgram({ people: ['1', '2'].map(id => ({ id, need, spots })), kept: new Map() });
  return [...items.values()].every(x => x.fly && x.prog && !clashes(x.fly, x.prog)) && items.get('1').fly.from !== items.get('2').fly.from;
})(), 'Programmplaner verteilt falsch');

// Pläne speichern, nur geänderte
async function savePlans(ctx, changes) {
  for (const [person, items] of changes) {
    const old = ctx.plans.find(x => x.date === ctx.date && x.person === person);
    if (JSON.stringify(old?.items || {}) === JSON.stringify(items)) continue;
    await DB.save('bayProgram', { ...(old || {}), id: `plan-${ctx.date}-${person}`, kind: 'plan', date: ctx.date, person, items });
  }
}

const dayOver = ctx => ctx.date < dayKey(new Date()) || (ctx.date === dayKey(new Date()) && nowTime() >= ctx.to);
// Womit die Seite aufgeht: der nächste Tag mit Programmzeit oder Rahmenprogramm, sonst heute
async function firstDay() {
  const ctx = await loadPg(dayKey(new Date()));
  return [...ctx.days, ...ctx.frames].map(x => x.date).filter(d => d > ctx.date || (d === ctx.date && !dayOver(ctx))).sort()[0] || ctx.date;
}

async function autoPlan(ctx) {
  const now = ctx.date === dayKey(new Date()) ? nowTime() : ''; // heute zählt nur, was noch kommt
  if (dayOver(ctx)) return toast('Die Programmzeit an diesem Tag ist vorbei. Bitte oben einen anderen Tag wählen.');
  if (ctx.units.length && !ctx.units.some(u => u.sessions.some(s => s.from >= now))) return toast('An diesem Tag ist keine Zeit mehr frei. Bitte Programmzeit und Rahmenprogramm prüfen.');
  const all = ctx.people.filter(signsUp);
  if (!all.length) return toast('Es gibt noch keine Teilnehmer');
  // Dienst geht vor
  const kept = new Map(all.map(p => [p.id, Object.fromEntries(Object.entries(ctx.itemsOf(p.id)).filter(([, it]) => it.from < now || (it.fix && !ctx.busy(p.id, it))))]));
  const people = all.map(p => {
    const wishes = programWishes(p, ctx.stations);
    const spots = (units, rank) => units.flatMap(u => u.sessions.map(s => ({ st: u.st, pl: u.pl, cap: u.cap, rank: rank(u), ...s }))).filter(x => x.from >= now && !ctx.busy(p.id, x));
    return { id: p.id, need: ctx.missing(p, kept.get(p.id)), spots: {
      fly: spots(ctx.units.filter(u => u.plane && mayFly(p, u.plane)), u => u.pl === p.wishPlane ? 0 : u.plane.pilots.some(n => norm(n) === norm(p.name)) ? 1 : 2),
      prog: spots(ctx.units.filter(u => !u.plane), u => wishes.includes(u.st) ? wishes.indexOf(u.st) : 99) } };
  });
  const { items } = planProgram({ people, kept });
  await savePlans(ctx, items);
  const left = all.map(p => ctx.missing(p, items.get(p.id))), fly = left.filter(x => x.fly).length, prog = left.filter(x => x.prog).length;
  toast(fly || prog ? `Programm erstellt. Kein Platz mehr: ${[fly && `${fly}× Fliegen`, prog && `${prog}× Programm`].filter(Boolean).join(', ')}` : [...items.values()].some(x => x.fly || x.prog) ? 'Programm erstellt: Alle sind eingeplant' : 'Nichts zu tun: Alle sind schon an einem anderen Tag eingeplant');
}

// ---------- Seite: Verteilen ----------
const pgTabs = active => `<nav class="tabs" aria-label="Programm">${[['', 'Verteilen'], ['/personen', 'Wünsche & Pläne'], ['/stationen', 'Programme'], ['/rahmen', 'Rahmenprogramm']]
  .map(([h, n]) => `<a class="${h === active ? 'active' : ''}" href="#/bayairn/programm${h}">${n}</a>`).join('')}</nav>`;
const pgDayInput = () => `<div><label for="pgDay">Tag</label><input id="pgDay" type="date" value="${pg.day}"></div>`;
const bindPgDay = render => document.getElementById('pgDay').addEventListener('change', ev => { if (ev.target.value) { pg.day = ev.target.value; ev.target.blur(); render(); } });
const placeName = st => { const n = fpArea(st.area)?.name || ''; return n === st.name ? '' : n; };

async function renderProgramm() {
  setTitle('Programm', '#/bayairn');
  pg.day ||= await firstDay();
  const ctx = await loadPg(pg.day), people = ctx.people.filter(signsUp);
  if (!people.some(p => p.id === pg.pick)) pg.pick = '';
  const items = new Map(people.map(p => [p.id, ctx.itemsOf(p.id)])), missing = new Map(people.map(p => [p.id, ctx.missing(p)]));
  const dutyText = d => `${dutyTitle(d)}, ${d.from}–${d.to}`, frameText = f => `${f.name}, ${frameTime(f)}`;
  // Was die Person an diesem Tag schon hat
  const dayOf = p => Object.values(items.get(p.id)).sort((a, b) => a.from.localeCompare(b.from)).map(it => `${it.from} ${ctx.itemName(it)}`).join(' · ');
  const otherDays = p => ctx.plans.filter(x => x.person === p.id && x.date !== pg.day && Object.keys(ctx.itemsOf(p.id, x.date)).length).map(x => shortDay(x.date)).join(', ');
  // it = Einteilung, in deren Feld die Person steht; ohne it steht sie oben in einer Liste
  const chip = (p, it) => {
    const duty = it && ctx.busy(p.id, it), frame = it && ctx.frameAt(it), day = [dayOf(p), !it && otherDays(p) && `eingeplant am ${otherDays(p)}`].filter(Boolean).join(' · ');
    const today = it ? [] : ctx.shifts.filter(d => d.date === pg.day && d.people.includes(p.id));
    return `<button class="pg-chip ${pg.pick === p.id ? 'picked' : ''}" data-p="${p.id}" aria-pressed="${pg.pick === p.id}" ${it ? `title="${esc(day)}"` : ''}>
      <i class="band ${bayBand(p.age)?.css || ''}"></i>${esc(p.name)}${it && (it.pl ? it.pl === p.wishPlane : p.wishes?.includes(it.st)) ? '<span title="Wunsch">⭐</span>' : ''}${it?.fix ? '<span title="Von Hand gesetzt">📌</span>' : ''}${duty || frame ? `<span title="${esc(duty ? dutyText(duty) : frameText(frame))}">⚠️ ${duty ? 'Dienst' : esc(frame.name)}</span>` : ''}${today.map(d => `<span title="${esc(dutyText(d))}">🕘 ${d.from}–${d.to}</span>`).join('')}${!it && day ? `<small>${esc(day)}</small>` : ''}</button>`;
  };
  const lacks = k => people.filter(p => missing.get(p.id)[k]), done = people.filter(p => !missing.get(p.id).fly && !missing.get(p.id).prog);
  const pool = (k, title, empty) => `<h3 class="sub-title">${title} (${lacks(k).length})</h3><div class="pg-zone" data-k="${k}">${lacks(k).map(p => chip(p)).join('') || `<span class="muted">${empty}</span>`}</div>`;
  // Alle Zeiten eines Flugzeugs oder Programms; dazu Einteilungen, deren Zeit es nach einer Änderung nicht mehr gibt
  const times = u => {
    const k = u.plane ? 'fly' : 'prog', here = people.filter(p => { const it = items.get(p.id)[k]; return it && it.st === u.st && it.pl === u.pl; });
    const when = s => `${s.from}–${s.to}`, all = new Map([...u.sessions, ...here.map(p => items.get(p.id)[k])].map(s => [when(s), s]));
    return `<div class="pg-times">${[...all].sort(([a], [b]) => a.localeCompare(b)).map(([text, s]) => {
      const list = here.filter(p => when(items.get(p.id)[k]) === text);
      return `<div class="pg-zone pg-time" data-st="${u.st}" data-pl="${u.pl}" data-from="${s.from}" data-to="${s.to}" data-free="${u.cap - list.length}"><span class="num">${text}<span class="${list.length > u.cap ? 'pg-over' : 'muted'}">${list.length} / ${u.cap}</span></span>${list.map(p => chip(p, items.get(p.id)[k])).join('')}</div>`;
    }).join('') || '<p class="muted">Passt an diesem Tag nicht zwischen Programmzeit und Rahmenprogramm.</p>'}</div>`;
  };
  const flown = ctx.starts.filter(f => f.date === pg.day && f.start).length, picked = people.find(p => p.id === pg.pick);

  view.innerHTML = `${pgTabs('')}
    <div class="card">
      <div class="row">${pgDayInput()}
        <div class="shrink"><label for="pgFrom">Programm von</label><input id="pgFrom" type="time" value="${ctx.from}"></div>
        <div class="shrink"><label for="pgTo">bis</label><input id="pgTo" type="time" value="${ctx.to}"></div>
        <button class="btn primary shrink" id="pgAuto">✨ Automatisch planen</button>
        <button class="btn shrink" id="pgPrint">🖨 Pläne drucken</button>
        <button class="btn danger shrink" id="pgClear">Tag leeren</button>
      </div>
      ${dayOver(ctx) ? '<p style="margin:10px 0 0">⚠️ Die Programmzeit an diesem Tag ist vorbei. Wähle oben den Tag, den du planen willst.</p>' : ''}
      ${ctx.stations.length > 1 ? '' : '<p style="margin:10px 0 0">⚠️ Es sind noch keine Programme angelegt. <a href="#/bayairn/programm/stationen">Programme anlegen</a></p>'}
      <p class="muted" style="margin:10px 0 0">Jeder fliegt einmal und macht bei einem Programm mit, über alle Tage gezählt.
        Person auf eine Uhrzeit ziehen (am Handy kurz gedrückt halten) – oder erst die Person, dann die Uhrzeit antippen. Zurück in die Liste oben nimmt Flug oder Programm wieder weg.
        📌 bleibt beim automatischen Planen stehen, ⭐ ist ein Wunsch, 🕘 ein Dienst an diesem Tag.</p>
    </div>
    ${people.length ? `<div id="pgBoard">
      <div class="card">
        ${pool('fly', '🛫 Noch ohne Flug', 'Alle haben ihren Flug.')}
        ${pool('prog', '🎯 Noch ohne Programm', 'Alle haben ein Programm.')}
        ${done.length ? `<details id="pgDone" ${pg.open ? 'open' : ''}><summary>✓ Fertig eingeplant (${done.length})</summary><div class="pg-done">${done.map(p => chip(p)).join('')}</div></details>` : ''}
      </div>
      <div class="card"><div class="card-head"><h2>🛫 ${esc(ctx.stations.find(s => s.id === PG_FLY).name)}</h2><a class="muted" href="#/bayairn/startliste">${flown} ${flown === 1 ? 'Start' : 'Starts'} geflogen</a></div>
        ${ctx.units.filter(u => u.plane).map(u => `<h3 class="sub-title">${esc(planeName(u.plane))}</h3>
          <p class="muted">${planeMinutes(u.plane)} min je Flug · ${u.plane.twoSeat ? 'Doppelsitzer' : 'Einsitzer, nur zugewiesene Piloten'}${u.plane.pilots.length ? ` · ${u.plane.pilots.map(esc).join(', ')}` : ' · kein Pilot zugewiesen'}</p>${times(u)}`).join('')
          || '<p class="muted">Kein Flugzeug fliegt gerade. <a href="#/bayairn/flugzeuge">Flugzeuge anlegen</a></p>'}</div>
      ${ctx.units.filter(u => !u.plane).map(u => { const st = ctx.stations.find(s => s.id === u.st); return `
        <div class="card"><h2>🎯 ${esc(st.name)}</h2><p class="muted">${[`${programMinutes(st)} min`, placeName(st), st.note].filter(Boolean).map(esc).join(' · ')}</p>${times(u)}</div>`; }).join('')}
    </div>` : '<div class="card"><p style="margin:0">Noch keine Teilnehmer. <a href="#/bayairn/anmeldung">Zur Anmeldung</a></p></div>'}
    ${picked ? `<div class="pg-bar"><span class="grow"><strong>${esc(picked.name)}</strong><small>${esc(dayOf(picked) || 'an diesem Tag noch nicht eingeteilt')}</small></span><button class="btn small" id="pgPlan">Plan &amp; Wünsche</button><button class="btn small" id="pgUnpick">Abbrechen</button></div>` : ''}`;

  const $ = id => document.getElementById(id);
  bindPgDay(renderProgramm);
  for (const id of ['pgFrom', 'pgTo']) $(id).addEventListener('change', async ev => {
    const from = $('pgFrom').value, to = $('pgTo').value;
    if (!from || !to) return;
    if (to <= from) return toast('Das Ende muss nach dem Beginn liegen');
    ev.target.blur();
    // slots: [] bleibt für Geräte, die noch die Version mit Runden geladen haben
    await DB.save('bayProgram', { ...(ctx.days.find(d => d.date === pg.day) || {}), id: `tag-${pg.day}`, kind: 'day', date: pg.day, from, to, slots: [] });
    renderProgramm();
  });
  $('pgPrint').addEventListener('click', () => printPlans(ctx, ctx.people, [pg.day]));
  $('pgAuto').addEventListener('click', async ev => { ev.currentTarget.disabled = true; await autoPlan(ctx); renderProgramm(); });
  $('pgClear').addEventListener('click', async () => {
    if (pg.day < dayKey(new Date())) return toast('Dieser Tag ist schon vorbei');
    if (!confirm(`Alle Einteilungen am ${dayLabel(pg.day)} entfernen, auch die von Hand gesetzten?`)) return;
    await savePlans(ctx, people.map(p => [p.id, {}]));
    renderProgramm();
  });
  $('pgPlan')?.addEventListener('click', () => openPersonPlan(picked.id, renderProgramm));
  $('pgUnpick')?.addEventListener('click', () => { pg.pick = ''; renderProgramm(); });
  if (!$('pgBoard')) return;
  $('pgDone')?.addEventListener('toggle', ev => { pg.open = ev.target.open; });
  // Warum die Person zu dieser Zeit nicht kann: Dienst oder ihr anderer Termin (beim Programm der Flug und umgekehrt)
  const conflict = (p, z) => {
    const duty = ctx.busy(p.id, z), other = items.get(p.id)[z.pl ? 'prog' : 'fly'];
    return duty ? `${p.name} hat in dieser Zeit Dienst (${dutyText(duty)})` : other && clashes(other, z) ? `${p.name} ist da schon eingeteilt: ${ctx.itemName(other)}, ${other.from}–${other.to}` : '';
  };
  const move = async (pid, zone) => {
    const p = people.find(x => x.id === pid), { k, st, pl, from, to } = zone.dataset, next = { ...items.get(pid) }, key = pl ? 'fly' : 'prog';
    pg.pick = '';
    if (k) delete next[k];
    else {
      const why = conflict(p, zone.dataset), plane = ctx.planes.find(x => x.id === pl), now = next[key];
      if (why) toast(why);
      if (why || (now && now.st === st && now.pl === pl && now.from === from)) return renderProgramm();
      if (plane && !mayFly(p, plane) && !confirm(`${planeName(plane)} ist ein Einsitzer und ${p.name} ist kein zugewiesener Pilot. Trotzdem einteilen?`)) return renderProgramm();
      next[key] = { st, pl, from, to, fix: true };
    }
    await savePlans(ctx, [[pid, next]]);
    renderProgramm();
  };
  // Grün: geht. Rot: die Person hat da schon etwas. Ohne Farbe: voll oder Einsitzer, für den sie nicht zugewiesen ist
  const mark = pid => {
    const p = people.find(x => x.id === pid);
    view.querySelectorAll('.pg-time').forEach(z => {
      const why = conflict(p, z.dataset), plane = ctx.planes.find(x => x.id === z.dataset.pl);
      if (why) { z.classList.add('drag-no'); z.dataset.why = why; } else if (z.dataset.free > 0 && (!plane || mayFly(p, plane))) z.classList.add('drag-ok');
    });
  };
  bindPgDrag($('pgBoard'), move, mark);
  if (pg.pick) mark(pg.pick);
  $('pgBoard').addEventListener('click', ev => {
    const c = ev.target.closest('.pg-chip'), z = ev.target.closest('.pg-zone');
    if (pg.pick && z && c?.dataset.p !== pg.pick && !(c && z.dataset.k)) return move(pg.pick, z); // in den Listen oben wählt Antippen eine andere Person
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

// ---------- Seite: Wünsche & Pläne ----------
const programWishes = (p, stations) => (p.wishes || []).filter(w => w !== PG_FLY && stations.some(s => s.id === w));
const wishFields = (p, { stations, planes }) => {
  const own = programWishes(p, stations), fly = p.noFly ? 'nein' : planes.some(x => x.id === p.wishPlane) ? p.wishPlane : '';
  const opt = (v, text) => `<option value="${v}" ${v === fly ? 'selected' : ''}>${esc(text)}</option>`;
  return `<div class="pg-wishes" data-id="${p.id}"><span class="muted">Programm</span><div class="chips">${stations.filter(s => s.id !== PG_FLY).map(s => {
    const i = own.indexOf(s.id);
    return `<button type="button" class="chip ${i >= 0 ? 'active' : ''}" data-st="${s.id}" aria-pressed="${i >= 0}">${i >= 0 ? `${i + 1}. ` : ''}${esc(s.name)}</button>`;
  }).join('')}</div><label class="muted">Fliegen<select>${opt('', 'Ja, Flugzeug egal')}${opt('nein', 'Möchte nicht fliegen')}${planes.map(x =>
    opt(x.id, planeName(x) + (x.twoSeat ? '' : ' (Einsitzer, nur zugewiesene Piloten)'))).join('')}</select></label></div>`;
};
// Programm antippen hängt den Wunsch hinten an, nochmal antippen nimmt ihn weg
function bindWishes(root, people, ctx, save = p => DB.save('bayParticipant', p)) {
  const update = async (box, fly, change) => {
    const p = people.find(x => x.id === box.dataset.id), own = change(programWishes(p, ctx.stations));
    p.wishes = own;
    p.noFly = fly === 'nein';
    p.wishPlane = p.noFly ? '' : fly;
    box.outerHTML = wishFields(p, ctx);
    Object.assign(p, await save(p));
  };
  root.addEventListener('click', ev => {
    const c = ev.target.closest('.pg-wishes .chip'), box = c?.closest('.pg-wishes'), st = c?.dataset.st;
    if (c) update(box, box.querySelector('select').value, own => own.includes(st) ? own.filter(w => w !== st) : [...own, st]);
  });
  root.addEventListener('change', ev => {
    const box = ev.target.closest('.pg-wishes');
    if (box) update(box, ev.target.value, own => own);
  });
}

async function renderProgrammPersonen() {
  setTitle('Programm', '#/bayairn');
  pg.day ||= await firstDay();
  const ctx = await loadPg(pg.day), people = ctx.people.filter(signsUp);
  view.innerHTML = `${pgTabs('/personen')}
    <div class="card">
      <div class="action-row"><a class="btn" href="#/bayairn/anmeldung">＋ Teilnehmer anlegen</a><button class="btn" id="pgAll" ${ctx.people.length ? '' : 'disabled'}>🖨 Alle Pläne drucken</button></div>
      <p class="muted" style="margin:10px 0 0">Tippe die Programme in der Reihenfolge an, wie wichtig sie sind. Jeder bekommt eines davon und einen Flug. Danach unter „Verteilen“ auf „✨ Automatisch planen“.</p>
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

const planDays = ctx => [...new Set([...ctx.plans.map(p => p.date), ...ctx.starts.map(f => f.date), ...ctx.shifts.map(d => d.date), ...ctx.frames.map(f => f.date)])].sort();
const frameTime = f => f.to ? `${f.from}–${f.to}` : `ab ${f.from}`;
// Ein Tag einer Person: Flug, Programm, Dienste, wirklich geflogene Starts und Rahmenprogramm nach Uhrzeit
function dayLines(ctx, p, date) {
  const lines = Object.values(ctx.itemsOf(p.id, date)).map(it => {
    const st = ctx.stations.find(x => x.id === it.st);
    return { from: it.from, when: `${it.from}–${it.to}`, what: st.name + (it.pl ? ` mit ${ctx.itemName(it)}` : ''), more: [placeName(st), st.note].filter(Boolean).join(' · ') };
  });
  for (const f of flightsOf(p, ctx.starts)) if (f.date === date && f.start)
    lines.push({ from: f.start, when: f.start + (f.land ? `–${f.land}` : ''), what: `🛫 Start mit ${f.aircraft}`, more: `Richtung ${f.direction} · ${FP_METHODS[f.method]}` });
  for (const d of ctx.shifts) if (d.date === date && d.people.includes(p.id))
    lines.push({ from: d.from, when: `${d.from}–${d.to}`, what: dutyTitle(d), more: [fpArea(d.area)?.name, towDir(d.area) && `Richtung ${towDir(d.area)}`, d.note].filter(Boolean).join(' · ') });
  for (const f of ctx.frames) if (f.date === date) lines.push({ from: f.from, when: frameTime(f), what: f.name, more: [fpArea(f.area)?.name, f.note].filter(Boolean).join(' · '), frame: true });
  return lines.sort((a, b) => a.from.localeCompare(b.from));
}

const personDays = (ctx, p) => planDays(ctx).map(d => [d, dayLines(ctx, p, d)]).filter(([, l]) => l.length);
const daysHtml = days => days.map(([d, l]) => `<h3 class="sub-title">${dayLabel(d)}</h3><ul class="list">${l.map(x => `<li><span class="num">${x.when}</span>
      <span class="grow"><strong>${esc(x.what)}</strong>${x.more ? `<br><span class="muted">${esc(x.more)}</span>` : ''}</span></li>`).join('')}</ul>`).join('');

async function openPersonPlan(id, onClose) {
  const ctx = await loadPg(pg.day), p = ctx.people.find(x => x.id === id);
  if (!p) return;
  const days = personDays(ctx, p);
  const modal = openModal(`
    <div class="modal-head"><div class="grow"><h2>${esc(p.name)}</h2>${p.group ? `<span class="muted">${esc(p.group)}</span>` : ''}</div>
      <button class="icon-btn" data-close aria-label="Schließen">✕</button></div>
    <h3 class="sub-title">Programmwünsche</h3>${wishFields(p, ctx)}
    ${daysHtml(days)
      || '<h3 class="sub-title">Programm</h3><p class="muted">Noch nichts geplant.</p>'}
    <div class="modal-actions"><span class="grow"></span><button class="btn" id="ppPrint" ${days.length ? '' : 'disabled'}>🖨 Drucken / PDF</button><button class="btn primary" data-close>Fertig</button></div>`, { onClose });
  bindWishes(modal, [p], ctx);
  modal.querySelector('#ppPrint').addEventListener('click', () => printPlans(ctx, [p], days.map(([d]) => d)));
}

// Druck: je Person ein Blatt mit ihrem Programm. Funktionäre nur, wenn sie mehr als das Rahmenprogramm haben
function printPlans(ctx, people, days) {
  const blocks = people.map(p => [p, days.map(d => [d, dayLines(ctx, p, d)]).filter(([, l]) => l.length)])
    .filter(([p, list]) => signsUp(p) ? list.length : list.some(([, l]) => l.some(x => !x.frame)));
  if (!blocks.length) return toast('Es ist noch niemand eingeteilt');
  // Der Seitentitel wird beim Speichern als PDF der Dateiname. Zurück erst beim Weiterblättern: iPads melden „afterprint“ zu früh
  document.title = blocks.length === 1 ? `Dienstplan ${blocks[0][0].name}` : 'Dienstpläne BayAirn';
  addEventListener('hashchange', () => { document.title = 'Vereinsorga'; }, { once: true });
  printNow(`<div class="wa-print">${blocks.map(([p, list]) => `<section class="pg-sheet">
    <h1>${esc(p.name)}</h1><p>${[signsUp(p) ? 'Programmübersicht BayAirn' : 'Dienstplan BayAirn', p.group, p.age !== '' && p.age != null ? `Armband ${bayBand(p.age).name}` : ''].filter(Boolean).map(esc).join(' · ')}</p>
    ${list.map(([d, l]) => `<h2>${dayLabel(d)}</h2><table><tbody>${l.map(x => `<tr><td style="width:90px"><b>${x.when}</b></td><td style="width:45%">${esc(x.what)}</td><td>${esc(x.more)}</td></tr>`).join('')}</tbody></table>`).join('')}
  </section>`).join('')}</div>`);
}

// ---------- Seite: Programme ----------
async function renderProgrammStationen() {
  setTitle('Programm', '#/bayairn');
  const { stations, planes } = await loadPg(dayKey(new Date()));
  view.innerHTML = `${pgTabs('/stationen')}
    <div class="card">
      <div class="card-head"><h2>Programme</h2><button class="btn primary" id="stNew">＋ Programm</button></div>
      <ul class="list">${stations.map(s => `<li><button class="fp-row" data-id="${s.id}" style="--c:${fpArea(s.area)?.color || '#8a96a3'}"><i></i><span class="grow"><strong>${esc(s.name)}</strong>
        <span class="muted">${[placeName(s), s.id === PG_FLY ? [...new Map(planes.map(p => [norm(p.name), `${p.name} ${planeMinutes(p)} min`])).values()].join(', ') : `${programMinutes(s)} min · ${s.capacity} Plätze`, s.note].filter(Boolean).map(esc).join(' · ')}</span></span><span class="muted">✎</span></button></li>`).join('')}</ul>
      ${stations.length > 1 ? '' : '<p style="margin:10px 0 0">Noch keine Programme angelegt. Trage hier ein, was angeboten wird, mit Name, Ort und Dauer.</p>'}
      <p class="muted" style="margin:10px 0 0">Dauer und Plätze beim Fliegen stehen bei den <a href="#/bayairn/flugzeuge">Flugzeugen</a>.</p>
    </div>`;
  document.getElementById('stNew').addEventListener('click', () => openStation(null));
  view.querySelectorAll('.fp-row').forEach(b => b.addEventListener('click', () => openStation(stations.find(s => s.id === b.dataset.id))));
}

function openStation(s) {
  const fly = s?.id === PG_FLY;
  const modal = openModal(`
    <div class="modal-head"><div class="grow"><h2>${s ? esc(s.name) : 'Neues Programm'}</h2></div><button class="icon-btn" data-close aria-label="Schließen">✕</button></div>
    <form id="stForm" class="ev-form">
      <label for="stName">Name</label><input id="stName" required maxlength="60" autocomplete="off" value="${esc(s?.name || '')}" placeholder="z. B. Flugsimulator, Fallschirm packen">
      ${fly ? '' : `<div class="row">
        <div><label for="stArea">Ort</label><select id="stArea">${FP_AREAS.filter(a => !a.inside).map(a => `<option value="${a.id}" ${a.id === (s?.area || 'casino') ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div>
        <div class="shrink" style="width:130px"><label for="stDur">Dauer (Minuten)</label><input id="stDur" type="number" min="5" max="600" required inputmode="numeric" value="${programMinutes(s || {})}"></div>
        <div class="shrink" style="width:130px"><label for="stCap">Plätze</label><input id="stCap" type="number" min="1" max="500" required inputmode="numeric" value="${s?.capacity || 8}"></div>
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
    await DB.save('bayProgram', { ...(s || {}), kind: 'station', name, note: $('stNote').value.trim(), ...(fly ? {} : { area: $('stArea').value, duration: Math.max(5, parseInt($('stDur').value, 10) || 60), capacity: Math.max(1, parseInt($('stCap').value, 10) || 1) }) });
    closeModal();
    renderProgrammStationen();
  });
  $('stDelete')?.addEventListener('click', async () => {
    if (!confirm(`Programm „${s.name}“ löschen? Wer dort eingeteilt ist, wird wieder frei.`)) return;
    await DB.remove(await DB.save('bayProgram', { ...s, kind: 'station' })); // Vorgaben haben noch keinen eigenen Eintrag
    closeModal();
    renderProgrammStationen();
  });
}

// ---------- Seite: Rahmenprogramm ----------
async function renderRahmen() {
  setTitle('Programm', '#/bayairn');
  const { frames } = await loadPg(dayKey(new Date()));
  view.innerHTML = `${pgTabs('/rahmen')}
    <div class="card">
      <div class="card-head"><h2>Rahmenprogramm</h2><button class="btn primary" id="frNew">＋ Eintrag</button></div>
      <p class="muted" style="margin:0">Was für alle gilt, z. B. Essen, Begrüßung oder Briefing. Es steht auf jedem Einzelplan. In dieser Zeit gibt es keine Flüge und Programme. Ohne Ende wird keine Zeit freigehalten.</p>
      ${[...new Set(frames.map(f => f.date))].map(d => `<h3 class="sub-title">${dayLabel(d)}</h3><ul class="list">${frames.filter(f => f.date === d).map(f => `<li><button class="fp-row" data-id="${f.id}" style="--c:${fpArea(f.area)?.color || '#8a96a3'}"><i></i>
        <span class="grow"><strong>${esc(f.name)}</strong><span class="muted">${[frameTime(f), fpArea(f.area)?.name, f.note].filter(Boolean).map(esc).join(' · ')}</span></span><span class="muted">✎</span></button></li>`).join('')}</ul>`).join('')
        || '<p style="margin:14px 0 0">Noch nichts eingetragen.</p>'}
    </div>`;
  document.getElementById('frNew').addEventListener('click', () => openFrame(null));
  view.querySelectorAll('.fp-row').forEach(b => b.addEventListener('click', () => openFrame(frames.find(f => f.id === b.dataset.id))));
}

function openFrame(f) {
  const modal = openModal(`
    <div class="modal-head"><div class="grow"><h2>${f ? esc(f.name) : 'Neuer Eintrag im Rahmenprogramm'}</h2></div><button class="icon-btn" data-close aria-label="Schließen">✕</button></div>
    <form id="frForm" class="ev-form">
      <label for="frName">Was?</label><input id="frName" required maxlength="60" autocomplete="off" value="${esc(f?.name || '')}" placeholder="z. B. Mittagessen, Begrüßung">
      <div class="row">
        <div><label for="frDate">Tag</label><input id="frDate" type="date" required value="${f?.date || pg.day || dayKey(new Date())}"></div>
        <div><label for="frFrom">Beginn</label><input id="frFrom" type="time" required value="${f?.from || ''}"></div>
        <div><label for="frTo">Ende (optional)</label><input id="frTo" type="time" value="${f?.to || ''}"></div>
      </div>
      <label for="frArea">Ort (optional)</label><select id="frArea"><option value="">— kein Ort —</option>${FP_AREAS.filter(a => !a.inside).map(a => `<option value="${a.id}" ${a.id === f?.area ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
      <label for="frNote">Hinweis für die Teilnehmer (optional)</label><input id="frNote" maxlength="200" autocomplete="off" value="${esc(f?.note || '')}" placeholder="z. B. Bitte Armband mitbringen">
      <p class="form-error" hidden></p>
      <div class="modal-actions">${f ? '<button class="btn danger" type="button" id="frDelete">Löschen</button>' : ''}<span class="grow"></span>
        <button class="btn" type="button" data-close>Abbrechen</button><button class="btn primary" type="submit">${f ? 'Speichern' : 'Anlegen'}</button></div>
    </form>`);
  const $ = id => modal.querySelector('#' + id);
  if (!f) $('frName').focus();
  $('frForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const name = $('frName').value.trim(), from = $('frFrom').value, to = $('frTo').value, e = modal.querySelector('.form-error');
    e.textContent = !name ? 'Bitte eintragen, was stattfindet.' : to === from ? 'Beginn und Ende sind gleich.' : '';
    e.hidden = !e.textContent;
    if (e.textContent) return;
    pg.day = $('frDate').value;
    await DB.save('bayProgram', { ...(f || {}), kind: 'frame', name, date: pg.day, from, to, area: $('frArea').value, note: $('frNote').value.trim() });
    closeModal();
    renderRahmen();
  });
  $('frDelete')?.addEventListener('click', async () => {
    if (!confirm(`„${f.name}“ aus dem Rahmenprogramm löschen?`)) return;
    await DB.remove(f);
    closeModal();
    renderRahmen();
  });
}

// ---------- Programme im Fenster eines Kartenbereichs ----------
function stationsHtml(ctx, area) {
  return ctx.stations.filter(s => s.area === area).map(s => `<h3 class="sub-title">🎯 ${esc(s.name)} heute</h3>${s.note ? `<p class="muted">${esc(s.note)}</p>` : ''}
    <ul class="list">${ctx.people.flatMap(p => Object.values(ctx.itemsOf(p.id)).filter(it => it.st === s.id).map(it => ({ ...it, who: p.name }))).sort((a, b) => a.from.localeCompare(b.from))
      .map(it => `<li><span class="num">${it.from}–${it.to}</span><span class="grow">${esc(it.who)}${it.pl ? ` <span class="muted">${esc(ctx.itemName(it))}</span>` : ''}</span></li>`).join('') || '<li><span class="muted">Niemand eingeteilt.</span></li>'}</ul>`).join('');
}
