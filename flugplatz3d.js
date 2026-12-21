// 3D-Modell des Flugplatzes Oberhinkofen (WebGL2, ohne Zusatzbibliothek).
// Alle Punkte sind Pixel im Luftbild flugplatz.jpg (1600 × 1600, 1 Pixel = 0,5 m); Norden ist oben.
// Rundherum liegt umgebung.jpg (4 × 4 km), das zum Horizont hin im Dunst verschwindet.
// Der Wald wird aus den dunklen, unruhigen Stellen des Luftbilds erzeugt.
// Ein Klick öffnet je nach Bereich die Seite „link“, die Innenansicht („inside“) oder die Liste „list“ (FP_LISTS in flugplatz.js).
const FP_AREAS = [
  { id: 'bahn', name: 'Bahn', color: '#e8f1fb', at: [800, 785], straight: true, poly: [[343,1138],[1159,460],[1198,508],[378,1183]],
    link: '#/bayairn/startliste' },
  // Startstellen an den Bahnenden; der Pfeil zeigt in Startrichtung (05 = nach Nordosten, 23 = nach Südwesten)
  { id: 'start-05', name: 'Start 05', desc: 'Startrichtung Nordost', color: '#35c46f', at: [430, 1085], straight: true, arrow: 1,
    poly: [[343,1138],[428,1068],[463,1113],[378,1183]], link: '#/bayairn/startliste/05' },
  { id: 'start-23', name: 'Start 23', desc: 'Startrichtung Südwest', color: '#ff8a3d', at: [1136, 519], straight: true, arrow: -1,
    poly: [[1074,530],[1159,460],[1198,508],[1113,578]], link: '#/bayairn/startliste/23' },
  { id: 'winde', list: 'start', name: 'Windenstart', desc: 'Flugzeuge abstellen', color: '#2f8fff', at: [1225, 330],
    poly: [[1309,245],[1247,276],[1175,324],[1125,372],[1120,421],[1195,416],[1252,379],[1316,329],[1333,284]] },
  { id: 'fschlepp-ost', list: 'schlepp', name: 'F-Schlepp Ost', desc: 'Flugzeuge abstellen', color: '#ffc928', at: [1312, 462],
    poly: [[1345,395],[1319,417],[1287,456],[1267,492],[1252,521],[1284,525],[1320,492],[1361,464],[1373,433],[1365,408]] },
  { id: 'fschlepp-west', list: 'schlepp', name: 'F-Schlepp West', desc: 'Flugzeuge abstellen', color: '#ffc928', at: [400, 1205],
    poly: [[509,1097],[464,1133],[417,1163],[365,1189],[348,1221],[415,1228],[488,1201],[548,1156],[583,1113],[537,1101]] },
  { id: 'anhaenger-oben', list: 'anhaenger', name: 'Anhänger Obere Halle', desc: 'Anhängerstellfläche', color: '#1d242d', at: [640, 1045],
    poly: [[743,953],[684,993],[643,1021],[603,1053],[591,1088],[649,1075],[695,1044],[733,1013],[760,977],[763,948]] },
  { id: 'anhaenger-wald', list: 'anhaenger', name: 'Anhänger am Wald', desc: 'Anhängerstellfläche', color: '#1d242d', at: [965, 770],
    poly: [[1031,713],[991,727],[940,759],[908,788],[891,827],[928,832],[964,809],[1004,783],[1036,759],[1043,731]] },
  { id: 'camping-oben', list: 'camping', name: 'Camping Obere Halle', color: '#f0443e', at: [670, 1160],
    poly: [[688,1096],[661,1115],[644,1145],[642,1190],[636,1222],[650,1218],[672,1192],[697,1160],[722,1130],[716,1117]] },
  { id: 'camping-unten', list: 'camping', name: 'Camping Untere Halle', color: '#f0443e', at: [925, 1030],
    poly: [[973,989],[939,989],[911,980],[880,992],[876,1024],[892,1045],[911,1065],[943,1061],[965,1045],[973,1012]] },
  { id: 'vorfeld', name: 'Vorfeld Untere Halle', desc: 'Geteerter Bereich vor der Halle', color: '#19b5b0', at: [950, 973], link: '#/bayairn/programm',
    poly: [[974,953],[952,962],[932,969],[925,980],[937,988],[962,987],[984,974]] },
  // Fahrzeuge: „at“ ist der Standplatz
  { id: 'seilwinde', list: 'winde', name: 'Winde', desc: 'Zieht in Startrichtung 23', color: '#7c8cff', at: [-645, 1998], up: 7 },
  { id: 'flugleitung', list: 'leitung', name: 'Flugleitung', desc: 'Im orangen VW-Bus', color: '#ff7a1a', at: [1269, 477], up: 7 },
  { id: 'seilrueckholer', list: 'seil', name: 'Seilrückholer', desc: 'Auto vor dem Stadl', color: '#ffd83d', at: [868, 974], up: 5 },
  { id: 'halle-oben', name: 'Obere Halle', color: '#9fb0c2', at: [734, 1068], up: 11,
    link: '#/bayairn/flugzeuge' },
  { id: 'halle-unten-gebaeude', name: 'Untere Halle', color: '#c0573f', at: [1007, 949], up: 9, inside: true }, // öffnet nur die Innenansicht
  // Räume der unteren Halle: [u0, v0, u1, v1] als Anteil der Hallenlänge und -tiefe, wie in der Skizze
  { id: 'halle-unten', list: 'halle', name: 'Untere Halle', color: '#c99a62', room: [0, 0, 1, .62] },
  { id: 'casino', name: 'Casino', desc: 'Hier findet die Anmeldung statt', color: '#a8553f', room: [0, .62, .55, 1],
    link: '#/bayairn/anmeldung' },
  { id: 'kueche', list: 'kueche', name: 'Küche', color: '#8fb3a5', room: [.55, .62, .74, 1] },
  { id: 'wc', list: 'wc', name: 'Bad / WC', color: '#7fa9cc', room: [.74, .62, 1, 1] },
  { id: 'bar', list: 'bar', name: 'Bar', color: '#c99a62', room: [.64, 0, .78, .15] },
  { id: 'leinwand', list: 'leinwand', name: 'Leinwand', color: '#eef2f6', room: [.955, .12, 1, .5] },
];

const Platz3D = (() => {
  const HALL = [[972,953],[1031,926],[1043,947],[983,972]]; // untere Halle: Ecken u/v = 00, 10, 11, 01
  const UPPER = [[691,1074],[746,1028],[778,1064],[720,1108]];
  const HUT = [[815,966],[846,936],[866,950],[838,981]];
  const FARM = [
    [[1247,908],[1283,896],[1325,1007],[1290,1018],5,'#59636d'], [[1300,858],[1328,855],[1360,1000],[1332,1008],5,'#6a5a55'],
    [[1320,1075],[1388,1050],[1402,1085],[1334,1112],6,'#4f5f6e'], [[1424,838],[1476,802],[1496,832],[1446,866],6,'#4a4f57'],
    [[1402,712],[1440,696],[1450,728],[1414,742],6,'#c4673f'], [[1282,796],[1310,757],[1337,774],[1310,810],5,'#6b5b50'],
    [[1326,718],[1344,688],[1359,698],[1341,730],4,'#b5593c'],
  ];
  const SUN = unit([.8, .72, .3]); // aus Osten, passend zu den Schatten im Luftbild
  const HOME = { x: 25, z: 15, yaw: .72, pitch: .68, dist: 560 };
  const cam = { ...HOME };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let gl, canvas, prog, ground, meshes, trees, shadow, shadowTex, pickFb, ready = null;
  let inside = false, shadowDirty = true, frame = 0, flight = 0, goal = null, host = null, onPick = null;

  // ---------- Mathematik ----------
  function unit(v) { const l = Math.hypot(...v) || 1; return v.map(a => a / l); }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return o;
  };
  const lookAt = (e, t) => {
    const f = unit(sub(e, t)), s = unit(cross([0, 1, 0], f)), u = cross(f, s);
    return new Float32Array([s[0], u[0], f[0], 0, s[1], u[1], f[1], 0, s[2], u[2], f[2], 0, -dot(s, e), -dot(u, e), -dot(f, e), 1]);
  };
  const perspective = (fov, asp, n, f) => {
    const t = 1 / Math.tan(fov / 2);
    return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]);
  };
  const ortho = (r, n, f) => new Float32Array([1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, 2 / (n - f), 0, 0, 0, (f + n) / (n - f), 1]);
  const w = ([x, y], h = 0) => [(x - 800) / 2, h, (y - 800) / 2]; // Bildpunkt → Meter
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const inPoly = ([x, y], p) => p.reduce((c, [xi, yi], i) => {
    const [xj, yj] = p[(i || p.length) - 1];
    return (yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi ? !c : c;
  }, false);
  const centre = p => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
  const grow = (p, k) => { const c = centre(p); return p.map(q => [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k]); };
  const smooth = p => {
    for (let n = 0; n < 2; n++) p = p.flatMap((a, i) => {
      const b = p[(i + 1) % p.length];
      return [[a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]];
    });
    return p;
  };
  const hall = (u, v) => [0, 1].map(k => (HALL[0][k] * (1 - u) + HALL[1][k] * u) * (1 - v) + (HALL[3][k] * (1 - u) + HALL[2][k] * u) * v);
  const HALL_DIR = Math.atan2(HALL[1][1] - HALL[0][1], HALL[1][0] - HALL[0][0]);
  const HALL_MID = w(centre(HALL));
  const RUNWAY_DIR = Math.atan2(460 - 1138, 1159 - 343);

  // ---------- Bausteine: je Eckpunkt Position 3, Normale 3, Farbe 4, Bereichsnummer 1 ----------
  const idOf = key => FP_AREAS.findIndex(a => a.id === key) + 1;
  // ebene Fläche; die Normale zeigt vom Punkt „from“ weg
  function push(out, pts, col, id, from) {
    let n = unit(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
    if (dot(n, sub(pts[0], from)) < 0) n = n.map(a => -a);
    for (let i = 1; i < pts.length - 1; i++) for (const p of [pts[0], pts[i], pts[i + 1]]) out.push(...p, ...n, col[0], col[1], col[2], col[3] ?? 1, id);
  }
  function block(out, base, y0, y1, col, id = 0, top = col) {
    const mid = w(centre(base), (y0 + y1) / 2);
    base.forEach((p, i) => { const q = base[(i + 1) % base.length]; push(out, [w(p, y0), w(q, y0), w(q, y1), w(p, y1)], col, id, mid); });
    push(out, base.map(p => w(p, y1)), top, id, mid);
  }
  // Rechteck um einen Bildpunkt, Länge und Breite in Metern
  const rect = ([x, y], ang, len, wid) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) =>
    [x + a * len * Math.cos(ang) - b * wid * Math.sin(ang), y + a * len * Math.sin(ang) + b * wid * Math.cos(ang)]);
  // Haus mit Satteldach; Ecke 0→1 und 3→2 sind die Traufseiten. Ohne Wandhöhe wird daraus ein Zelt.
  function house(out, q, h, rise, wall, roof, id = 0) {
    const mid = w(centre(q), h / 2), m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], tent = h < .2;
    if (!tent) block(out, q, 0, h, wall, id);
    for (const [a, b] of [[q[0], q[3]], [q[1], q[2]]]) push(out, [w(a, h), w(b, h), w(m(a, b), h + rise)], wall, id, mid);
    const o = tent ? q : grow(q, 1.05), e = tent ? h : h - rise * .05, r0 = m(o[0], o[3]), r1 = m(o[1], o[2]);
    for (const [a, b] of [[o[0], o[1]], [o[3], o[2]]]) for (const d of tent ? [0] : [0, .35])
      push(out, [w(a, e + d), w(b, e + d), w(r1, h + rise + d), w(r0, h + rise + d)], roof, id, mid);
  }
  // Fläche an einer Wand (Tor, Fenster): t0–t1 = Anteil der Wandlänge
  function panel(out, a, b, t0, t1, y0, y1, col, id, body) {
    const c = centre(body), at = t => {
      const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], d = [p[0] - c[0], p[1] - c[1]], l = Math.hypot(...d);
      return [p[0] + d[0] / l * .5, p[1] + d[1] / l * .5];
    };
    const p = at(t0), q = at(t1);
    push(out, [w(p, y0), w(q, y0), w(q, y1), w(p, y1)], col, id, w(c, y0));
  }
  function glider(out, p, ang, id) {
    const white = rgb('#f7f9fb'), at = d => [p[0] + Math.cos(ang) * d * 2, p[1] + Math.sin(ang) * d * 2];
    block(out, rect(at(1), ang, 3.6, .8), .5, 1.4, white, id);
    block(out, rect(at(2.2), ang, 1.3, .6), 1.4, 1.75, rgb('#27435c'), id);
    block(out, rect(at(-3.2), ang, 5, .35), .8, 1.2, white, id);
    block(out, rect(at(.8), ang, .95, 16), 1.35, 1.5, white, id);
    block(out, rect(at(-5.3), ang, .9, .15), 1, 2.4, white, id);
    block(out, rect(at(-5.4), ang, .6, 3), 2.35, 2.45, white, id);
  }
  // Fahrzeug aus Quadern [längs, quer, Länge, Breite, unten, oben, Farbe] in Metern, vergrößert, damit man es von oben erkennt
  function vehicle(out, areaId, ang, parts) {
    const k = 1.8, a = FP_AREAS.find(x => x.id === areaId), c = Math.cos(ang), s = Math.sin(ang);
    for (const [l, q, len, wid, y0, y1, col] of parts)
      block(out, rect([a.at[0] + (l * c - q * s) * 2 * k, a.at[1] + (l * s + q * c) * 2 * k], ang, len * k, wid * k), y0 * k, y1 * k, rgb(col), idOf(areaId));
  }
  function zone(out, a) {
    const p = a.straight ? a.poly : smooth(a.poly), c = centre(p), id = idOf(a.id), col = rgb(a.color), y = a.arrow ? .8 : a.straight ? .45 : .6, below = w(c, -9);
    p.forEach((q, i) => {
      const r = p[(i + 1) % p.length];
      push(out, [w(c, y), w(q, y), w(r, y)], [...col, a.straight && !a.arrow ? .16 : .34], id, below);
      const d = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1, n = [(r[1] - q[1]) / d * 1.5, -(r[0] - q[0]) / d * 1.5];
      const s = (e, k) => w([e[0] + n[0] * k, e[1] + n[1] * k], y + .1);
      push(out, [s(q, 1), s(r, 1), s(r, -1), s(q, -1)], [...col, .92], id, below);
    });
    if (!a.arrow) return;
    const dx = Math.cos(RUNWAY_DIR) * a.arrow, dy = Math.sin(RUNWAY_DIR) * a.arrow;
    const at = (along, side) => w([c[0] + dx * along - dy * side, c[1] + dy * along + dx * side], y + .15);
    push(out, [at(-38, -5), at(12, -5), at(12, 5), at(-38, 5)], [1, 1, 1, .95], id, below);
    push(out, [at(12, -15), at(40, 0), at(12, 15)], [1, 1, 1, .95], id, below);
  }

  function buildOutside() {
    const solid = [], flat = [], roofs = [];
    FP_AREAS.filter(a => a.poly).forEach(a => zone(flat, a));
    const glass = rgb('#33485c'), door = rgb('#5d6873');
    let id = idOf('halle-oben');
    house(solid, UPPER, 5.5, 3, rgb('#d9dde0'), rgb('#aeb9c4'), id);
    panel(solid, UPPER[1], UPPER[2], .12, .88, 0, 4.6, door, id, UPPER);
    for (let i = 0; i < 5; i++) panel(solid, UPPER[3], UPPER[2], .08 + i * .18, .18 + i * .18, 2, 3.4, glass, id, UPPER);
    house(solid, HUT, 3.2, 2.6, rgb('#8d7058'), rgb('#6b5344')); // Gebäude zwischen den Hallen, nur Kulisse
    panel(solid, HUT[2], HUT[3], .3, .7, 0, 2.4, rgb('#4d3a2d'), 0, HUT);
    id = idOf('halle-unten-gebaeude');
    house(roofs, HALL, 4, 2.6, rgb('#e6ddcd'), rgb('#b0533b'), id);
    panel(roofs, HALL[0], HALL[3], .2, .8, 0, 3.2, rgb('#6f5b4a'), id, HALL);
    for (const [a, b] of [[HALL[3], HALL[2]], [HALL[0], HALL[1]]])
      for (let i = 0; i < 6; i++) panel(roofs, a, b, .07 + i * .155, .15 + i * .155, 1.3, 2.7, glass, id, HALL);
    for (const [a, b, c, d, h, roof] of FARM) {
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]) > Math.hypot(c[0] - b[0], c[1] - b[1]);
      house(solid, long ? [a, b, c, d] : [b, c, d, a], h, 2.6, rgb('#dcd5c8'), rgb(roof));
    }
    // Anhänger, Flugzeuge, Zelte und Wohnwagen
    const trailer = (p, zid) => { block(solid, rect(p, .82, 8.4, 1.7), .5, 1.9, rgb('#f2f4f5'), zid); block(solid, rect(p, .82, 1, 2), 0, .7, rgb('#2b2f33'), zid); };
    for (const p of [[663,1034],[671,1029],[679,1024],[703,1006],[717,996],[725,990],[733,984],[741,978]]) trailer(p, idOf('anhaenger-oben'));
    for (const p of [[925,806],[943,793],[961,780],[1004,752],[1019,741]]) trailer(p, idOf('anhaenger-wald'));
    for (const p of [[1160,395],[1200,366],[1240,335],[1280,302]]) glider(solid, p, RUNWAY_DIR + 2.6, idOf('winde'));
    for (const p of [[1290,498],[1328,448]]) glider(solid, p, RUNWAY_DIR + 2.6, idOf('fschlepp-ost'));
    for (const p of [[405,1202],[462,1172],[520,1137]]) glider(solid, p, RUNWAY_DIR + .5, idOf('fschlepp-west'));
    const tents = ['#e8833a', '#3f7fbf', '#d9c04a', '#5a9a58', '#c9504a', '#4a6fa5'];
    const camp = (pts, zid) => pts.forEach((p, i) => {
      if (i % 4 !== 3) return house(solid, rect(p, i * 1.3, 4.6, 3.4), .1, 2, rgb(tents[i % 6]), rgb(tents[i % 6]), zid);
      block(solid, rect(p, .6 + i, 6, 2.3), .5, 2.7, rgb('#f4f1ea'), zid);
      block(solid, rect(p, .6 + i, 6.06, 2.36), 1.5, 2.1, rgb('#44586b'), zid);
    });
    camp([[688,1112],[668,1128],[694,1136],[660,1152],[682,1158],[664,1178],[655,1202]], idOf('camping-oben'));
    camp([[900,1003],[922,998],[948,1004],[930,1024],[902,1030],[955,1030],[925,1048]], idOf('camping-unten'));
    const tyre = '#23272b', pane = '#2c3e50', wheels = (x, wid) => [-x, x].map(l => [l, 0, .65, wid, 0, .62, tyre]);
    vehicle(solid, 'seilwinde', RUNWAY_DIR, [...wheels(2.1, 2.5), [0, 0, 6.6, 2.3, .6, 1, '#3b4147'], [-2.3, 0, 1.8, 2.3, 1, 2.2, '#d8a21b'], [-2.3, 0, 1.84, 2.34, 1.7, 2.3, pane], [-2.3, 0, 1.8, 2.3, 2.3, 2.6, '#d8a21b'],
      [.2, -.6, 1.7, .8, 1, 2.5, '#aeb6bd'], [.2, .6, 1.7, .8, 1, 2.5, '#aeb6bd'], [2.6, 0, .5, 2, 1, 1.9, '#c0392b']]);
    vehicle(solid, 'flugleitung', -1.03, [...wheels(1.35, 1.85), [0, 0, 4.5, 1.75, .4, 1.2, '#f0701a'], [0, 0, 4.35, 1.7, 1.2, 1.7, pane], [0, 0, 4.4, 1.72, 1.7, 1.95, '#fbf7ef'],
      [-1.9, .6, .1, .1, 1.95, 4.4, '#e6e9ec'], [-1.4, .6, 1, .08, 3.7, 4.4, '#f0701a']]);
    vehicle(solid, 'seilrueckholer', -.84, [...wheels(1.25, 1.8), [0, 0, 4.1, 1.7, .35, .95, '#f2c81e'], [-.2, 0, 2.2, 1.55, .95, 1.4, pane], [-.2, 0, 2.1, 1.5, 1.4, 1.55, '#f2c81e'], [-.2, 0, .35, .35, 1.55, 1.85, '#ff6a00']]);
    return { solid, flat, roofs };
  }

  function buildInside() {
    const o = [], wall = rgb('#f1ece2');
    const at = (u, v, len, wid, y0, y1, col, id) => block(o, rect(hall(u, v), HALL_DIR, len, wid), y0, y1, rgb(col), id);
    const seg = (u0, v0, u1, v1, h = 2.6) => {
      const a = hall(u0, v0), b = hall(u1, v1), d = [b[0] - a[0], b[1] - a[1]];
      block(o, rect([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], Math.atan2(d[1], d[0]), Math.hypot(...d) / 2 + .24, .24), 0, h, wall, 0, rgb('#6d655a'));
    };
    for (const a of FP_AREAS.filter(x => x.room)) {
      const [u0, v0, u1, v1] = a.room;
      block(o, [hall(u0, v0), hall(u1, v0), hall(u1, v1), hall(u0, v1)], 0, { leinwand: .3, bar: .26 }[a.id] || .25, rgb(a.color), idOf(a.id));
    }
    // Außenwände (zur Kamera hin niedriger) und Zwischenwände mit Türen
    seg(0, 0, 1, 0); seg(1, 0, 1, 1); seg(0, 0, 0, .2); seg(0, .42, 0, 1); seg(0, 1, 1, 1, 1);
    seg(0, .62, .4, .62, 1.7); seg(.47, .62, .59, .62, 1.7); seg(.65, .62, .78, .62, 1.7); seg(.84, .62, 1, .62, 1.7);
    seg(.55, .62, .55, 1, 1.7); seg(.74, .62, .74, 1, 1.7);
    // Einrichtung
    let id = idOf('halle-unten');
    for (const u of [.09, .19, .29, .39, .49]) for (const v of [.14, .32, .5]) { // Biertischgarnituren: 2,2 m, grüne Beine
      at(u, v, 2.2, .6, .97, 1.03, '#d9954a', id);
      for (const d of [-.052, .052]) at(u, v + d, 2.2, .27, .68, .74, '#cf8b42', id);
      for (const e of [-.026, .026]) { at(u + e, v, .08, .5, .25, .97, '#3d6b4c', id); for (const d of [-.052, .052]) at(u + e, v + d, .08, .2, .25, .68, '#3d6b4c', id); }
    }
    id = idOf('bar'); at(.71, .09, 3.4, .5, .25, 1.25, '#b58e61', id); at(.71, .09, 3.6, .62, 1.25, 1.32, '#a67f54', id);
    id = idOf('leinwand'); at(.984, .31, .12, 4.4, .8, 3.3, '#23272d', id); at(.98, .31, .12, 4.1, .95, 3.15, '#ffffff', id);
    id = idOf('casino'); at(.36, .81, 3.4, .8, .25, 1.05, '#f0e3cd', id);
    for (const u of [.08, .19]) { at(u, .81, 1.4, 1.4, .85, .95, '#e8d3ae', id); at(u, .81, .25, .25, .25, .85, '#8a6b48', id); }
    id = idOf('kueche'); at(.645, .94, 5, .7, .25, 1.15, '#eef1f0', id); at(.6, .94, .8, .6, 1.15, 1.2, '#33383d', id);
    id = idOf('wc'); for (const u of [.8, .87, .94]) { at(u, .92, .5, .7, .25, .75, '#ffffff', id); seg(u + .035, .84, u + .035, 1, 1.5); }
    return o;
  }

  // Bäume: Rotationskörper; Krone rund (Laub) oder spitz (Nadel)
  function lathe(profile) {
    const o = [], n = 7, pt = ([r, y], k) => [r * Math.cos(k / n * 6.2832), y, r * Math.sin(k / n * 6.2832)];
    for (let i = 0; i < profile.length - 1; i++) for (let k = 0; k < n; k++)
      for (const [j, d] of [[i, 0], [i, 1], [i + 1, 1], [i, 0], [i + 1, 1], [i + 1, 0]]) {
        const p = pt(profile[j], k + d), shade = .62 + p[1] * .45;
        o.push(...p, ...unit([p[0], (p[1] - .45) * .9, p[2]]), shade, shade, shade, 1, 0);
      }
    return o;
  }
  // span = Kantenlänge des Bildes in Metern, step = Abstand der Bäume in 2 m, from/to = Bereich um die Mitte in Metern
  function findTrees(img, span, step, from, to, kinds) {
    const S = span / 2, c = document.createElement('canvas');
    c.width = c.height = S;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, S, S);
    const d = x.getImageData(0, 0, S, S).data, first = Math.max(4, (S - to) / 2 | 0), last = Math.min(S - 4, (S + to) / 2 | 0);
    const keep = [...FP_AREAS.filter(a => a.poly).map(a => a.poly), ...[HALL, UPPER, HUT].map(b => grow(b, 1.35)), ...FARM.map(f => grow(f.slice(0, 4), 1.25))];
    let seed = 7;
    const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; // fester Zufall, damit der Wald immer gleich aussieht
    for (let j = first; j < last; j += step) for (let i = first; i < last; i += step) {
      if (Math.max(Math.abs(i - S / 2), Math.abs(j - S / 2)) * 2 < from) continue;
      let m = 0, q = 0, r = 0, g = 0, b = 0;
      for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) {
        const k = ((j + dj) * S + i + di) * 4, l = d[k] * .3 + d[k + 1] * .59 + d[k + 2] * .11;
        m += l; q += l * l; r += d[k]; g += d[k + 1]; b += d[k + 2];
      }
      m /= 49;
      const dev = Math.sqrt(Math.max(0, q / 49 - m * m));
      if (m > 84 || dev < 8 || m + dev * 1.2 > 118) continue;
      const p = [i, j].map(v => 800 + (v - S / 2 + (rnd() - .5) * step * .8) * 4);
      if (keep.some(k => inPoly(p, k))) continue;
      const pos = w(p), conifer = rnd() < (g - r < 49 * 17 ? .55 : .12), k = (conifer ? 1.5 : 1.75) * (.88 + rnd() * .24) / 255 / 49;
      kinds[+conifer].push(pos[0], -.5, pos[2], (conifer ? 8 : 6) + step + rnd() * 5, r * k, g * k, b * k);
    }
  }

  // ---------- WebGL ----------
  const VS = `#version 300 es
  layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec4 aCol; layout(location=3) in float aId;
  layout(location=4) in vec4 iPos; layout(location=5) in vec3 iCol;
  uniform mat4 uVP, uSun; uniform highp vec3 uHide;
  out vec3 vNor, vPos; out vec4 vCol, vSh; flat out float vId;
  void main() {
    // Bäume vor der geöffneten Halle ausblenden
    float s = uHide.z > 0. && distance(iPos.xz, uHide.xy) < uHide.z && iPos.w != 1. ? 0. : iPos.w;
    vPos = aPos * s + iPos.xyz; vNor = aNor; vCol = vec4(aCol.rgb * iCol, aCol.a); vId = aId;
    vSh = uSun * vec4(vPos, 1.); gl_Position = uVP * vec4(vPos, 1.);
  }`;
  const FS = `#version 300 es
  precision highp float; precision highp sampler2DShadow;
  in vec3 vNor, vPos; in vec4 vCol, vSh; flat in float vId;
  uniform sampler2D uTex, uFar; uniform sampler2DShadow uShadow; uniform vec3 uLight; uniform highp vec3 uHide; uniform int uMode; out vec4 o;
  void main() {
    if (uMode == 1) { o = vec4(max(vId, 0.) / 255., 0., 0., 1.); return; }
    if (uMode == 2) { o = vec4(1.); return; }
    vec3 n = normalize(vNor), c = vSh.xyz * .5 + .5;
    float lit = 0., d = max(dot(n, uLight), 0.);
    c.z -= (.0008 + .0022 * (1. - d)) * (uHide.z > 0. ? .12 : 1.);
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) lit += texture(uShadow, vec3(c.xy + vec2(x, y) / 2048., c.z));
    lit = mix(1., lit / 9., smoothstep(.5, .44, max(abs(c.x - .5), abs(c.y - .5)))); // außerhalb der Schattenkarte: Sonne
    float haze = smoothstep(750., 1900., length(vPos.xz)); // Dunst: das Bild wird durchsichtig, dahinter liegt der Himmel
    if (vId < 0.) {
      vec3 near = texture(uTex, vPos.xz / 800. + .5).rgb, far = texture(uFar, vPos.xz / 4000. + .5).rgb;
      vec3 g = pow(mix(near, far, smoothstep(350., 398., max(abs(vPos.x), abs(vPos.z)))), vec3(.92));
      if (uHide.z > 0.) g = mix(vec3(dot(g, vec3(.33))), g, .35) * .3 + vec3(.36, .39, .42); // Umgebung der offenen Halle zurücknehmen
      o = vec4(g * mix(vec3(.6, .66, .76), vec3(1.1, 1.08, 1.02), lit), 1.) * (1. - haze); return;
    }
    if (vCol.a < .99) { o = vCol; return; } // nicht 1.0: Rundung beim Interpolieren
    vec3 amb = mix(vec3(.4, .38, .34), vec3(.56, .62, .72), n.y * .5 + .5);
    o = vec4(vCol.rgb * (amb + vec3(.62, .58, .5) * d * lit), 1.) * (1. - haze);
  }`;
  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(t);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'Grafik nicht verfügbar');
    }
    gl.linkProgram(p); gl.useProgram(p);
    const loc = {};
    return name => loc[name] ??= gl.getUniformLocation(p, name);
  }
  function mesh(data, inst) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = arr => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); };
    const attr = (i, n, stride, off, div = 0) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, off * 4); gl.vertexAttribDivisor(i, div); };
    buf(data); attr(0, 3, 11, 0); attr(1, 3, 11, 3); attr(2, 4, 11, 6); attr(3, 1, 11, 10);
    if (inst) { buf(inst); attr(4, 4, 7, 0, 1); attr(5, 3, 7, 4, 1); }
    return { vao, n: data.length / 11, inst: inst ? inst.length / 7 : 0 };
  }
  function drawMesh(m) {
    gl.bindVertexArray(m.vao);
    if (m.inst) return gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, m.inst);
    gl.vertexAttrib4f(4, 0, 0, 0, 1); gl.vertexAttrib3f(5, 1, 1, 1);
    gl.drawArrays(gl.TRIANGLES, 0, m.n);
  }

  async function init() {
    canvas = document.createElement('canvas');
    canvas.className = 'fp-canvas';
    canvas.setAttribute('aria-hidden', 'true'); // per Tastatur bedient man die Beschriftungen und die Liste
    gl = canvas.getContext('webgl2', { antialias: true });
    if (!gl) throw new Error('WebGL2 fehlt');
    canvas.addEventListener('webglcontextlost', () => { ready = null; }); // beim nächsten Öffnen neu aufbauen
    const [img, around] = await Promise.all(['flugplatz.jpg', 'umgebung.jpg'].map(async src => { const i = new Image(); i.src = src; await i.decode(); return i; }));
    prog = program(VS, FS);
    const { solid, flat, roofs } = buildOutside(), g = [];
    push(g, [[-2000, 0, -2000], [2000, 0, -2000], [2000, 0, 2000], [-2000, 0, 2000]], [1, 1, 1], -1, [0, -9, 0]);
    ground = mesh(g);
    meshes = { solid: mesh(solid), flat: mesh(flat), roofs: mesh(roofs), inside: mesh(buildInside()) };
    const [leafy, conifers] = [[], []];
    findTrees(img, 800, 3, 0, 784, [leafy, conifers]);
    findTrees(around, 4000, 5, 392, 2200, [leafy, conifers]);
    trees = [mesh(lathe([[.12, 0], [.36, .2], [.44, .5], [.3, .84], [0, 1]]), leafy), mesh(lathe([[.08, 0], [.32, .16], [.2, .55], [0, 1.15]]), conifers)];
    // Luftbild
    const T = gl.TEXTURE_2D;
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    for (const [unit, pic] of [[gl.TEXTURE0, img], [gl.TEXTURE2, around]]) {
      gl.activeTexture(unit); gl.bindTexture(T, gl.createTexture());
      gl.texImage2D(T, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic); gl.generateMipmap(T);
      gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(T, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (aniso) gl.texParameteri(T, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    }
    // Schattenkarte
    shadowTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(T, shadowTex);
    gl.texStorage2D(T, 1, gl.DEPTH_COMPONENT24, 2048, 2048);
    gl.texParameteri(T, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(T, f, gl.NEAREST);
    shadow = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadow);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, T, shadowTex, 0);
    // 1 × 1 Pixel zum Erkennen, welcher Bereich angeklickt wurde
    pickFb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, pickFb);
    for (const [fmt, att] of [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) {
      const rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, fmt, 1, 1);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, att, gl.RENDERBUFFER, rb);
    }
    gl.uniform1i(prog('uTex'), 0); gl.uniform1i(prog('uShadow'), 1); gl.uniform1i(prog('uFar'), 2); gl.uniform3f(prog('uLight'), ...SUN);
    shadowDirty = true;
    bindInput();
  }

  // ---------- Zeichnen ----------
  function sunMatrix() {
    const [r, c] = inside ? [45, HALL_MID] : [575, [0, 0, 0]];
    return mul(ortho(r, 1, 1500), lookAt([c[0] + SUN[0] * 700, SUN[1] * 700, c[2] + SUN[2] * 700], c));
  }
  function viewMatrix() {
    const c = Math.cos(cam.pitch) * cam.dist;
    const eye = [cam.x + Math.sin(cam.yaw) * c, Math.sin(cam.pitch) * cam.dist, cam.z + Math.cos(cam.yaw) * c];
    return mul(perspective(.62, canvas.width / canvas.height, 4, 4500), lookAt(eye, [cam.x, 0, cam.z]));
  }
  // mode: 0 = Bild, 1 = Bereichsnummern, 2 = Schattenkarte
  function scene(mode, vp) {
    const sun = sunMatrix();
    gl.uniform1i(prog('uMode'), mode);
    gl.uniformMatrix4fv(prog('uVP'), false, vp || sun); gl.uniformMatrix4fv(prog('uSun'), false, sun);
    gl.uniform3f(prog('uHide'), HALL_MID[0], HALL_MID[2], inside ? 42 : 0);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    drawMesh(ground); drawMesh(meshes.solid); drawMesh(inside ? meshes.inside : meshes.roofs);
    if (mode !== 1) trees.forEach(drawMesh); // Klicks gehen durch die Bäume hindurch
    if (mode === 2 || inside) return;
    if (mode === 0) { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
    drawMesh(meshes.flat);
  }
  const invalidate = () => { frame ||= requestAnimationFrame(draw); };
  function draw() {
    frame = 0;
    if (!host?.isConnected || !canvas.clientWidth || gl.isContextLost()) return;
    const dpr = Math.min(devicePixelRatio || 1, 2), W = Math.round(canvas.clientWidth * dpr), H = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    if (shadowDirty) {
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); // nicht gleichzeitig lesen und schreiben
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadow); gl.viewport(0, 0, 2048, 2048); gl.clear(gl.DEPTH_BUFFER_BIT);
      scene(2);
      gl.bindTexture(gl.TEXTURE_2D, shadowTex);
      shadowDirty = false;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const vp = viewMatrix();
    scene(0, vp);
    const shown = [];
    for (const el of host.querySelectorAll('.fp-label')) {
      const a = FP_AREAS.find(x => x.id === el.dataset.area);
      let q = null;
      if (!!a.room === inside) {
        const p = a.room ? w(hall((a.room[0] + a.room[2]) / 2, (a.room[1] + a.room[3]) / 2), 2.2) : w(a.at, a.up || 3);
        q = [0, 1, 3].map(r => vp[r] * p[0] + vp[4 + r] * p[1] + vp[8 + r] * p[2] + vp[12 + r]);
      }
      el.hidden = !q || q[2] <= 0 || Math.abs(q[0]) > q[2] || Math.abs(q[1]) > q[2];
      if (!el.hidden) shown.push({ el, x: (q[0] / q[2] + 1) / 2 * canvas.clientWidth, y: (1 - q[1] / q[2]) / 2 * canvas.clientHeight });
    }
    // Schilder von vorne nach hinten setzen; wer ein anderes verdecken würde, rückt mit seinem Stiel nach oben
    const placed = [];
    for (const l of shown.sort((a, b) => b.y - a.y)) {
      const W2 = l.el.offsetWidth / 2 + 3, H2 = l.el.offsetHeight + 5;
      let top = l.y - 12;
      for (const p of [...placed].sort((a, b) => b.top - a.top)) if (Math.abs(p.x - l.x) < p.W2 + W2 && top > p.top - p.H2 && top - H2 < p.top) top = p.top - p.H2;
      placed.push({ x: l.x, top, W2, H2 });
      l.el.style.setProperty('--stem', `${(l.y - top).toFixed(1)}px`);
      l.el.style.transform = `translate(${l.x.toFixed(1)}px,${top.toFixed(1)}px) translate(-50%,-100%)`;
    }
  }
  function pick(x, y) {
    const r = canvas.getBoundingClientRect(), k = canvas.width / r.width;
    gl.bindFramebuffer(gl.FRAMEBUFFER, pickFb);
    gl.viewport(-Math.floor((x - r.left) * k), -Math.floor((r.bottom - y) * k), canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    scene(1, viewMatrix());
    const px = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    invalidate();
    return FP_AREAS[px[0] - 1] || null;
  }

  // ---------- Bedienung: ziehen = drehen, zwei Finger / rechte Maustaste = verschieben, Rad / Finger = Zoom ----------
  function limit() {
    cam.pitch = Math.min(1.5, Math.max(.2, cam.pitch));
    cam.dist = Math.min(inside ? 130 : 1100, Math.max(inside ? 22 : 60, cam.dist));
    cam.x = Math.min(380, Math.max(-800, cam.x)); cam.z = Math.min(680, Math.max(-380, cam.z)); // im Südwesten weiter: bis zur Winde
    invalidate();
  }
  function pan(dx, dy) {
    const k = cam.dist * .64 / canvas.clientHeight, s = Math.sin(cam.yaw), c = Math.cos(cam.yaw);
    cam.x -= (dx * c + dy * s) * k; cam.z -= (dy * c - dx * s) * k;
  }
  // laufenden Kameraflug sofort beenden (am Ziel, nicht mittendrin)
  function land() { flight++; if (goal) Object.assign(cam, goal); goal = null; }
  function zoom(f) { land(); cam.dist *= f; limit(); }
  function bindInput() {
    const ptr = new Map();
    let moved = 0;
    canvas.addEventListener('pointerdown', ev => {
      land();
      canvas.setPointerCapture(ev.pointerId);
      if (!ptr.size) moved = 0;
      ptr.set(ev.pointerId, [ev.clientX, ev.clientY]);
    });
    canvas.addEventListener('pointermove', ev => {
      const old = ptr.get(ev.pointerId);
      if (!old) return;
      const now = [ev.clientX, ev.clientY], dx = now[0] - old[0], dy = now[1] - old[1];
      moved += Math.abs(dx) + Math.abs(dy);
      if (ptr.size > 1) {
        const other = [...ptr].find(([id]) => id !== ev.pointerId)[1], dist = p => Math.hypot(p[0] - other[0], p[1] - other[1]) || 1;
        cam.dist *= dist(old) / dist(now);
        pan(dx / 2, dy / 2);
      } else if (ev.buttons & 2 || ev.shiftKey) pan(dx, dy);
      else { cam.yaw -= dx * .006; cam.pitch += dy * .005; }
      ptr.set(ev.pointerId, now);
      limit();
    });
    canvas.addEventListener('pointerup', ev => {
      const single = ptr.size === 1;
      ptr.delete(ev.pointerId);
      if (!single || moved >= 8 || ev.button !== 0) return;
      const a = pick(ev.clientX, ev.clientY);
      if (a) onPick?.(a);
    });
    canvas.addEventListener('pointercancel', ev => ptr.delete(ev.pointerId));
    canvas.addEventListener('contextmenu', ev => ev.preventDefault());
    canvas.addEventListener('wheel', ev => { ev.preventDefault(); zoom(Math.exp(Math.max(-60, Math.min(60, ev.deltaY)) * .003)); }, { passive: false });
    new ResizeObserver(invalidate).observe(canvas);
  }
  const aspect = () => (canvas.clientWidth || 1) / (canvas.clientHeight || 1);
  // im Hochformat (Handy) längs der Bahn schauen, sonst quer dazu
  const homeView = () => aspect() < 1 ? { ...HOME, yaw: -.85, pitch: .92, dist: 540 / aspect() } : { ...HOME, dist: HOME.dist * Math.max(1, 2.1 / aspect()) };
  function fly(to) {
    const from = { ...cam }, run = ++flight, t0 = performance.now();
    goal = to;
    from.yaw = to.yaw + Math.atan2(Math.sin(from.yaw - to.yaw), Math.cos(from.yaw - to.yaw)); // kürzester Weg
    const step = now => {
      if (run !== flight) return;
      const t = reduced.matches || document.hidden ? 1 : Math.min(1, Math.max(0, (now - t0) / 800)), e = t * t * (3 - 2 * t);
      for (const k in to) cam[k] = from[k] + (to[k] - from[k]) * e;
      invalidate();
      if (t < 1) requestAnimationFrame(step); else goal = null;
    };
    step(t0);
  }
  function setInside(v) {
    if (!canvas) return;
    inside = v;
    shadowDirty = true;
    fly(v ? { x: HALL_MID[0], z: HALL_MID[2] + 1, yaw: -HALL_DIR, pitch: .95, dist: 42 * Math.max(1, 1.5 / aspect()) } : homeView());
  }

  // Modell in ein Element einsetzen; Kamera und Zustand bleiben beim Neuzeichnen der Seite erhalten
  async function mount(el, pickFn) {
    onPick = pickFn;
    const first = !ready;
    ready ||= init().catch(e => { ready = null; throw e; });
    await ready;
    if (!el.isConnected) return;
    host = el;
    el.prepend(canvas);
    if (first) Object.assign(cam, homeView());
    invalidate();
  }
  return { mount, zoom, setInside, isInside: () => inside };
})();
