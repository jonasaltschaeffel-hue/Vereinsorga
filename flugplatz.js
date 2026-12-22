// BayAirn-Startseite: 3D-Flugplatz mit anklickbaren Bereichen, Diensten, Stellplätzen und Startliste.
// bayDuty {area, skill, task, note, date, from, to, need, shifts: [{id (Teilnehmer), from, to}]}   Dienst, geplant in dienstplan.js (früher people: [IDs] für die ganze Zeit); liegt „to“ vor „from“, endet er am nächsten Tag
//         {area, task, note, who}   Stellplatz (Listen mit „place“), ohne Zeit
// bayStart {date, direction: '05' | '23', aircraft, pilot, copilot, method: 'winde' | 'fschlepp' | 'eigenstart', start, land, note}   start/land als „HH:MM“
// bayPlane {name, reg, motor, twoSeat, duration (Minuten je Flug, gleich für alle desselben Musters), seats (Teilnehmer je Flug), flies, pilots: [Namen], times: [{name, date, from, to}]}   times = wann ein zugewiesener Pilot fliegt und für alles andere gesperrt ist
// Recht: „bayairn“.

const fpArea = id => FP_AREAS.find(a => a.id === id);
const FP_METHODS = { winde: 'Winde', fschlepp: 'F-Schlepp', eigenstart: 'Eigenstart' };
// Was es an einem Bereich gibt: Überschrift und Beispiel. „place“ = Stellplätze (werden hier eingetragen) statt Dienste
const FP_LISTS = {
  start: { title: 'Startdienst', ex: 'z. B. Starthelfer, Einweiser' },
  winde: { title: 'Windendienst', ex: 'z. B. Windenfahrer' },
  leitung: { title: 'Flugleitung', ex: 'z. B. Flugleiter, Startschreiber' },
  seil: { title: 'Seilrückholer', ex: 'z. B. Fahrer' },
  schlepp: { title: 'Schleppdienst', ex: 'z. B. Schlepppilot, Tanken' },
  anhaenger: { place: true, title: 'Abgestellte Anhänger', what: 'Anhänger', ex: 'z. B. ASK 21, D-1234', who: 'Ansprechpartner', note: 'z. B. Schlüssel im Auto' },
  camping: { place: true, title: 'Stellplätze', what: 'Zelt / Wohnwagen', who: 'Wer?', ex: 'z. B. Wohnwagen, 2 Zelte', note: 'z. B. Donnerstag bis Sonntag' },
  halle: { title: 'Hallendienst', ex: 'z. B. Tische stellen, Aufräumen' },
  kueche: { title: 'Küchendienst', ex: 'z. B. Frühstück, Abspülen' },
  wc: { title: 'Putzdienst', ex: 'z. B. Putzen, Papier auffüllen' },
  bar: { title: 'Bardienst', ex: 'z. B. Ausschank, Kühlschrank auffüllen' },
  leinwand: { title: 'Vorführungen', ex: 'z. B. Briefing, Filmabend' },
};
// Knopf im Fenster eines Bereichs, in dem auch ein Programm läuft
const FP_PAGES = { '#/bayairn/anmeldung': '📝 Anmeldung', '#/bayairn/startliste': '🛫 Startliste', '#/bayairn/flugzeuge': '✈️ Flugzeuge' };
// Geschleppt wird immer nur in eine Richtung: Ost und West haben eine gemeinsame Liste, die Richtung bestimmt den Platz
const FP_TOW = { '05': 'fschlepp-west', '23': 'fschlepp-ost' };
const towDir = id => Object.keys(FP_TOW).find(d => FP_TOW[d] === id);
const dutyAreas = id => towDir(id) ? Object.values(FP_TOW) : [id];
const areaName = id => towDir(id) ? 'F-Schlepp' : fpArea(id)?.name || ''; // eigener Bedarf hat keinen Platz
const FP_PLACES = FP_AREAS.filter(a => FP_LISTS[a.list]?.place);
console.assert(FP_AREAS.every(a => a.link || a.inside || FP_LISTS[a.list]), 'Bereich ohne Aktion');
const FP_DIRECTIONS = ['05', '23'];
const planeName = p => [p.name, p.reg].filter(Boolean).join(' ');
const minutes = t => +t.slice(0, 2) * 60 + +t.slice(3);
const clock = m => new Date(m * 6e4).toISOString().slice(11, 16); // Minuten → „HH:MM“
const nowTime = () => time(new Date().toISOString());
// Zeiten von Diensten und Programm: {date, from, to} → [Beginn, Ende], vergleichbar als Text
const nextDay = key => new Date(Date.parse(key + 'T12:00Z') + 864e5).toISOString().slice(0, 10);
const span = x => [`${x.date}T${x.from}`, `${x.to > x.from ? x.date : nextDay(x.date)}T${x.to}`];
const overlaps = (a, b) => { const [a0, a1] = span(a), [b0, b1] = span(b); return a0 < b1 && b0 < a1; };
console.assert([['10:00', '11:00'], ['12:00', '13:00'], ['23:00', '01:00']].map(([from, to]) => overlaps({ date: '2026-12-31', from: '09:00', to: '12:00' }, { date: '2026-12-31', from, to })).join() === 'true,false,false'
  && overlaps({ date: '2026-12-31', from: '20:00', to: '02:00' }, { date: '2027-01-01', from: '01:00', to: '03:00' }), 'Überschneidung falsch');
const shortDay = key => new Date(key + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
const byDuty = (a, b) => `${a.date || ''}${a.from || ''}`.localeCompare(`${b.date || ''}${b.from || ''}`) || a.createdAt.localeCompare(b.createdAt);
// Einzelne Einsätze eines Dienstes: je Person ein Eintrag {…Dienst, date, from, to, people: [ID], shift}, nach Mitternacht am nächsten Tag
const shiftsOf = d => (d.shifts || (d.people || []).map(id => ({ id, from: d.from, to: d.to }))).map(s =>
  ({ ...d, shift: s, people: [s.id], from: s.from, to: s.to, date: s.from < d.from ? nextDay(d.date) : d.date }));
// „Nicht besetzt“ steht wie eine Person im Dienst: in dieser Zeit wird niemand gebraucht
const NOBODY = { id: 'niemand', name: 'Nicht besetzt' };
const dutyWho = (d, people) => shiftsOf(d).sort(byDuty).map(s => { const p = people.find(x => x.id === s.shift.id); return p && p.name + (s.from === d.from && s.to === d.to ? '' : ` ${s.from}–${s.to}`); }).filter(Boolean).join(', ') || d.who || '';
const dutyTitle = d => d.plane ? `✈️ ${d.task}` : `${FP_LISTS[fpArea(d.area)?.list]?.title || 'Dienst'}: ${d.task}`;
// Der Dienst, der eine Person in dieser Zeit sperrt
const dutyAt = (duties, pid, x) => duties.find(d => d.date && d.people?.includes(pid) && overlaps(d, x));
// Zugewiesene Flugzeiten sehen aus wie Dienste, damit sie überall sperren und in den Plänen stehen; nur solange das Flugzeug fliegt
const planeShifts = (planes, people) => planes.filter(p => p.flies).flatMap(p => (p.times || []).flatMap(({ name, date, from, to }) => {
  const who = p.pilots.some(n => norm(n) === norm(name)) && people.find(x => norm(x.name) === norm(name));
  return who ? [{ id: `flug-${p.id}`, plane: p.id, shift: { id: who.id }, people: [who.id], date, from, to, task: `Pilot auf ${planeName(p)}`, area: '', createdAt: '' }] : [];
}));
const flightTime = t => `${shortDay(t.date)} ${t.from}–${t.to}`;
// Zuweisungen eines Flugzeugs: je Zeit ein Eintrag, Piloten ohne Zeit nur mit Namen
const pilotEntries = (pilots, times) => pilots.flatMap(name => { const own = times.filter(t => norm(t.name) === norm(name)).sort((a, b) => (a.date + a.from).localeCompare(b.date + b.from)); return own.length ? own : [{ name }]; });
const participantOptions = list => `<datalist id="fpPeople">${list.map(p => `<option value="${esc(p.name)}">`).join('')}</datalist>`;

async function renderBayPlatz() {
  setTitle('BayAirn', '#/');
  const { stations, duties, shifts } = await loadPg(dayKey(new Date())), now = `${dayKey(new Date())}T${nowTime()}`;
  const hasStation = a => stations.some(s => s.area === a.id);
  const listOf = id => duties.filter(d => dutyAreas(id).includes(d.area)), count = id => listOf(id).length;
  const missing = duties.filter(d => d.date && span(d)[1] > now).reduce((n, d) => n + gapCount(d, shifts), 0);
  view.innerHTML = `
    <section class="fp-map${localStorage.fpNoLabels ? ' nolabels' : ''}" id="fpMap" aria-label="3D-Karte des Flugplatzes">
      <div class="fp-labels">${FP_AREAS.map(a => `<button class="fp-label" data-area="${a.id}" style="--c:${a.color}" hidden>
        <i></i>${esc(a.name)}${hasStation(a) ? ' <span title="Hier läuft ein Programm">🎯</span>' : ''}${count(a.id) ? `<b title="Einträge">${count(a.id)}</b>` : ''}</button>`).join('')}</div>
      <div class="fp-top">
        <button class="btn small" id="fpBack" hidden>← Ganzer Platz</button>
      </div>
      <div class="fp-zoom">
        <button class="btn" id="fpIn" aria-label="Näher heran">＋</button>
        <button class="btn" id="fpOut" aria-label="Weiter weg">−</button>
        <button class="btn" id="fpHome" aria-label="Ansicht zurücksetzen">⟲</button>
        <button class="btn" id="fpTags" title="Beschriftung ein/aus" aria-label="Beschriftung zeigen" aria-pressed="${!localStorage.fpNoLabels}">🏷</button>
        <button class="btn" id="fpBig" title="Großformat" aria-label="Großformat" aria-pressed="false">⛶</button>
      </div>
      <p class="fp-wait muted" id="fpWait">3D-Modell wird geladen …</p>
    </section>
    <p class="fp-credit muted">Ziehen dreht, Mausrad oder zwei Finger zoomen. Luftbild: Bayerische Vermessungsverwaltung –
      <a href="https://www.geodaten.bayern.de" target="_blank" rel="noopener">www.geodaten.bayern.de</a> (CC BY 4.0), bearbeitet</p>
    <div class="action-row fp-links">
      <a class="btn primary" href="#/bayairn/anmeldung">📝 Anmeldung (Casino)</a>
      <a class="btn primary" href="#/bayairn/anmeldung/funktionaere">👷 Funktionäre</a>
      <a class="btn primary" href="#/bayairn/dienstplan">🗓 Dienstplan${missing ? ` · ${missing} offen` : ''}</a>
      <a class="btn primary" href="#/bayairn/programm">🎯 Programm</a>
      <a class="btn primary" href="#/bayairn/programm/rahmen">🍽 Rahmenprogramm</a>
      <a class="btn primary" href="#/bayairn/startliste">🛫 Startliste (Bahn)</a>
      <a class="btn primary" href="#/bayairn/flugzeuge">✈️ Flugzeuge (Obere Halle)</a>
    </div>
    <div class="card">
      <h2>Stellplätze</h2>
      <ul class="list">${FP_PLACES.map(a => `<li><button class="fp-row" data-area="${a.id}" style="--c:${a.color}"><i></i>
        <span class="grow"><strong>${esc(a.name)}</strong><span class="muted">${listOf(a.id).map(d => esc(d.task + (d.who ? ` (${d.who})` : ''))).join(' · ') || 'noch nichts eingetragen'}</span></span><span class="muted">›</span></button></li>`).join('')}</ul>
    </div>`;

  const $ = id => document.getElementById(id);
  const showInside = () => { $('fpBack').hidden = !Platz3D.isInside(); };
  const enter = v => { Platz3D.setInside(v); showInside(); };
  const open = a => { if (a.inside) enter(true); else if (a.link && !hasStation(a)) location.hash = a.link; else openFpArea(a.id); };
  view.querySelectorAll('.fp-label').forEach(b => b.addEventListener('click', () => open(fpArea(b.dataset.area))));
  view.querySelectorAll('.fp-row').forEach(b => b.addEventListener('click', () => openFpArea(b.dataset.area)));
  $('fpBack').addEventListener('click', () => enter(false));
  $('fpIn').addEventListener('click', () => Platz3D.zoom(.75));
  $('fpOut').addEventListener('click', () => Platz3D.zoom(1.33));
  $('fpHome').addEventListener('click', () => Platz3D.setInside(Platz3D.isInside()));
  const map = $('fpMap'), big = v => { map.classList.toggle('big', v); $('fpBig').setAttribute('aria-pressed', v); };
  $('fpTags').addEventListener('click', () => {
    const off = map.classList.toggle('nolabels');
    if (off) localStorage.fpNoLabels = '1'; else delete localStorage.fpNoLabels;
    $('fpTags').setAttribute('aria-pressed', !off);
  });
  $('fpBig').addEventListener('click', () => big(!map.classList.contains('big')));
  map.addEventListener('keydown', ev => { if (ev.key === 'Escape') big(false); });
  showInside();
  const wait = $('fpWait');
  Platz3D.mount($('fpMap'), open).then(() => wait.remove()).catch(e => {
    console.warn('3D-Modell:', e);
    wait.textContent = 'Das 3D-Modell läuft auf diesem Gerät nicht. Alles Wichtige findest du darunter.';
  });
}

// ---------- Fenster eines Bereichs (Dienste, Stellplätze, Programm) ----------
async function openFpArea(id, edit) {
  const a = fpArea(id), l = FP_LISTS[a.list], place = l?.place;
  const ctx = await loadPg(dayKey(new Date())), { people } = ctx, stations = stationsHtml(ctx, id);
  const duties = ctx.duties.filter(d => dutyAreas(id).includes(d.area));
  const modal = openModal(`
    <div class="modal-head">
      <div class="grow"><h2>${esc(areaName(id))}</h2>${a.desc && !towDir(id) ? `<span class="muted">${esc(a.desc)}</span>` : ''}</div>
      <button class="icon-btn" data-close aria-label="Schließen">✕</button>
    </div>
    ${a.link || stations ? `<div class="action-row">${FP_PAGES[a.link] ? `<a class="btn primary" href="${a.link}">${FP_PAGES[a.link]}</a>` : ''}<a class="btn" href="#/bayairn/programm">🎯 Programm</a></div>` : ''}
    ${stations}
    ${l ? `<h3 class="sub-title">${l.title}</h3>
    <ul class="list">${duties.map(d => `<li><button class="fp-row" data-id="${d.id}">
      <span class="grow"><strong>${esc(d.task)}</strong><span class="muted">${d.date ? `${shortDay(d.date)} · ${d.from}–${d.to} · ` : ''}${towDir(d.area) ? `Richtung ${towDir(d.area)} · ` : ''}${esc(dutyWho(d, people) || 'noch offen')}${d.note ? ` · ${esc(d.note)}` : ''}</span></span><span class="muted">✎</span></button></li>`).join('')
      || '<li><span class="muted">Noch nichts eingetragen.</span></li>'}</ul>` : ''}
    ${l && !place ? '<div class="action-row" style="margin-top:14px"><a class="btn primary" href="#/bayairn/dienstplan">🗓 Dienstplan</a><button class="btn" id="fpNeed">＋ Bedarf</button></div>' : ''}
    ${place ? `<h3 class="sub-title">${edit ? 'Eintrag bearbeiten' : 'Neuer Eintrag'}</h3>
    <form id="fpForm" class="ev-form">
      <div class="row">
        <div><label for="fpTask">${l.what}</label><input id="fpTask" required maxlength="80" autocomplete="off" value="${esc(edit?.task || '')}" placeholder="${l.ex}"></div>
        <div><label for="fpWho">${l.who}</label><input id="fpWho" list="fpPeople" maxlength="120" autocomplete="off" value="${esc(edit?.who || '')}" placeholder="Name(n)">${participantOptions(people)}</div>
      </div>
      <label for="fpNote">Notiz (optional)</label>
      <input id="fpNote" maxlength="200" autocomplete="off" value="${esc(edit?.note || '')}" placeholder="${l.note}">
      <div class="modal-actions">
        ${edit ? '<button class="btn danger" type="button" id="fpDelete">Löschen</button>' : ''}
        <span class="grow"></span>
        ${edit ? '<button class="btn" type="button" id="fpCancel">Abbrechen</button>' : ''}
        <button class="btn primary" type="submit">${edit ? 'Speichern' : 'Eintragen'}</button>
      </div>
    </form>` : ''}`, { onClose: renderBayPlatz });
  const $ = x => modal.querySelector('#' + x), again = () => openFpArea(id);
  modal.querySelectorAll('.fp-row').forEach(b => b.addEventListener('click', () => {
    const d = duties.find(x => x.id === b.dataset.id);
    if (place) openFpArea(id, d); else openNeed(d, {}, again);
  }));
  $('fpNeed')?.addEventListener('click', () => openNeed(null, { area: id }, again));
  $('fpForm')?.addEventListener('submit', async ev => {
    ev.preventDefault();
    const task = $('fpTask').value.trim();
    if (!task) return $('fpTask').focus();
    await DB.save('bayDuty', { ...(edit || {}), area: id, task, who: $('fpWho').value.trim(), note: $('fpNote').value.trim() });
    toast('Gespeichert');
    again();
  });
  $('fpCancel')?.addEventListener('click', again);
  $('fpDelete')?.addEventListener('click', async () => {
    if (!confirm(`„${edit.task}“ löschen?`)) return;
    await DB.remove(edit);
    again();
  });
}

// ---------- Flugzeuge in der Oberen Halle ----------
const byPlane = (a, b) => (b.flies ? 1 : 0) - (a.flies ? 1 : 0) || planeName(a).localeCompare(planeName(b), 'de');

async function renderFlugzeuge() {
  setTitle('Flugzeuge', '#/bayairn');
  const planes = (await DB.all('bayPlane')).sort(byPlane);
  view.innerHTML = `
    <div class="card">
      <div class="card-head"><h2>${planes.filter(p => p.flies).length} von ${planes.length} Flugzeugen fliegen</h2>
        <button class="btn primary" id="plNew">＋ Flugzeug</button></div>
      <ul class="list">${planes.map(p => `<li>
        <button class="fp-row grow" data-id="${p.id}"><span class="grow"><strong>${esc(planeName(p))}</strong>
          <span class="muted">${planeMinutes(p)} min je Flug · ${p.twoSeat ? 'Doppelsitzer' : 'Einsitzer'} · ${p.motor ? 'Motormaschine · ' : ''}${p.pilots.length ? `Piloten: ${pilotEntries(p.pilots, p.times || []).map(t => esc(t.name + (t.date ? ` (${flightTime(t)})` : ''))).join(', ')}` : 'noch keine Piloten zugewiesen'}</span></span></button>
        <button class="btn small ${p.flies ? 'primary' : ''}" data-flies="${p.id}" aria-pressed="${!!p.flies}">${p.flies ? '✓ Fliegt' : 'Fliegt nicht'}</button>
      </li>`).join('') || '<li><span class="muted">Noch keine Flugzeuge. Leg das erste mit „＋ Flugzeug“ an.</span></li>'}</ul>
    </div>`;
  const find = id => planes.find(p => p.id === id);
  document.getElementById('plNew').addEventListener('click', () => openPlane(null));
  view.querySelectorAll('.fp-row').forEach(b => b.addEventListener('click', () => openPlane(find(b.dataset.id))));
  view.querySelectorAll('[data-flies]').forEach(b => b.addEventListener('click', async () => {
    const p = find(b.dataset.flies);
    b.disabled = true;
    await DB.save('bayPlane', { ...p, flies: !p.flies });
    renderFlugzeuge();
  }));
}

async function openPlane(p) {
  const [ctx, planes] = await Promise.all([loadPg(dayKey(new Date())), DB.all('bayPlane')]), { people } = ctx;
  const pilots = [...(p?.pilots || [])];
  let times = [...(p?.times || [])];
  const modal = openModal(`
    <div class="modal-head"><div class="grow"><h2>${p ? esc(planeName(p)) : 'Neues Flugzeug'}</h2></div>
      <button class="icon-btn" data-close aria-label="Schließen">✕</button></div>
    <form id="plForm" class="ev-form">
      <div class="row">
        <div><label for="plName">Muster</label><input id="plName" required maxlength="40" autocomplete="off" value="${esc(p?.name || '')}" placeholder="z. B. ASK 21"></div>
        <div><label for="plReg">Kennzeichen (optional)</label><input id="plReg" maxlength="20" autocomplete="off" value="${esc(p?.reg || '')}" placeholder="z. B. D-1234"></div>
      </div>
      <label class="check"><input type="checkbox" id="plFlies" ${!p || p.flies ? 'checked' : ''}> Fliegt mit</label>
      <label class="check"><input type="checkbox" id="plMotor" ${p?.motor ? 'checked' : ''}> Motormaschine (Eigenstart)</label>
      <label class="check"><input type="checkbox" id="plTwo" ${!p || p.twoSeat ? 'checked' : ''}> Doppelsitzer (jeder kann mitfliegen)</label>
      <div class="row">
        <div><label for="plDur">Dauer je Flug (Minuten)</label><input id="plDur" type="number" min="5" max="600" required inputmode="numeric" value="${planeMinutes(p || {})}"></div>
        <div><label for="plSeats">Teilnehmer je Flug</label><input id="plSeats" type="number" min="1" max="50" required inputmode="numeric" value="${planeSeats(p || {})}"></div>
      </div>
      <p class="muted" style="margin:8px 0">Die Dauer gilt für alle Flugzeuge dieses Musters.</p>
      <label for="plPilot">Zugewiesene Piloten</label>
      <input id="plPilot" list="fpPeople" maxlength="80" autocomplete="off" placeholder="Name eingeben oder auswählen">${participantOptions(people)}
      <div class="row">
        <div><label for="plDay">Tag (optional)</label><input id="plDay" type="date"></div>
        <div><label for="plFrom">Von</label><input id="plFrom" type="time"></div>
        <div><label for="plTo">Bis</label><input id="plTo" type="time"></div>
        <button class="btn shrink" type="button" id="plAdd">Hinzufügen</button></div>
      <p class="muted" style="margin:8px 0">Mit Tag und Uhrzeit ist die Person in dieser Zeit für alles andere gesperrt. Mehrere Zeiten einzeln hinzufügen.</p>
      <div class="chips" id="plPilots"></div>
      <p class="form-error" hidden></p>
      <div class="modal-actions">
        ${p ? '<button class="btn danger" type="button" id="plDelete">Löschen</button>' : ''}<span class="grow"></span>
        <button class="btn" type="button" data-close>Abbrechen</button>
        <button class="btn primary" type="submit">${p ? 'Speichern' : 'Anlegen'}</button>
      </div>
    </form>`);
  const $ = id => modal.querySelector('#' + id);
  const draw = () => { $('plPilots').innerHTML = pilotEntries(pilots, times).map((t, i) => { const text = esc(t.name + (t.date ? ` · ${flightTime(t)}` : '')); return `<button type="button" class="chip" data-i="${i}" aria-label="${text} entfernen">${text} ✕</button>`; }).join('') || '<span class="muted">Noch niemand zugewiesen.</span>'; };
  const err = msg => { const e = modal.querySelector('.form-error'); e.textContent = msg; e.hidden = !msg; return !msg; };
  // Was die Person in dieser Zeit schon hat; dieses Flugzeug selbst zählt nicht
  const clash = t => { const who = people.find(x => norm(x.name) === norm(t.name)); return who && dutyClash(ctx, who, t, s => s.id === `flug-${p?.id}`); };
  // true, wenn nichts Falsches in den Feldern steht
  const add = () => {
    const name = $('plPilot').value.trim(), t = { name, date: $('plDay').value, from: $('plFrom').value, to: $('plTo').value }, timed = t.date || t.from || t.to;
    if (!name) return err(timed ? 'Bitte den Piloten zu dieser Zeit eintragen.' : '');
    if (timed && !(t.date && t.from && t.to)) return err('Bitte Tag, Von und Bis eintragen oder alles leer lassen.');
    if (timed && t.to <= t.from) return err('Das Ende muss nach dem Beginn liegen.');
    const other = timed && (clash(t) || times.filter(x => norm(x.name) === norm(name)).filter(x => overlaps(x, t)).map(x => `dieses Flugzeug, ${x.from}–${x.to}`)[0]);
    if (other) return err(`${name} ist am ${shortDay(t.date)} da schon eingeteilt: ${other}.`);
    if (!pilots.some(x => norm(x) === norm(name))) pilots.push(name);
    if (timed) times.push(t);
    for (const id of ['plPilot', 'plDay', 'plFrom', 'plTo']) $(id).value = '';
    draw();
    return err('');
  };
  draw();
  if (!p) $('plName').focus();
  const sameType = name => planes.filter(x => x.id !== p?.id && norm(x.name) === norm(name));
  $('plName').addEventListener('change', ev => { const [x] = sameType(ev.target.value); if (x) $('plDur').value = planeMinutes(x); });
  $('plAdd').addEventListener('click', () => { if (add()) $('plPilot').focus(); });
  $('plPilot').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); add(); } });
  $('plPilots').addEventListener('click', ev => { const c = ev.target.closest('.chip'); if (!c) return;
    const t = pilotEntries(pilots, times)[c.dataset.i];
    times = times.filter(x => x !== t);
    if (!times.some(x => norm(x.name) === norm(t.name))) pilots.splice(pilots.findIndex(n => norm(n) === norm(t.name)), 1);
    draw();
  });
  $('plForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    if (!add()) return; // noch nicht hinzugefügten Piloten mitnehmen
    const rec = { ...(p || {}), name: $('plName').value.trim(), reg: $('plReg').value.trim(), motor: $('plMotor').checked, twoSeat: $('plTwo').checked, duration: Math.max(5, parseInt($('plDur').value, 10) || 30), seats: Math.max(1, parseInt($('plSeats').value, 10) || 1), flies: $('plFlies').checked, pilots, times };
    if (!rec.name) return err('Bitte das Muster eintragen.');
    // Startliste und Zuweisung finden das Flugzeug über den Namen
    if (planes.some(x => x.id !== p?.id && norm(planeName(x)) === norm(planeName(rec)))) return err('Dieses Flugzeug gibt es schon. Bitte mit dem Kennzeichen unterscheiden.');
    // Flog das Flugzeug zwischendurch nicht, kann die Person inzwischen etwas anderes haben
    const taken = rec.flies && times.find(clash);
    if (taken) return err(`${taken.name} ist am ${shortDay(taken.date)} da schon eingeteilt: ${clash(taken)}.`);
    await DB.save('bayPlane', rec);
    for (const x of sameType(rec.name)) if (x.duration !== rec.duration) await DB.save('bayPlane', { ...x, duration: rec.duration });
    closeModal();
    toast('Gespeichert');
    renderFlugzeuge();
  });
  $('plDelete')?.addEventListener('click', async () => {
    if (!confirm(`„${planeName(p)}“ löschen? Flüge in der Startliste bleiben erhalten.`)) return;
    await DB.remove(p);
    closeModal();
    renderFlugzeuge();
  });
}

// ---------- Startliste: #/bayairn/startliste (alle), …/05 und …/23 ----------
let fpDay = '';
const fpDirection = () => location.hash.split('/')[3] || '';
const flightMinutes = f => f.start && f.land ? minutes(f.land) - minutes(f.start) : 0;
const hhmm = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
console.assert(hhmm(flightMinutes({ start: '09:50', land: '11:05' })) === '1:15', 'Flugzeit falsch berechnet');

async function renderStartliste() {
  const dir = fpDirection();
  setTitle(dir ? `Startliste Richtung ${dir}` : 'Startliste', '#/bayairn');
  fpDay ||= dayKey(new Date());
  // gestartete Flüge nach Startzeit, danach die noch wartenden in der Reihenfolge der Eintragung
  const flights = (await DB.all('bayStart')).filter(f => f.date === fpDay && (!dir || f.direction === dir))
    .sort((a, b) => (a.start || '99').localeCompare(b.start || '99') || a.createdAt.localeCompare(b.createdAt));
  const flying = flights.filter(f => f.start && !f.land).length;
  view.innerHTML = `
    <nav class="tabs" aria-label="Startrichtung">${['', ...FP_DIRECTIONS].map(d =>
      `<a class="${d === dir ? 'active' : ''}" href="#/bayairn/startliste${d && '/' + d}">${d ? `Richtung ${d}` : 'Beide Richtungen'}</a>`).join('')}</nav>
    <div class="kpis">
      <div class="kpi"><span>Starts</span><strong>${flights.filter(f => f.start).length}</strong></div>
      <div class="kpi"><span>In der Luft</span><strong>${flying}</strong></div>
      <div class="kpi"><span>Flugzeit gesamt</span><strong>${hhmm(flights.reduce((s, f) => s + flightMinutes(f), 0))}</strong></div>
    </div>
    <div class="card">
      <div class="row">
        <div><label for="slDay">Flugtag</label><input id="slDay" type="date" value="${fpDay}"></div>
        <button class="btn primary shrink" id="slNew">＋ Flug eintragen</button>
        <button class="btn shrink" id="slExport" ${flights.length ? '' : 'disabled'}>⬇ Excel-Export</button>
      </div>
    </div>
    <div class="card">
      <h2>${dayLabel(fpDay)}</h2>
      <ol class="list">${flights.map((f, i) => `<li>
        <span class="num muted">${i + 1}</span>
        <button class="fp-row grow" data-id="${f.id}"><span class="grow"><strong>${esc(f.aircraft)} · ${esc(f.pilot)}${f.copilot ? ` / ${esc(f.copilot)}` : ''}</strong>
          <span class="muted">${dir ? '' : `${f.direction} · `}${FP_METHODS[f.method]}${f.start ? ` · ${f.start}${f.land ? `–${f.land} (${hhmm(flightMinutes(f))} h)` : ' · in der Luft'}` : ' · wartet'}${f.note ? ` · ${esc(f.note)}` : ''}</span></span></button>
        ${f.land ? '' : `<button class="btn small ${f.start ? 'primary' : ''}" data-now="${f.id}">${f.start ? '🛬 Gelandet' : '🛫 Gestartet'}</button>`}
      </li>`).join('') || '<li><span class="muted">Noch keine Flüge an diesem Tag.</span></li>'}</ol>
    </div>`;
  const $ = id => document.getElementById(id), find = id => flights.find(f => f.id === id);
  $('slDay').addEventListener('change', ev => { if (ev.target.value) { fpDay = ev.target.value; ev.target.blur(); renderStartliste(); } });
  $('slNew').addEventListener('click', () => openFlight(null));
  $('slExport').addEventListener('click', () => downloadCsv(`startliste_${fpDay}${dir && '_' + dir}.csv`,
    ['Nr.', 'Datum', 'Richtung', 'Flugzeug', 'Pilot', 'Begleiter', 'Startart', 'Start', 'Landung', 'Flugzeit', 'Notiz'],
    flights.map((f, i) => [i + 1, f.date, f.direction, f.aircraft, f.pilot, f.copilot, FP_METHODS[f.method], f.start, f.land, f.land ? hhmm(flightMinutes(f)) : '', f.note])));
  view.querySelectorAll('.fp-row').forEach(b => b.addEventListener('click', () => openFlight(find(b.dataset.id))));
  view.querySelectorAll('[data-now]').forEach(b => b.addEventListener('click', async () => {
    const f = find(b.dataset.now);
    b.disabled = true;
    await DB.save('bayStart', { ...f, [f.start ? 'land' : 'start']: nowTime() });
    renderStartliste();
  }));
}

async function openFlight(f) {
  const [people, planes] = await Promise.all([DB.all('bayParticipant'), DB.all('bayPlane')]);
  people.sort(byName);
  const dir = f?.direction || fpDirection();
  const planeOf = name => planes.find(p => norm(planeName(p)) === norm(name));
  const modal = openModal(`
    <div class="modal-head"><div class="grow"><h2>${f ? 'Flug bearbeiten' : 'Flug eintragen'}</h2><span class="muted">${dayLabel(f?.date || fpDay)}</span></div>
      <button class="icon-btn" data-close aria-label="Schließen">✕</button></div>
    <form id="slForm" class="ev-form">
      <div class="seg" role="radiogroup" aria-label="Startrichtung">${FP_DIRECTIONS.map(d =>
        `<label><input type="radio" name="direction" value="${d}" required ${d === dir ? 'checked' : ''}><span>Richtung ${d}</span></label>`).join('')}</div>
      <label for="slPlane">Flugzeug</label>
      <input id="slPlane" required list="slPlanes" maxlength="40" autocomplete="off" value="${esc(f?.aircraft || '')}" placeholder="z. B. ASK 21">
      <datalist id="slPlanes">${planes.filter(p => p.flies).sort(byPlane).map(p => `<option value="${esc(planeName(p))}">`).join('')}</datalist>
      <div class="row">
        <div><label for="slPilot">Pilot</label><input id="slPilot" required list="slPilots" maxlength="80" autocomplete="off" value="${esc(f?.pilot || '')}"><datalist id="slPilots"></datalist></div>
        <div><label for="slCo">Begleiter (optional)</label><input id="slCo" list="fpPeople" maxlength="80" autocomplete="off" value="${esc(f?.copilot || '')}"></div>
      </div>${participantOptions(people)}
      <div class="seg" role="radiogroup" aria-label="Startart" style="margin-top:12px">${Object.entries(FP_METHODS).map(([k, n]) =>
        `<label><input type="radio" name="method" value="${k}" ${(f?.method || 'winde') === k ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>
      <div class="row">
        <div><label for="slStart">Start</label><input id="slStart" type="time" value="${f?.start || ''}"></div>
        <div><label for="slLand">Landung</label><input id="slLand" type="time" value="${f?.land || ''}"></div>
      </div>
      <label for="slNote">Notiz (optional)</label><input id="slNote" maxlength="200" autocomplete="off" value="${esc(f?.note || '')}">
      <p class="form-error" hidden></p>
      <div class="modal-actions">
        ${f ? '<button class="btn danger" type="button" id="slDelete">Löschen</button>' : ''}<span class="grow"></span>
        <button class="btn" type="button" data-close>Abbrechen</button>
        <button class="btn primary" type="submit">${f ? 'Speichern' : 'Eintragen'}</button>
      </div>
    </form>`);
  const $ = id => modal.querySelector('#' + id), val = id => $(id).value.trim();
  // Vorschläge für den Piloten: die dem Flugzeug zugewiesenen, sonst alle Teilnehmer
  const suggest = () => {
    const own = planeOf(val('slPlane'))?.pilots || [];
    $('slPilots').innerHTML = (own.length ? own : people.map(p => p.name)).map(n => `<option value="${esc(n)}">`).join('');
  };
  // Eigenstart gibt es nur für Motormaschinen; frei eingetippte Flugzeuge kennt die App nicht, dort bleibt alles wählbar
  const radio = m => modal.querySelector(`[name=method][value=${m}]`);
  const allowMethods = () => { const p = planeOf(val('slPlane')); radio('eigenstart').disabled = !!p && !p.motor; return p; };
  $('slPlane').addEventListener('input', () => {
    suggest();
    const p = allowMethods();
    if (p?.motor) radio('eigenstart').checked = true;
    else if (p && radio('eigenstart').checked) radio('winde').checked = true;
  });
  suggest();
  allowMethods();
  if (!f) $('slPlane').focus();
  $('slForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const err = msg => { const e = modal.querySelector('.form-error'); e.textContent = msg; e.hidden = false; };
    const start = val('slStart'), land = val('slLand'), direction = modal.querySelector('[name=direction]:checked')?.value;
    if (!direction) return err('Bitte die Startrichtung wählen.');
    if (!val('slPlane') || !val('slPilot')) return err('Bitte Flugzeug und Pilot eintragen.');
    if (land && !start) return err('Bitte auch die Startzeit eintragen.');
    if (land && land < start) return err('Die Landung liegt vor dem Start.');
    const plane = planeOf(val('slPlane'));
    if (plane && !plane.flies && !confirm(`${planeName(plane)} ist in der Oberen Halle als „Fliegt nicht“ markiert. Trotzdem eintragen?`)) return;
    if (plane?.pilots.length && !plane.pilots.some(n => norm(n) === norm(val('slPilot'))) && !confirm(`${val('slPilot')} ist ${planeName(plane)} nicht zugewiesen. Trotzdem eintragen?`)) return;
    await DB.save('bayStart', { ...(f || {}), date: f?.date || fpDay, direction, aircraft: val('slPlane'), pilot: val('slPilot'), copilot: val('slCo'),
      method: modal.querySelector('[name=method]:checked').value, start, land, note: val('slNote') });
    closeModal();
    renderStartliste();
  });
  $('slDelete')?.addEventListener('click', async () => {
    if (!confirm('Diesen Flug löschen?')) return;
    await DB.remove(f);
    closeModal();
    renderStartliste();
  });
}
