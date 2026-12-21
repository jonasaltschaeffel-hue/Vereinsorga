// Automatischer Abgleich mit Firebase.
// 1. Hochladen: alle lokal geänderten Datensätze (_pending) → Firestore (mit Server-Zeitstempel syncedAt)
// 2. Herunterladen: alles, was seit dem letzten Abgleich auf dem Server geändert wurde
// Damit das kostenlose Tageslimit von Firebase reicht, steht in config/changes je Sammlung, wann sie zuletzt
// geändert wurde. Abgefragt werden nur Sammlungen mit neuem Zeitstempel, alle übrigen höchstens alle FULL ms.
// Läuft nach jeder Änderung (kurz verzögert), alle 30 Sekunden, beim Wiederverbinden und beim Öffnen.
const Sync = (() => {
  const COLL = { drinkEvent: 'drinkevents', person: 'persons', drink: 'drinks', drinkEntry: 'entries', payment: 'payments',
    event: 'events', calCategory: 'calcategories', bayParticipant: 'bayparticipants', bayBooking: 'baybookings',
    bayDuty: 'bayduties', bayStart: 'baystarts', bayPlane: 'bayplanes', bayProgram: 'bayprogram', cocktail: 'cocktails',
    waObject: 'waobjects', waTask: 'watasks' };
  const BATCH = 200;      // Schreibvorgänge pro Hochladen
  const PAGE = 300;       // Dokumente pro Abruf (muss größer als BATCH sein)
  const FULL = 30 * 60000; // auch ohne Zeitstempel alles abrufen (Geräte mit älterer App-Version setzen keinen)
  const state = { status: 'idle', pending: 0, error: '', last: null };
  const listeners = new Set();
  let running = false, again = false, timer = null, lastFull = 0;
  const read = (key, empty) => { try { return JSON.parse(localStorage.getItem(key)) || empty; } catch { return empty; } };

  const emit = () => listeners.forEach(fn => fn({ ...state }));
  // Nur abrufen, was der Benutzer laut Zugriffsregeln lesen darf (sonst lehnt der Server ab)
  // (BayAirn liest Getränke mit, weil sie auf den Teilnehmerkonten erscheinen)
  const canRead = coll =>
    coll === 'payments' ? ['abrechnung', 'statistik', 'bayairn'].some(p => Auth.can(p))
    : coll === 'events' || coll === 'calcategories' ? Auth.can('kalender') || Auth.can('kalender_bearbeiten')
    : ['bayparticipants', 'baybookings', 'bayduties', 'baystarts', 'bayplanes', 'bayprogram'].includes(coll) ? Auth.can('bayairn')
    : coll === 'cocktails' ? Auth.can('cocktails') || Auth.can('cocktails_bearbeiten')
    : coll === 'waobjects' || coll === 'watasks' ? Auth.can('winterarbeit') || Auth.can('winterarbeit_verwalten')
    : ['ausgabe', 'einrichtung', 'abrechnung', 'statistik', 'bayairn'].some(p => Auth.can(p));

  function schedule(ms = 1500) {
    clearTimeout(timer);
    timer = setTimeout(run, ms);
  }

  async function countPending() {
    state.pending = (await DB.pending()).filter(r => COLL[r.type]).length;
  }

  // full: alles abrufen, z. B. wenn jemand von Hand abgleicht
  async function run({ full = false } = {}) {
    if (full) lastFull = 0;
    if (running) { again = true; return; }
    if (!Auth.user()) return;
    if (!navigator.onLine) { await countPending(); state.status = 'offline'; emit(); return; }
    running = true;
    state.status = 'syncing';
    emit();
    let changed = false;
    try {
      const token = await Auth.token();
      await Auth.refreshMember(token);
      if (!Auth.user()) throw new FB.Error('LOGGED_OUT', 0);
      await push(token);
      await sendTouched(token);
      changed = await pull(token);
      state.status = 'ok';
      state.error = '';
      state.last = new Date().toISOString();
    } catch (e) {
      state.status = e.code === 'NETWORK' ? 'offline' : 'error';
      state.error = e.code || e.message;
      console.warn('Abgleich fehlgeschlagen:', e);
    }
    running = false;
    await countPending();
    emit();
    if (changed) window.dispatchEvent(new CustomEvent('sync-changed'));
    if (again) { again = false; schedule(300); }
  }

  // Geänderte Sammlungen merken, bis der Zeitstempel wirklich auf dem Server steht
  const touch = (...names) => localStorage.setItem('sync.touched', JSON.stringify([...new Set([...read('sync.touched', []), ...names])]));
  async function sendTouched(token) {
    const names = read('sync.touched', []);
    if (!names.length) return;
    try { await FB.commit([{ coll: 'config', id: 'changes', touch: names }], token); }
    catch (e) { if (e.status !== 403) throw e; console.warn('Zeitstempel nicht erlaubt (Firestore-Regeln veröffentlicht?):', e); }
    localStorage.removeItem('sync.touched');
  }

  async function push(token) {
    const pending = (await DB.pending()).filter(r => COLL[r.type]);
    let rejected = 0;
    for (const [type, coll] of Object.entries(COLL)) {
      const recs = pending.filter(r => r.type === type);
      for (let i = 0; i < recs.length; i += BATCH) {
        const batch = recs.slice(i, i + BATCH);
        const write = list => FB.commit(list.map(r => ({ coll, id: r.id, data: r, serverTime: 'syncedAt' })), token);
        try {
          await write(batch);
          touch(coll);
          await DB.markSynced(batch);
        } catch (e) {
          if (e.status !== 403) throw e;
          // Einzeln versuchen: Datensätze ohne Berechtigung werden verworfen statt endlos wiederholt.
          for (const r of batch) {
            try { await write([r]); touch(coll); }
            catch (e2) { if (e2.status !== 403) throw e2; rejected++; }
            await DB.markSynced([r]);
          }
        }
      }
    }
    if (rejected) {
      window.dispatchEvent(new CustomEvent('sync-rejected', { detail: rejected }));
    }
  }

  async function pull(token) {
    let changed = false, stamps = null;
    try { stamps = await FB.getDoc('config', 'changes', token) || {}; }
    catch (e) { if (e.status !== 403) throw e; } // Regel fehlt noch: wie früher alles abrufen
    const full = !stamps || Date.now() - lastFull > FULL, seen = read('sync.seen', {});
    const isNew = name => full || (stamps[name] || '-') !== seen[name];
    const done = name => { if (stamps) { seen[name] = stamps[name] || '-'; localStorage.setItem('sync.seen', JSON.stringify(seen)); } };
    if (isNew('modules')) { await Auth.refreshModules(token); done('modules'); }
    for (const [type, coll] of Object.entries(COLL)) {
      if (!canRead(coll) || !isNew(coll)) continue;
      const key = 'sync.since.' + coll;
      let since = localStorage.getItem(key) || '1970-01-01T00:00:00Z';
      for (;;) {
        const docs = await FB.query(coll, { since, limit: PAGE }, token);
        if (docs.length) {
          if (await DB.mergeRemote(docs.map(d => ({ ...d, type })))) changed = true;
          since = docs[docs.length - 1].syncedAt;
          localStorage.setItem(key, since);
        }
        if (docs.length < PAGE) break;
      }
      done(coll);
    }
    if (full) lastFull = Date.now();
    return changed;
  }

  // Nach einem Benutzerwechsel mit anderen Leserechten alles neu abrufen
  function resetCursors() {
    Object.values(COLL).forEach(c => localStorage.removeItem('sync.since.' + c));
    localStorage.removeItem('sync.seen');
    lastFull = 0;
  }

  function start() {
    DB.setOnChange(() => schedule(1500));
    window.addEventListener('online', () => schedule(200));
    window.addEventListener('offline', () => { state.status = 'offline'; emit(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') schedule(200); });
    setInterval(() => { if (document.visibilityState === 'visible') run(); }, 30000);
  }

  return { start, run, schedule, touch, resetCursors, subscribe: fn => { listeners.add(fn); fn({ ...state }); }, state: () => ({ ...state }) };
})();
