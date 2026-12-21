// BayAirn-Startseite: 3D-Flugplatz mit anklickbaren Bereichen, Diensten, Stellplätzen und Startliste.
// bayDuty {area, task, note, date, from, to, people: [Teilnehmer-IDs]}   Dienst; liegt „to“ vor „from“, endet er am nächsten Tag
//         {area, task, note, who}   Stellplatz (Listen mit „place“), ohne Zeit
// bayStart {date, direction: '05' | '23', aircraft, pilot, copilot, method: 'winde' | 'fschlepp' | 'eigenstart', start, land, note}   start/land als „HH:MM“
// bayPlane {name, reg, motor, twoSeat, perRound (Personen je Programmrunde), flies, pilots: [Namen]}
// Recht: „bayairn“.

const fpArea = id => FP_AREAS.find(a => a.id === id);
const FP_METHODS = { winde: 'Winde', fschlepp: 'F-Schlepp', eigenstart: 'Eigenstart' };
// Was es an einem Bereich einzutragen gibt: Überschrift, erstes Feld, Beispiele. „place“ = Stellplätze statt Dienste
const FP_LISTS = {
  start: { title: 'Startdienst', ex: 'z. B. Starthelfer, Einweiser' },
  winde: { title: 'Windendienst', ex: 'z. B. Windenfahrer' },
  leitung: { title: 'Flugleitung', ex: 'z. B. Flugleiter, Startschreiber' },
  seil: { title: 'Seilrückholer', ex: 'z. B. Fahrer' },
  schlepp: { title: 'Schleppdienst', ex: 'z. B. Schlepppilot, Tanken' },
  anhaenger: { place: true, title: 'Abgestellte Anhänger', what: 'Anhänger', ex: 'z. B. ASK 21, D-1234', who: 'Ansprechpartner', note: 'z. B. Schlüssel im Auto' },
  camping: { place: true, title: 'Stellplätze', what: 'Zelt / Wohnwagen', ex: 'z. B. Wohnwagen, 2 Zelte', note: 'z. B. Donnerstag bis Sonntag' },
  halle: { title: 'Hallendienst', ex: 'z. B. Tische stellen, Aufräumen' },
  kueche: { title: 'Küchendienst', ex: 'z. B. Frühstück, Abspülen' },
  wc: { title: 'Putzdienst', ex: 'z. B. Putzen, Papier auffüllen' },
  bar: { title: 'Bardienst', ex: 'z. B. Ausschank, Kühlschrank auffüllen' },
  leinwand: { title: 'Vorführungen', what: 'Was?', ex: 'z. B. Briefing, Filmabend', who: 'Wer kümmert sich?' },
};
// Knopf im Fenster eines Bereichs, der auch eine Station hat
const FP_PAGES = { '#/bayairn/anmeldung': '📝 Anmeldung', '#/bayairn/startliste': '🛫 Startliste', '#/bayairn/flugzeuge': '✈️ Flugzeuge' };
// Geschleppt wird immer nur in eine Richtung: Ost und West haben eine gemeinsame Liste, die Richtung bestimmt den Platz
const FP_TOW = { '05': 'fschlepp-west', '23': 'fschlepp-ost' };
const towDir = id => Object.keys(FP_TOW).find(d => FP_TOW[d] === id);
const dutyAreas = id => towDir(id) ? Object.values(FP_TOW) : [id];
const areaName = id => towDir(id) ? 'F-Schlepp' : fpArea(id).name;
const FP_LIST_AREAS = FP_AREAS.filter(a => a.list && a.id !== FP_TOW['05']);
console.assert(FP_AREAS.every(a => a.link || a.inside || FP_LISTS[a.list]), 'Bereich ohne Aktion');
const FP_DIRECTIONS = ['05', '23'];
const planeName = p => [p.name, p.reg].filter(Boolean).join(' ');
const nowTime = () => time(new Date().toISOString());
// Zeiten von Diensten und Programmrunden: {date, from, to} → [Beginn, Ende], vergleichbar als Text
const nextDay = key => new Date(Date.parse(key + 'T12:00Z') + 864e5).toISOString().slice(0, 10);
const span = x => [`${x.date}T${x.from}`, `${x.to > x.from ? x.date : nextDay(x.date)}T${x.to}`];
const overlaps = (a, b) => { const [a0, a1] = span(a), [b0, b1] = span(b); return a0 < b1 && b0 < a1; };
console.assert([['10:00', '11:00'], ['12:00', '13:00'], ['23:00', '01:00']].map(([from, to]) => overlaps({ date: '2026-12-31', from: '09:00', to: '12:00' }, { date: '2026-12-31', from, to })).join() === 'true,false,false'
  && overlaps({ date: '2026-12-31', from: '20:00', to: '02:00' }, { date: '2027-01-01', from: '01:00', to: '03:00' }), 'Überschneidung falsch');
const shortDay = key => new Date(key + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
const byDuty = (a, b) => `${a.date || ''}${a.from || ''}`.localeCompare(`${b.date || ''}${b.from || ''}`) || a.createdAt.localeCompare(b.createdAt);
const dutyWho = (d, people) => (d.people || []).map(id => people.find(p => p.id === id)?.name).filter(Boolean).join(', ') || d.who || '';
const dutyTitle = d => `${FP_LISTS[fpArea(d.area)?.list]?.title || 'Dienst'}: ${d.task}`;
// Der Dienst, der eine Person in dieser Zeit sperrt
const dutyAt = (duties, pid, x) => duties.find(d => d.date && d.people?.includes(pid) && overlaps(d, x));
const participantOptions = list => `<datalist id="fpPeople">${list.map(p => `<option value="${esc(p.name)}">`).join('')}</datalist>`;

async function renderBayPlatz() {
  setTitle('BayAirn', '#/');
  const { stations, duties, people } = await loadPg(dayKey(new Date())), now = `${dayKey(new Date())}T${nowTime()}`;
  const hasStation = a => stations.some(s => s.area === a.id);
  const listOf = id => duties.filter(d => dutyAreas(id).includes(d.area)), count = id => listOf(id).length;
  // Kurzfassung für die Liste: was gerade läuft oder als Nächstes kommt
  const summary = id => {
    const next = listOf(id).filter(d => !d.date || span(d)[1] > now);
    return next.slice(0, 3).map(d => `${d.date ? `${shortDay(d.date)} ${d.from}–${d.to} ` : ''}${towDir(d.area) ? `Richtung ${towDir(d.area)} ` : ''}${esc(d.task)}: ${esc(dutyWho(d, people) || 'offen')}`).join(' · ')
      + (next.length > 3 ? ` · +${next.length - 3} weitere` : '') || (count(id) ? 'alles vorbei' : 'noch nichts eingetragen');
  };
  view.innerHTML = `
    <section class="fp-map" id="fpMap" aria-label="3D-Karte des Flugplatzes">
      <div class="fp-labels">${FP_AREAS.map(a => `<button class="fp-label" data-area="${a.id}" style="--c:${a.color}" hidden>
        <i></i>${esc(a.name)}${hasStation(a) ? ' <span title="Programm-Station">🎯</span>' : ''}${count(a.id) ? `<b title="Einträge">${count(a.id)}</b>` : ''}</button>`).join('')}</div>
      <div class="fp-top">
        <button class="btn small" id="fpBack" hidden>← Ganzer Platz</button>
      </div>
      <div class="fp-zoom">
        <button class="btn" id="fpIn" aria-label="Näher heran">＋</button>
        <button class="btn" id="fpOut" aria-label="Weiter weg">−</button>
        <button class="btn" id="fpHome" aria-label="Ansicht zurücksetzen">⟲</button>
      </div>
      <p class="fp-wait muted" id="fpWait">3D-Modell wird geladen …</p>
    </section>
    <p class="fp-credit muted">Ziehen dreht, Mausrad oder zwei Finger zoomen. Luftbild: Bayerische Vermessungsverwaltung –
      <a href="https://www.geodaten.bayern.de" target="_blank" rel="noopener">www.geodaten.bayern.de</a> (CC BY 4.0), bearbeitet</p>
    <div class="action-row fp-links">
      <a class="btn primary" href="#/bayairn/anmeldung">📝 Anmeldung (Casino)</a>
      <a class="btn primary" href="#/bayairn/anmeldung/funktionaere">👷 Funktionäre</a>
      <a class="btn primary" href="#/bayairn/programm">🎯 Programm</a>
      <a class="btn primary" href="#/bayairn/startliste">🛫 Startliste (Bahn)</a>
      <a class="btn primary" href="#/bayairn/flugzeuge">✈️ Flugzeuge (Obere Halle)</a>
    </div>
    <div class="card">
      <h2>Dienste &amp; Plätze</h2>
      <ul class="list">${FP_LIST_AREAS.map(a => `<li><button class="fp-row" data-area="${a.id}" style="--c:${a.color}"><i></i>
        <span class="grow"><strong>${esc(areaName(a.id))} · ${FP_LISTS[a.list].title}</strong><span class="muted">${summary(a.id)}</span></span><span class="muted">›</span></button></li>`).join('')}</ul>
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
  showInside();
  const wait = $('fpWait');
  Platz3D.mount($('fpMap'), open).then(() => wait.remove()).catch(e => {
    console.warn('3D-Modell:', e);
    wait.textContent = 'Das 3D-Modell läuft auf diesem Gerät nicht. Alles Wichtige findest du darunter.';
  });
}

// ---------- Liste eines Bereichs (Dienste, Stellplätze, Programm) ----------
let fpDutyDay = ''; // zuletzt benutzter Tag, als Vorschlag für den nächsten Eintrag
async function openFpArea(id, edit) {
  const a = fpArea(id), list = FP_LISTS[a.list], l = { what: 'Aufgabe', who: 'Wer?', note: 'z. B. Treffpunkt', ...list };
  const ctx = await loadPg(dayKey(new Date())), { people } = ctx, staff = people.filter(canServe);
  const stations = stationsHtml(ctx, id);
  const duties = ctx.duties.filter(d => dutyAreas(id).includes(d.area)), tow = towDir(edit?.area || id), chosen = [...(edit?.people || [])].filter(x => people.some(p => p.id === x));
  const modal = openModal(`
    <div class="modal-head">
      <div class="grow"><h2>${esc(areaName(id))}</h2>${a.desc && !tow ? `<span class="muted">${esc(a.desc)}</span>` : ''}</div>
      <button class="icon-btn" data-close aria-label="Schließen">✕</button>
    </div>
    ${a.link || stations ? `<div class="action-row">${FP_PAGES[a.link] ? `<a class="btn primary" href="${a.link}">${FP_PAGES[a.link]}</a>` : ''}<a class="btn" href="#/bayairn/programm">🎯 Programm</a></div>` : ''}
    ${stations}
    ${list ? `<h3 class="sub-title">${l.title}</h3>
    <ul class="list">${duties.map(d => `<li><button class="fp-row" data-id="${d.id}">
      <span class="grow"><strong>${esc(d.task)}</strong><span class="muted">${d.date ? `${shortDay(d.date)} · ${d.from}–${d.to} · ` : ''}${towDir(d.area) ? `Richtung ${towDir(d.area)} · ` : ''}${esc(dutyWho(d, people) || 'noch offen')}${d.note ? ` · ${esc(d.note)}` : ''}</span></span><span class="muted">✎</span></button></li>`).join('')
      || '<li><span class="muted">Noch nichts eingetragen.</span></li>'}</ul>
    <h3 class="sub-title">${edit ? 'Eintrag bearbeiten' : 'Neuer Eintrag'}</h3>
    <form id="fpForm" class="ev-form">
      ${tow ? `<div class="seg" role="radiogroup" aria-label="Startrichtung">${FP_DIRECTIONS.map(d => `<label><input type="radio" name="tow" value="${d}" ${d === tow ? 'checked' : ''}><span>Richtung ${d}</span></label>`).join('')}</div>` : ''}
      <div class="row">
        <div><label for="fpTask">${l.what}</label><input id="fpTask" required maxlength="80" autocomplete="off" value="${esc(edit?.task || '')}" placeholder="${l.ex}"></div>
        ${l.place ? `<div><label for="fpWho">${l.who}</label><input id="fpWho" list="fpPeople" maxlength="120" autocomplete="off" value="${esc(edit?.who || '')}" placeholder="Name(n)">${participantOptions(people)}</div>` : ''}
      </div>
      ${l.place ? '' : `<label for="fpDate">Tag</label><input id="fpDate" type="date" required value="${edit?.date || fpDutyDay || dayKey(new Date())}">
      <div class="row">
        <div><label for="fpFrom">Von</label><input id="fpFrom" type="time" required value="${edit?.from || ''}"></div>
        <div><label for="fpTo">Bis</label><input id="fpTo" type="time" required value="${edit?.to || ''}"></div>
      </div>
      <label for="fpPick">${l.who}</label>
      ${staff.length ? '<select id="fpPick"></select>' : '<p class="muted">Noch niemand kann eingeteilt werden. Leg die Leute zuerst bei den <a href="#/bayairn/anmeldung/funktionaere">Funktionären</a> an.</p>'}
      <div class="chips" id="fpChosen"></div>`}
      <label for="fpNote">Notiz (optional)</label>
      <input id="fpNote" maxlength="200" autocomplete="off" value="${esc(edit?.note || '')}" placeholder="${l.note}">
      <p class="form-error" hidden></p>
      <div class="modal-actions">
        ${edit ? '<button class="btn danger" type="button" id="fpDelete">Löschen</button>' : ''}
        <span class="grow"></span>
        ${edit ? '<button class="btn" type="button" id="fpCancel">Abbrechen</button>' : ''}
        <button class="btn primary" type="submit">${edit ? 'Speichern' : 'Eintragen'}</button>
      </div>
    </form>` : ''}`, { onClose: renderBayPlatz });
  if (!list) return;
  const $ = x => modal.querySelector('#' + x);
  modal.querySelectorAll('.fp-row').forEach(b => b.addEventListener('click', () => openFpArea(id, duties.find(d => d.id === b.dataset.id))));
  const when = () => ({ date: $('fpDate').value, from: $('fpFrom').value, to: $('fpTo').value });
  // Wer in dieser Zeit schon Dienst hat, ist gesperrt
  const busy = pid => { const t = when(); return t.date && t.from && t.to ? dutyAt(ctx.duties.filter(d => d.id !== edit?.id), pid, t) : null; };
  const draw = () => {
    $('fpChosen').innerHTML = chosen.map(x => `<button type="button" class="chip" data-p="${x}" aria-label="${esc(people.find(p => p.id === x).name)} entfernen">${busy(x) ? '⛔ ' : ''}${esc(people.find(p => p.id === x).name)} ✕</button>`).join('');
    if ($('fpPick')) $('fpPick').innerHTML = '<option value="">— Person hinzufügen —</option>' + staff.filter(p => !chosen.includes(p.id)).map(p => {
      const d = busy(p.id), day = dayLines({ ...ctx, duties: ctx.duties.filter(x => x.id !== edit?.id) }, p, $('fpDate').value).map(x => `${x.when} ${x.what}`);
      return `<option value="${p.id}" ${d ? 'disabled' : ''}>${esc(p.name)} (${esc(d ? `${dutyTitle(d)}, ${d.from}–${d.to}` : [p.func, ...day].join(' · '))})</option>`;
    }).join('');
  };
  if (!l.place) {
    draw();
    ['fpDate', 'fpFrom', 'fpTo'].forEach(x => $(x).addEventListener('change', draw));
    $('fpPick')?.addEventListener('change', ev => { if (ev.target.value) { chosen.push(ev.target.value); draw(); } });
    $('fpChosen').addEventListener('click', ev => { const c = ev.target.closest('.chip'); if (c) { chosen.splice(chosen.indexOf(c.dataset.p), 1); draw(); } });
  }
  $('fpForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const err = msg => { const e = modal.querySelector('.form-error'); e.textContent = msg; e.hidden = false; };
    const task = $('fpTask').value.trim();
    if (!task) return $('fpTask').focus();
    const area = tow ? FP_TOW[modal.querySelector('[name=tow]:checked').value] : id;
    let data = { who: $('fpWho')?.value.trim() || '' };
    if (!l.place) {
      data = { ...when(), people: chosen };
      if (data.from === data.to) return err('Beginn und Ende sind gleich.');
      for (const x of chosen) {
        const p = people.find(y => y.id === x), d = busy(x);
        if (!canServe(p)) return err(`${p.name} ist „Teilnehmer“ und kann nicht für Dienste eingeteilt werden.`);
        if (d) return err(`${p.name} hat da schon Dienst: ${dutyTitle(d)}, ${shortDay(d.date)} ${d.from}–${d.to}.`);
      }
      // Nur eine Schlepprichtung zur selben Zeit: überlappende Einträge ziehen mit um
      const flip = [];
      if (tow) for (let more = [data]; more.length; flip.push(...more))
        more = duties.filter(d => d.id !== edit?.id && !flip.includes(d) && d.date && d.area !== area && more.some(x => overlaps(x, d)));
      if (flip.length && !confirm(`Geschleppt wird nur in eine Richtung. In dieser Zeit ist schon Richtung ${towDir(flip[0].area)} eingetragen:\n${flip.map(d => `${d.from}–${d.to} ${d.task} (${dutyWho(d, people) || 'offen'})`).join('\n')}\n\nAlles auf Richtung ${towDir(area)} umstellen?`)) return;
      for (const d of flip) await DB.save('bayDuty', { ...d, area });
      fpDutyDay = data.date;
    }
    await DB.save('bayDuty', { ...(edit || {}), area, task, ...data, note: $('fpNote').value.trim() });
    toast('Gespeichert');
    openFpArea(id);
  });
  $('fpCancel')?.addEventListener('click', () => openFpArea(id));
  $('fpDelete')?.addEventListener('click', async () => {
    if (!confirm(`„${edit.task}“ löschen?`)) return;
    await DB.remove(edit);
    openFpArea(id);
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
          <span class="muted">${p.twoSeat ? 'Doppelsitzer' : 'Einsitzer'} · ${p.motor ? 'Motormaschine · ' : ''}${p.pilots.length ? `Piloten: ${p.pilots.map(esc).join(', ')}` : 'noch keine Piloten zugewiesen'}</span></span></button>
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
  const [people, planes] = await Promise.all([DB.all('bayParticipant'), DB.all('bayPlane')]);
  people.sort(byName);
  const pilots = [...(p?.pilots || [])];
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
      <label for="plSeats">Personen je Programmrunde</label><input id="plSeats" type="number" min="1" max="50" required inputmode="numeric" value="${p ? planeSeats(p) : 2}" style="width:110px">
      <label for="plPilot">Zugewiesene Piloten</label>
      <div class="row"><input id="plPilot" list="fpPeople" maxlength="80" autocomplete="off" placeholder="Name eingeben oder auswählen">
        <button class="btn shrink" type="button" id="plAdd">Hinzufügen</button></div>${participantOptions(people)}
      <div class="chips" id="plPilots"></div>
      <p class="form-error" hidden></p>
      <div class="modal-actions">
        ${p ? '<button class="btn danger" type="button" id="plDelete">Löschen</button>' : ''}<span class="grow"></span>
        <button class="btn" type="button" data-close>Abbrechen</button>
        <button class="btn primary" type="submit">${p ? 'Speichern' : 'Anlegen'}</button>
      </div>
    </form>`);
  const $ = id => modal.querySelector('#' + id);
  const draw = () => { $('plPilots').innerHTML = pilots.map((n, i) => `<button type="button" class="chip" data-i="${i}" aria-label="${esc(n)} entfernen">${esc(n)} ✕</button>`).join('') || '<span class="muted">Noch niemand zugewiesen.</span>'; };
  const add = () => {
    const n = $('plPilot').value.trim();
    if (n && !pilots.some(x => norm(x) === norm(n))) pilots.push(n);
    $('plPilot').value = '';
    draw();
  };
  draw();
  if (!p) $('plName').focus();
  $('plAdd').addEventListener('click', () => { add(); $('plPilot').focus(); });
  $('plPilot').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); add(); } });
  $('plPilots').addEventListener('click', ev => { const c = ev.target.closest('.chip'); if (c) { pilots.splice(+c.dataset.i, 1); draw(); } });
  $('plForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    add(); // noch nicht hinzugefügten Namen mitnehmen
    const rec = { ...(p || {}), name: $('plName').value.trim(), reg: $('plReg').value.trim(), motor: $('plMotor').checked, twoSeat: $('plTwo').checked, perRound: Math.max(1, parseInt($('plSeats').value, 10) || 1), flies: $('plFlies').checked, pilots };
    const err = msg => { const e = modal.querySelector('.form-error'); e.textContent = msg; e.hidden = false; };
    if (!rec.name) return err('Bitte das Muster eintragen.');
    // Startliste und Zuweisung finden das Flugzeug über den Namen
    if (planes.some(x => x.id !== p?.id && norm(planeName(x)) === norm(planeName(rec)))) return err('Dieses Flugzeug gibt es schon. Bitte mit dem Kennzeichen unterscheiden.');
    await DB.save('bayPlane', rec);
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
const minutes = t => +t.slice(0, 2) * 60 + +t.slice(3);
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
