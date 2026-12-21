// BayAirn-Dienstplan: Bedarf mit Tag und Uhrzeit anlegen und freie Funktionäre per Ziehen oder Antippen zuweisen.
// Ein Bedarf ist ein bayDuty (siehe flugplatz.js) mit skill (Fähigkeit) und need (wie viele Personen).
// Was jemand kann, steht beim Funktionär: bayParticipant.skills = [Fähigkeit, …]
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
];
console.assert(FP_AREAS.every(a => !a.list || FP_LISTS[a.list].place || BAY_SKILLS.some(s => dutyAreas(a.id).includes(s.area))), 'Dienst ohne Fähigkeit');
const dp = { day: '', need: '' };

// Einträge aus der Zeit vor den Fähigkeiten: jede, die zum Platz passt
const skillsFor = d => BAY_SKILLS.filter(s => d.skill ? s.id === d.skill : dutyAreas(d.area).includes(s.area));
const skillNames = p => BAY_SKILLS.filter(s => p.skills?.includes(s.id)).map(s => s.name).join(', ');
const crewOf = (d, people) => (d.people || []).map(id => people.find(p => p.id === id)).filter(Boolean);
const dutyNeed = d => d.need || Math.max(1, d.people?.length || 0);
const dutyOpen = (d, people) => Math.max(0, dutyNeed(d) - crewOf(d, people).length);

// Was die Person in der Zeit von d schon hat (from = Dienst, aus dem sie gerade verschoben wird)
function dutyClash(ctx, p, d, from) {
  const duty = dutyAt(ctx.duties.filter(x => x.id !== d.id && x.id !== from), p.id, d);
  if (duty) return { duty, text: `${duty.task}, ${duty.from}–${duty.to}` };
  const items = ctx.itemsOf(p.id, d.date);
  const slot = ctx.slotsOf(d.date).find(s => s.from && items[s.id] && overlaps({ date: d.date, from: s.from, to: s.to }, d));
  return slot && { text: `Programm, ${slot.from}–${slot.to}` };
}

async function renderDienstplan() {
  setTitle('Dienstplan', '#/bayairn');
  const today = dayKey(new Date()), ctx = await loadPg(today), { people } = ctx, staff = people.filter(canServe);
  const duties = ctx.duties.filter(d => d.date >= dayKey(new Date(Date.now() - 7 * 864e5))); // Älteres stört nur; Stellplätze haben kein Datum
  const days = [...new Set(duties.map(d => d.date))].sort();
  if (!days.includes(dp.day)) dp.day = days.find(d => d >= today) || days.at(-1) || '';
  const list = duties.filter(d => d.date === dp.day), open = d => dutyOpen(d, people);
  const cur = list.find(d => d.id === dp.need) || list.find(open) || list[0];
  dp.need = cur?.id || '';
  const openOn = day => duties.filter(d => d.date === day).reduce((n, d) => n + open(d), 0);

  const card = d => {
    const crew = crewOf(d, people), left = open(d), skill = skillsFor(d)[0]?.name;
    return `<section class="card dp-need ${d === cur ? 'active' : ''} ${left ? '' : 'full'}" style="--c:${fpArea(d.area)?.color || '#8a96a3'}">
      <div class="dp-head"><button class="fp-row grow" data-need="${d.id}" aria-pressed="${d === cur}"><b class="num">${d.from}–${d.to}</b>
        <span class="grow"><strong>${esc(d.task)}</strong><span class="muted">${[d.skill && skill !== d.task && skill !== areaName(d.area) ? skill : '', areaName(d.area), towDir(d.area) && `Richtung ${towDir(d.area)}`, d.note].filter(Boolean).map(esc).join(' · ')}</span></span>
        <span class="dp-count">${left ? `${crew.length} / ${dutyNeed(d)}` : `✓ ${crew.length} / ${dutyNeed(d)}`}</span></button>
        <button class="icon-btn" data-edit="${d.id}" aria-label="${esc(d.task)} bearbeiten">✎</button></div>
      <div class="pg-zone" data-d="${d.id}">${crew.map(p => `<button class="pg-chip" data-p="${p.id}" data-from="${d.id}" aria-label="${esc(p.name)} entfernen">${esc(p.name)} <span>✕</span></button>`).join('')}
        ${left ? `<span class="muted">noch ${left} ${left === 1 ? 'Person' : 'Personen'}</span>` : ''}</div>
    </section>`;
  };

  let pool = '<p class="muted">Leg zuerst einen Bedarf an. Dann siehst du hier, wer frei ist.</p>';
  if (!staff.length) pool = '<p class="muted">Noch keine Funktionäre. <a href="#/bayairn/anmeldung/funktionaere">Jetzt anlegen</a></p>';
  else if (cur) {
    const rest = staff.filter(p => !cur.people?.includes(p.id)), clash = new Map(rest.map(p => [p, dutyClash(ctx, p, cur)]));
    const free = rest.filter(p => !clash.get(p)), able = p => skillsFor(cur).some(s => p.skills?.includes(s.id)), busy = rest.filter(p => clash.get(p));
    const chip = p => {
      const on = list.filter(d => d.people?.includes(p.id)).map(d => `${d.from}–${d.to}`).join(', ');
      return `<button class="pg-chip" data-p="${p.id}">${esc(p.name)}${on ? `<span title="Dienst an diesem Tag">🕘 ${on}</span>` : ''}<small>${esc(skillNames(p) || p.func)}</small></button>`;
    };
    const group = (title, who, empty) => `<h3 class="sub-title">${title} (${who.length})</h3><div class="dp-people">${who.map(chip).join('') || `<span class="muted">${empty}</span>`}</div>`;
    pool = `<p class="muted">Frei am ${shortDay(cur.date)} von ${cur.from} bis ${cur.to}. Antippen oder hinüberziehen.</p>
      ${group(`⭐ Kann ${esc(skillsFor(cur).map(s => s.name).join(' / '))}`, free.filter(able), 'Niemand mit dieser Fähigkeit ist frei.')}
      ${group('Andere Freie', free.filter(p => !able(p)), 'Sonst ist niemand frei.')}
      ${busy.length ? `<h3 class="sub-title">Nicht frei (${busy.length})</h3><p class="muted">${busy.map(p => `${esc(p.name)} (${esc(clash.get(p).text)})`).join(' · ')}</p>` : ''}
      ${staff.some(p => p.skills?.length) ? '' : '<p class="muted">Tipp: Trag bei den <a href="#/bayairn/anmeldung/funktionaere">Funktionären</a> ein, was sie können. Dann stehen die Passenden oben.</p>'}`;
  }

  view.innerHTML = `
    <div class="card dp-bar">
      <div class="chips" role="group" aria-label="Tag">${days.map(d => { const n = openOn(d); return `<button class="chip ${d === dp.day ? 'active' : ''}" data-day="${d}">${shortDay(d)} · ${n ? `${n} offen` : '✓'}</button>`; }).join('') || '<span class="muted">Noch kein Bedarf eingetragen.</span>'}</div>
      <button class="btn primary" id="dpNew">＋ Bedarf</button>
    </div>
    <div class="dp-layout" id="dpBoard">
      <div class="dp-needs">${list.map(card).join('') || '<div class="card"><p style="margin:0">Wann brauchst du wen? Leg mit „＋ Bedarf“ Tag, Uhrzeit und Aufgabe fest.</p></div>'}</div>
      <aside class="card dp-pool pg-zone" data-d="" aria-label="Freie Funktionäre"><h2>Freie Funktionäre</h2>${pool}</aside>
    </div>`;

  const board = document.getElementById('dpBoard'), find = id => list.find(d => d.id === id);
  document.getElementById('dpNew').addEventListener('click', () => openNeed(null, { date: dp.day }, renderDienstplan));
  view.querySelectorAll('[data-day]').forEach(b => b.addEventListener('click', () => { dp.day = b.dataset.day; dp.need = ''; renderDienstplan(); }));
  const ids = d => crewOf(d, people).map(p => p.id);
  // Person einem Bedarf zuweisen; ohne Ziel wird sie aus ihrem bisherigen entfernt
  const assign = async (pid, to, from) => {
    const p = people.find(x => x.id === pid), d = find(to), old = find(from);
    if (d === old || d && ids(d).includes(pid)) return;
    if (d) {
      if (!open(d)) return toast(`${d.task} ${d.from}–${d.to} ist schon voll besetzt`);
      const c = dutyClash(ctx, p, d, old?.id);
      if (c?.duty) return toast(`${p.name} hat da schon Dienst (${c.text})`);
      if (c && !confirm(`${p.name} ist da schon eingeteilt (${c.text}). Trotzdem für den Dienst eintragen?`)) return;
      await DB.save('bayDuty', { ...d, people: [...ids(d), pid] });
      dp.need = d.id;
    }
    if (old) await DB.save('bayDuty', { ...old, people: ids(old).filter(x => x !== pid) });
    renderDienstplan();
  };
  // Am Handy klebt die Personenliste unten; gescrollt wird dann an ihrer Oberkante
  const poolBox = board.querySelector('.dp-pool');
  bindPgDrag(board, (pid, z, chip) => assign(pid, z.dataset.d, chip.dataset.from), () => { const r = poolBox.getBoundingClientRect(); return r.left < 60 ? r.top : innerHeight; });
  board.addEventListener('click', ev => {
    const c = ev.target.closest('.pg-chip'), edit = ev.target.closest('[data-edit]'), need = ev.target.closest('[data-need]');
    if (c) return assign(c.dataset.p, c.dataset.from ? '' : dp.need, c.dataset.from);
    if (edit) return openNeed(find(edit.dataset.edit), {}, renderDienstplan);
    if (need) { dp.need = need.dataset.need; renderDienstplan(); }
  });
}

// Bedarf anlegen oder bearbeiten. preset: {area, date}, done läuft nach dem Schließen
async function openNeed(d, preset, done) {
  const ctx = await loadPg(dayKey(new Date())), crew = d ? crewOf(d, ctx.people) : [];
  const fits = d || preset.area ? skillsFor(d || preset) : [], first = fits.find(s => norm(s.name) === norm(d?.task || '')) || fits[0];
  const modal = openModal(`
    <div class="modal-head"><div class="grow"><h2>${d ? 'Bedarf bearbeiten' : 'Neuer Bedarf'}</h2>${crew.length ? `<span class="muted">Eingeteilt: ${crew.map(p => esc(p.name)).join(', ')}</span>` : ''}</div>
      <button class="icon-btn" data-close aria-label="Schließen">✕</button></div>
    <form id="nfForm" class="ev-form">
      <div class="row">
        <div><label for="nfSkill">Wen brauchst du?</label><select id="nfSkill" required>${first ? '' : '<option value="">— bitte wählen —</option>'}${BAY_SKILLS.map(s => `<option value="${s.id}" ${s === first ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div>
        <div class="shrink" style="width:110px"><label for="nfNeed">Wie viele?</label><input id="nfNeed" type="number" required min="1" max="30" inputmode="numeric" value="${d ? dutyNeed(d) : 1}"></div>
      </div>
      <div class="seg" id="nfTow" role="radiogroup" aria-label="Startrichtung">${FP_DIRECTIONS.map(x => `<label><input type="radio" name="tow" value="${x}" ${x === (towDir(d?.area || preset.area) || '05') ? 'checked' : ''}><span>Richtung ${x}</span></label>`).join('')}</div>
      <div class="row">
        <div><label for="nfDate">Tag</label><input id="nfDate" type="date" required value="${d?.date || preset.date || dayKey(new Date())}"></div>
        ${d ? '' : '<div><label for="nfLast">Bis Tag (optional)</label><input id="nfLast" type="date"></div>'}
      </div>
      <div class="row">
        <div><label for="nfFrom">Von</label><input id="nfFrom" type="time" required value="${d?.from || ''}"></div>
        <div><label for="nfTo">Bis</label><input id="nfTo" type="time" required value="${d?.to || ''}"></div>
      </div>
      <label for="nfTask">Aufgabe genauer (optional)</label>
      <input id="nfTask" maxlength="80" autocomplete="off" value="${esc(d && d.task !== first?.name ? d.task : '')}">
      <label for="nfNote">Notiz (optional)</label>
      <input id="nfNote" maxlength="200" autocomplete="off" value="${esc(d?.note || '')}" placeholder="z. B. Treffpunkt">
      <p class="form-error" hidden></p>
      <div class="modal-actions">${d ? '<button class="btn danger" type="button" id="nfDelete">Löschen</button>' : ''}<span class="grow"></span>
        <button class="btn" type="button" data-close>Abbrechen</button><button class="btn primary" type="submit">${d ? 'Speichern' : 'Anlegen'}</button></div>
    </form>`, { onClose: done });
  const $ = id => modal.querySelector('#' + id), skill = () => BAY_SKILLS.find(s => s.id === $('nfSkill').value);
  const show = () => {
    $('nfTow').hidden = !towDir(skill()?.area);
    $('nfTask').placeholder = FP_LISTS[fpArea(skill()?.area)?.list]?.ex || '';
  };
  $('nfSkill').addEventListener('change', show);
  show();
  $('nfForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const err = msg => { const e = modal.querySelector('.form-error'); e.textContent = msg; e.hidden = false; };
    const s = skill(), area = towDir(s.area) ? FP_TOW[modal.querySelector('[name=tow]:checked').value] : s.area;
    const rec = { ...(d || { people: [] }), skill: s.id, area, task: $('nfTask').value.trim() || s.name, need: Number($('nfNeed').value), from: $('nfFrom').value, to: $('nfTo').value, note: $('nfNote').value.trim() };
    if (rec.from === rec.to) return err('Beginn und Ende sind gleich.');
    if (rec.need < crew.length) return err(`Es sind schon ${crew.length} Personen eingeteilt.`);
    const dates = [$('nfDate').value], last = $('nfLast')?.value;
    if (last && last < dates[0]) return err('„Bis Tag“ liegt vor dem ersten Tag.');
    while (last && dates.at(-1) < last && dates.length < 15) dates.push(nextDay(dates.at(-1)));
    if (dates.length > 14) return err('Höchstens 14 Tage auf einmal.');
    const recs = dates.map(date => ({ ...rec, date }));
    for (const p of crew) { const c = dutyClash(ctx, p, recs[0]); if (c?.duty) return err(`${p.name} hat da schon Dienst: ${c.text}.`); }
    // Nur eine Schlepprichtung zur selben Zeit: überlappende Einträge ziehen mit um
    const flip = [];
    if (towDir(area)) for (let more = recs; more.length; flip.push(...more))
      more = ctx.duties.filter(x => x.id !== d?.id && !flip.includes(x) && x.date && towDir(x.area) && x.area !== area && more.some(y => overlaps(y, x)));
    if (flip.length && !confirm(`Geschleppt wird nur in eine Richtung. In dieser Zeit ist schon Richtung ${towDir(flip[0].area)} eingetragen:\n${flip.map(x => `${shortDay(x.date)} ${x.from}–${x.to} ${x.task} (${dutyWho(x, ctx.people) || 'offen'})`).join('\n')}\n\nAlles auf Richtung ${towDir(area)} umstellen?`)) return;
    for (const x of flip) await DB.save('bayDuty', { ...x, area });
    const saved = [];
    for (const r of recs) saved.push(await DB.save('bayDuty', r));
    Object.assign(dp, { day: dates[0], need: saved[0].id });
    toast(saved.length > 1 ? `Für ${saved.length} Tage angelegt` : 'Gespeichert');
    closeModal();
    done();
  });
  $('nfDelete')?.addEventListener('click', async () => {
    if (!confirm(`„${d.task}“ am ${shortDay(d.date)} löschen?${crew.length ? `\nEingeteilt: ${crew.map(p => p.name).join(', ')}` : ''}`)) return;
    await DB.remove(d);
    closeModal();
    done();
  });
}
