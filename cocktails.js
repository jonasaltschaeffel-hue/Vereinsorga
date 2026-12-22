// Getränke, Cocktails & Essen: Übersicht, Rezeptseite, druckbare Getränkekarte,
// Übernahme in die Getränkevergabe. Rechte: „cocktails“ (ansehen), „cocktails_bearbeiten“.
//
// cocktail {name, alcoholic, price, glass, colors [oben, unten], garnish, food (Essen), plain (normales Getränk ohne Rezept),
//           ingredients [{amount, item}], steps (eine Zeile = ein Schritt), note, photo (Data-URL), order}

const CT_GLASSES = { highball: 'Longdrinkglas', hurricane: 'Hurricane-Glas', cocktail: 'Cocktailschale', tumbler: 'Tumbler', tasse: 'Glastasse', krug: 'Bierkrug', flasche: 'Flasche', shot: 'Schnapsglas' };
const ctKind = c => c.food ? 'food' : c.plain ? 'drink' : c.cat === 'longdrink' || c.cat === 'shot' ? c.cat : 'cocktail';
const CT_KINDS = [['drink', '🥤 Getränke'], ['cocktail', '🍹 Cocktails'], ['longdrink', '🥃 Longdrinks'], ['shot', '🔥 Shots'], ['food', '🍽️ Essen']];
const CT_GARNISH = { lime: 'Limette', orange: 'Orange', pineapple: 'Ananas', mint: 'Minze', cherry: 'Kirsche', none: 'keine' };
const ctState = { filter: 'all', query: '' };
const canEditCt = () => Auth.can('cocktails_bearbeiten');

// 6 bekannte Testcocktails (feste IDs, damit mehrere Geräte keine Doppel anlegen)
const CT_SAMPLES = [
  { id: 'ct-mojito', name: 'Mojito', alcoholic: true, price: 5, glass: 'highball', colors: ['#eaf7e3', '#bfe3a8'], garnish: 'mint',
    ingredients: [['4 cl', 'weißer Rum'], ['½', 'Limette (geviertelt)'], ['2 TL', 'brauner Rohrzucker'], ['8–10', 'Minzblätter'], ['', 'Sodawasser zum Auffüllen'], ['', 'Crushed Ice']],
    steps: 'Limettenviertel mit dem Zucker im Glas andrücken.\nMinzblätter dazugeben und nur leicht andrücken.\nGlas mit Crushed Ice füllen und den Rum darübergießen.\nMit Sodawasser auffüllen und kurz umrühren.\nMit einem Minzzweig garnieren.' },
  { id: 'ct-pina-colada', name: 'Piña Colada', alcoholic: true, price: 5.5, glass: 'hurricane', colors: ['#fff8e6', '#f6e3b0'], garnish: 'pineapple',
    ingredients: [['4 cl', 'weißer Rum'], ['8 cl', 'Ananassaft'], ['4 cl', 'Kokoscreme (Cream of Coconut)'], ['2 cl', 'Sahne'], ['', 'Eiswürfel']],
    steps: 'Alle Zutaten mit Eis in einen Shaker geben.\nKräftig etwa 15 Sekunden schütteln.\nAuf frisches Eis ins Glas abseihen.\nMit einem Ananasstück garnieren.' },
  { id: 'ct-tequila-sunrise', name: 'Tequila Sunrise', alcoholic: true, price: 5, glass: 'highball', colors: ['#ffb547', '#e2403a'], garnish: 'orange',
    ingredients: [['4 cl', 'Tequila'], ['12 cl', 'Orangensaft'], ['2 cl', 'Grenadinesirup'], ['', 'Eiswürfel']],
    steps: 'Glas mit Eiswürfeln füllen.\nTequila und Orangensaft hineingeben und umrühren.\nGrenadine langsam am Glasrand einlaufen lassen – sie sinkt nach unten und ergibt den „Sonnenaufgang“.\nMit einer Orangenscheibe garnieren.' },
  { id: 'ct-ipanema', name: 'Ipanema', alcoholic: false, price: 3.5, glass: 'tumbler', colors: ['#f7f3d0', '#d9d98a'], garnish: 'lime',
    ingredients: [['½', 'Limette (geviertelt)'], ['2 TL', 'brauner Rohrzucker'], ['4 cl', 'Maracujasaft'], ['', 'Ginger Ale zum Auffüllen'], ['', 'Crushed Ice']],
    steps: 'Limettenviertel mit dem Zucker im Glas andrücken.\nGlas mit Crushed Ice füllen.\nMaracujasaft dazugeben.\nMit Ginger Ale auffüllen und umrühren.' },
  { id: 'ct-virgin-colada', name: 'Virgin Colada', alcoholic: false, price: 3.5, glass: 'hurricane', colors: ['#fffdf3', '#f3e6bd'], garnish: 'cherry',
    ingredients: [['12 cl', 'Ananassaft'], ['4 cl', 'Kokoscreme (Cream of Coconut)'], ['2 cl', 'Sahne'], ['', 'Eiswürfel']],
    steps: 'Alle Zutaten mit Eis in einen Shaker geben.\nKräftig schütteln.\nAuf frisches Eis ins Glas abseihen.\nMit einer Cocktailkirsche garnieren.' },
  { id: 'ct-florida', name: 'Florida', alcoholic: false, price: 3, glass: 'highball', colors: ['#ffd27a', '#ff9e4a'], garnish: 'orange',
    ingredients: [['6 cl', 'Orangensaft'], ['4 cl', 'Grapefruitsaft'], ['2 cl', 'Zitronensaft'], ['1 cl', 'Zuckersirup'], ['', 'Sodawasser zum Auffüllen'], ['', 'Eiswürfel']],
    steps: 'Säfte und Zuckersirup mit Eis im Shaker kurz schütteln.\nIn ein Glas mit Eis abseihen.\nMit Sodawasser auffüllen.\nMit einer Orangenscheibe garnieren.' },
];

// Normale Getränke in Flaschen (feste IDs; werden einmal angelegt, gelöschte kommen nicht wieder)
const DR_SAMPLES = [
  { id: 'dr-wasser', name: 'Wasser', glass: 'flasche', colors: ['#eef8ff', '#cfe9fb'] },
  { id: 'dr-limo-gelb', name: 'Gelbe Limo', glass: 'flasche', colors: ['#fff59d', '#ffd54f'] },
  { id: 'dr-limo-weiss', name: 'Weiße Limo', glass: 'flasche', colors: ['#fbfdf4', '#e6efd6'] },
  { id: 'dr-apfelschorle', name: 'Apfelschorle', glass: 'flasche', colors: ['#ffe9a8', '#f2bb4a'] },
  { id: 'dr-spezi', name: 'Spezi', glass: 'flasche', colors: ['#b5683a', '#5a2d14'] },
  { id: 'dr-bier', name: 'Bier', alcoholic: true, glass: 'flasche', colors: ['#f7c04a', '#d9870f'] },
];

// Weitere empfohlene Cocktails (feste IDs; werden einmal angelegt, gelöschte kommen nicht wieder)
const CT2_SAMPLES = [
  { id: 'ct-caipirinha', name: 'Caipirinha', alcoholic: true, glass: 'tumbler', colors: ['#f3f7d6', '#cfe08a'], garnish: 'lime',
    ingredients: [['5 cl', 'Cachaça'], ['1', 'Limette (geachtelt)'], ['2 TL', 'brauner Rohrzucker'], ['', 'Crushed Ice']],
    steps: 'Limettenstücke mit dem Zucker im Glas kräftig andrücken.\nGlas mit Crushed Ice füllen.\nCachaça darübergießen und umrühren.' },
  { id: 'ct-sex-on-the-beach', name: 'Sex on the Beach', alcoholic: true, glass: 'highball', colors: ['#ffb36b', '#e8455a'], garnish: 'orange',
    ingredients: [['4 cl', 'Wodka'], ['2 cl', 'Pfirsichlikör'], ['4 cl', 'Orangensaft'], ['4 cl', 'Cranberrysaft'], ['', 'Eiswürfel']],
    steps: 'Alle Zutaten mit Eis im Shaker kräftig schütteln.\nAuf frisches Eis ins Glas abseihen.\nMit einer Orangenscheibe garnieren.' },
  { id: 'ct-swimming-pool', name: 'Swimming Pool', alcoholic: true, glass: 'hurricane', colors: ['#bfe9ff', '#1e9bd7'], garnish: 'pineapple',
    ingredients: [['4 cl', 'Wodka'], ['2 cl', 'Blue Curaçao'], ['4 cl', 'Ananassaft'], ['2 cl', 'Kokoscreme (Cream of Coconut)'], ['2 cl', 'Sahne'], ['', 'Crushed Ice']],
    steps: 'Wodka, Ananassaft, Kokoscreme und Sahne mit Eis im Shaker schütteln.\nAuf Crushed Ice ins Glas abseihen.\nBlue Curaçao langsam darübergießen.\nMit einem Ananasstück garnieren.' },
  { id: 'ct-aperol-spritz', name: 'Aperol Spritz', alcoholic: true, glass: 'hurricane', colors: ['#ffb347', '#ff6a1a'], garnish: 'orange',
    ingredients: [['6 cl', 'Aperol'], ['9 cl', 'Prosecco'], ['', 'Sodawasser zum Auffüllen'], ['', 'Eiswürfel']],
    steps: 'Glas mit Eis füllen.\nProsecco und Aperol hineingeben.\nMit einem Schuss Sodawasser auffüllen.\nMit einer Orangenscheibe garnieren.' },
  { id: 'ct-hugo', name: 'Hugo', alcoholic: true, glass: 'hurricane', colors: ['#f7fbe8', '#dcebb5'], garnish: 'mint',
    ingredients: [['2 cl', 'Holunderblütensirup'], ['10 cl', 'Prosecco'], ['', 'Sodawasser zum Auffüllen'], ['3–4', 'Minzblätter'], ['1', 'Limettenscheibe'], ['', 'Eiswürfel']],
    steps: 'Minze und Limettenscheibe ins Glas geben.\nGlas mit Eis füllen, Holunderblütensirup dazugeben.\nMit Prosecco und einem Schuss Sodawasser auffüllen, kurz umrühren.' },
  { id: 'ct-virgin-mojito', name: 'Virgin Mojito', alcoholic: false, glass: 'highball', colors: ['#eaf7e3', '#bfe3a8'], garnish: 'mint',
    ingredients: [['½', 'Limette (geviertelt)'], ['2 TL', 'brauner Rohrzucker'], ['8–10', 'Minzblätter'], ['', 'Sodawasser zum Auffüllen'], ['', 'Crushed Ice']],
    steps: 'Limettenviertel mit dem Zucker im Glas andrücken.\nMinzblätter dazugeben und leicht andrücken.\nGlas mit Crushed Ice füllen.\nMit Sodawasser auffüllen und umrühren.' },
  { id: 'ct-shirley-temple', name: 'Shirley Temple', alcoholic: false, glass: 'highball', colors: ['#ffd1d6', '#e2403a'], garnish: 'cherry',
    ingredients: [['2 cl', 'Grenadinesirup'], ['', 'Ginger Ale zum Auffüllen'], ['', 'Eiswürfel']],
    steps: 'Glas mit Eis füllen.\nMit Ginger Ale auffüllen.\nGrenadine langsam hineinlaufen lassen.\nMit einer Cocktailkirsche garnieren.' },
];
// Vorschläge Longdrinks & Shots (feste IDs; werden einmal angelegt, gelöschte kommen nicht wieder)
const LD_SAMPLES = [
  { id: 'ld-vodka-e', name: 'Vodka-E', glass: 'highball', colors: ['#f4f7b0', '#d6e04a'], garnish: 'none',
    ingredients: [['4 cl', 'Wodka'], ['', 'Energydrink zum Auffüllen'], ['', 'Eiswürfel']], steps: 'Glas mit Eis füllen.\nWodka hineingeben.\nMit Energydrink auffüllen und kurz umrühren.' },
  { id: 'ld-vodka-o', name: 'Vodka-O', glass: 'highball', colors: ['#ffd27a', '#ff9e2e'], garnish: 'orange',
    ingredients: [['4 cl', 'Wodka'], ['', 'Orangensaft zum Auffüllen'], ['', 'Eiswürfel']], steps: 'Glas mit Eis füllen.\nWodka hineingeben.\nMit Orangensaft auffüllen und umrühren.' },
  { id: 'ld-eistee-korn', name: 'Eistee-Korn', glass: 'highball', colors: ['#f6c27a', '#c9772c'], garnish: 'none',
    ingredients: [['4 cl', 'Korn'], ['', 'Pfirsich-Eistee zum Auffüllen'], ['', 'Eiswürfel']], steps: 'Glas mit Eis füllen.\nKorn hineingeben.\nMit Eistee auffüllen und umrühren.' },
  { id: 'ld-cuba-libre', name: 'Cuba Libre', glass: 'highball', colors: ['#8a4b24', '#3d1d0b'], garnish: 'lime',
    ingredients: [['4 cl', 'brauner Rum'], ['½', 'Limette (geviertelt)'], ['', 'Cola zum Auffüllen'], ['', 'Eiswürfel']], steps: 'Limette ins Glas drücken und hineingeben.\nGlas mit Eis füllen, Rum dazugeben.\nMit Cola auffüllen und umrühren.' },
  { id: 'ld-gin-tonic', name: 'Gin Tonic', glass: 'highball', colors: ['#f4fbf6', '#d8ecdf'], garnish: 'lime',
    ingredients: [['4 cl', 'Gin'], ['', 'Tonic Water zum Auffüllen'], ['1', 'Limettenscheibe'], ['', 'Eiswürfel']], steps: 'Glas mit Eis füllen.\nGin hineingeben.\nMit Tonic Water auffüllen, Limettenscheibe dazu.' },
  { id: 'ld-whisky-cola', name: 'Whisky-Cola', glass: 'tumbler', colors: ['#9a5a2c', '#4a240e'], garnish: 'none',
    ingredients: [['4 cl', 'Whiskey'], ['', 'Cola zum Auffüllen'], ['', 'Eiswürfel']], steps: 'Glas mit Eis füllen.\nWhiskey hineingeben.\nMit Cola auffüllen.' },
].map(s => ({ ...s, cat: 'longdrink' }));
const SH_SAMPLES = [
  { id: 'sh-pfeffi', name: 'Pfeffi', colors: ['#b8f5c6', '#2fbf5a'], ingredients: [['2 cl', 'Pfefferminzlikör']], steps: 'Gut gekühlt ins Schnapsglas geben.' },
  { id: 'sh-kraeuter', name: 'Kräuterlikör', colors: ['#6b3b1c', '#2b160a'], ingredients: [['2 cl', 'Kräuterlikör (z. B. Jägermeister)']], steps: 'Eiskalt ins Schnapsglas geben.' },
  { id: 'sh-tequila', name: 'Tequila', colors: ['#fdf1c4', '#efd27a'], ingredients: [['2 cl', 'Tequila'], ['', 'Salz'], ['1', 'Zitronenspalte']], steps: 'Salz auf den Handrücken, ablecken.\nTequila trinken.\nIn die Zitronenspalte beißen.' },
  { id: 'sh-saurer-apfel', name: 'Saurer Apfel', colors: ['#d9f99d', '#8bc34a'], ingredients: [['2 cl', 'Saurer-Apfel-Likör']], steps: 'Gut gekühlt ins Schnapsglas geben.' },
  { id: 'sh-mexikaner', name: 'Mexikaner', colors: ['#ff8a65', '#c62828'], ingredients: [['1 cl', 'Korn'], ['1 cl', 'Tomatensaft'], ['1 Spritzer', 'Tabasco'], ['', 'Salz und Pfeffer']], steps: 'Korn und Tomatensaft ins Schnapsglas geben.\nMit Tabasco, Salz und Pfeffer abschmecken.' },
  { id: 'sh-b52', name: 'B-52', colors: ['#f3e3c3', '#5d3a1a'], ingredients: [['1 cl', 'Kaffeelikör'], ['1 cl', 'Irish-Cream-Likör'], ['1 cl', 'Orangenlikör']], steps: 'Kaffeelikör ins Glas geben.\nIrish Cream vorsichtig über einen Löffelrücken darüberschichten.\nOrangenlikör ebenso als oberste Schicht.' },
].map(s => ({ ...s, cat: 'shot', glass: 'shot', garnish: 'none' }));

async function loadCocktails() {
  let list = await DB.all('cocktail');
  if (canEditCt()) {
    const known = new Set((await DB.all('cocktail', { includeDeleted: true })).map(c => c.id));
    if (!known.size) {
      for (const [i, s] of CT_SAMPLES.entries()) {
        await DB.save('cocktail', { ...s, ingredients: s.ingredients.map(([amount, item]) => ({ amount, item })), note: '', photo: '', order: i });
      }
    }
    for (const [i, s] of DR_SAMPLES.entries()) {
      if (!known.has(s.id)) await DB.save('cocktail', { alcoholic: false, price: 0, garnish: 'none', ...s, plain: true, bottled: true, ingredients: [], steps: '', note: '', photo: '', order: -100 + i });
      else { // schon im Glas angelegt: einmalig auf Flasche umstellen
        const rec = list.find(c => c.id === s.id);
        if (rec && !rec.bottled) await DB.save('cocktail', { ...rec, glass: s.glass, colors: s.colors, bottled: true });
      }
    }
    const names = new Set(list.map(c => norm(c.name)));
    for (const [i, s] of [...CT2_SAMPLES, ...LD_SAMPLES, ...SH_SAMPLES].entries()) {
      if (!known.has(s.id) && !names.has(norm(s.name))) await DB.save('cocktail', { alcoholic: true, price: 0, note: '', photo: '', ...s,
        ingredients: s.ingredients.map(([amount, item]) => ({ amount, item })), order: 100 + i });
    }
    list = await DB.all('cocktail');
  }
  return list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name, 'de'));
}

// ---------- Illustration (eigenes SVG, keine fremden Bilder) ----------
function cocktailSvg(c) {
  const [top, bottom] = c.colors && c.colors.length === 2 ? c.colors : ['#ffd27a', '#ff9e4a'];
  const id = 'ct' + Math.random().toString(36).slice(2, 9);
  const shapes = {
    highball: { glass: 'M60 38 L140 38 L133 178 L67 178 Z', liquid: 'M63 66 L137 66 L131 174 L69 174 Z', ice: [[72, 80], [100, 94], [80, 116]], straw: true },
    tumbler: { glass: 'M54 82 L146 82 L140 176 L60 176 Z', liquid: 'M57 100 L143 100 L138 172 L62 172 Z', ice: [[68, 108], [100, 116]], straw: true },
    hurricane: { glass: 'M64 34 C50 70 72 96 84 118 C92 134 84 150 90 160 L110 160 C116 150 108 134 116 118 C128 96 150 70 136 34 Z',
      liquid: 'M64 58 C58 82 76 102 86 118 C93 132 87 148 92 156 L108 156 C113 148 107 132 114 118 C124 102 142 82 136 58 Z', base: true, straw: true },
    shot: { glass: 'M76 104 L124 104 L118 176 L82 176 Z', liquid: 'M79 118 L121 118 L116 172 L84 172 Z' },
    cocktail: { glass: 'M36 46 L164 46 L106 112 L106 160 L94 160 L94 112 Z', liquid: 'M50 58 L150 58 L100 106 Z', base: true },
    tasse: { glass: 'M52 62 L136 62 L132 166 Q131 176 121 176 L67 176 Q57 176 56 166 Z', liquid: 'M55 82 L133 82 L129 164 Q128 172 120 172 L68 172 Q60 172 59 164 Z',
      handle: 'M135 84 C172 84 172 148 132 148' },
    flasche: { glass: 'M89 26 L111 26 L111 58 C111 68 132 74 132 94 L132 170 Q132 180 122 180 L78 180 Q68 180 68 170 L68 94 C68 74 89 68 89 58 Z',
      liquid: 'M71 92 L129 92 L129 168 Q129 177 120 177 L80 177 Q71 177 71 168 Z', bottle: true },
  };
  const s = shapes[c.glass === 'krug' ? 'tasse' : c.glass] || shapes.highball;
  const garnish = {
    lime: '<circle cx="138" cy="40" r="16" fill="#9ccc4a" stroke="#6f9a2a" stroke-width="3"/><path d="M138 26 V54 M124 40 H152 M128 30 L148 50 M148 30 L128 50" stroke="#e8f5c8" stroke-width="2"/>',
    orange: '<circle cx="138" cy="40" r="16" fill="#ffb13b" stroke="#e8871e" stroke-width="3"/><path d="M138 26 V54 M124 40 H152 M128 30 L148 50 M148 30 L128 50" stroke="#ffe0a3" stroke-width="2"/>',
    pineapple: '<path d="M124 46 L154 46 L139 24 Z" fill="#ffd54f" stroke="#e0a800" stroke-width="2"/><path d="M134 24 L130 10 M139 24 L139 8 M144 24 L148 10" stroke="#5c9e3a" stroke-width="4" stroke-linecap="round"/>',
    mint: '<ellipse cx="128" cy="30" rx="9" ry="15" transform="rotate(-25 128 30)" fill="#5cb85c"/><ellipse cx="146" cy="30" rx="9" ry="15" transform="rotate(25 146 30)" fill="#4cae4c"/><path d="M137 46 V22" stroke="#3d8b3d" stroke-width="3"/>',
    cherry: '<path d="M140 40 C142 26 150 18 158 14" stroke="#6b3e26" stroke-width="3" fill="none"/><circle cx="138" cy="44" r="10" fill="#d32f2f"/><circle cx="135" cy="41" r="3" fill="#ff8a80"/>',
    none: '',
  }[c.garnish || 'none'] || '';
  return `<svg viewBox="0 0 200 200" class="ct-svg" role="img" aria-label="${esc(c.name)}">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs>
    <circle cx="100" cy="104" r="92" fill="${bottom}" opacity=".18"/>
    ${s.straw ? '<path d="M112 176 L128 12" stroke="#e8505b" stroke-width="6" stroke-linecap="round"/>' : ''}
    <path d="${s.liquid}" fill="url(#${id})"/>
    ${(s.ice || []).map(([x, y]) => `<rect x="${x}" y="${y}" width="22" height="20" rx="5" fill="#fff" opacity=".45" transform="rotate(12 ${x + 11} ${y + 10})"/>`).join('')}
    ${s.handle ? `<path d="${s.handle}" fill="none" stroke="#9fb3c4" stroke-width="7" stroke-linecap="round" opacity=".8"/>` : ''}
    <path d="${s.glass}" fill="#ffffff" fill-opacity=".18" stroke="#9fb3c4" stroke-width="3" stroke-linejoin="round"/>
    ${s.bottle ? '<rect x="86" y="16" width="28" height="12" rx="3" fill="#e8505b"/><rect x="74" y="116" width="52" height="36" rx="4" fill="#ffffff" opacity=".85"/>' : ''}
    ${s.base ? '<ellipse cx="100" cy="164" rx="36" ry="7" fill="#ffffff" fill-opacity=".3" stroke="#9fb3c4" stroke-width="3"/>' : ''}
    ${garnish}
  </svg>`;
}

// Essen ohne Foto: Teller statt Glas
const foodSvg = c => `<svg viewBox="0 0 200 200" class="ct-svg" role="img" aria-label="${esc(c.name)}">
    <circle cx="100" cy="104" r="92" fill="#f0a64a" opacity=".18"/><text x="100" y="134" font-size="96" text-anchor="middle">🍽️</text></svg>`;
const ctImage = c => c.photo ? `<img src="${c.photo}" alt="${esc(c.name)}" class="ct-photo">` : c.food ? foodSvg(c) : cocktailSvg(c);
const ctBadge = c => c.food ? '<span class="tag">🍽️ Essen</span>'
  : c.alcoholic ? '<span class="tag warn">mit Alkohol · ab 18</span>' : '<span class="tag ok">alkoholfrei</span>';

// ---------- Übersicht ----------
async function renderCocktails() {
  setTitle('Getränke & Essen', '#/');
  const list = await loadCocktails();
  const edit = canEditCt();
  view.innerHTML = `
    <div class="card">
      <div class="action-row">
        ${edit ? '<button class="btn primary" id="ctNewDrink">＋ Getränk</button><button class="btn primary" id="ctNew">＋ Cocktail</button><button class="btn primary" id="ctNewLong">＋ Longdrink</button><button class="btn primary" id="ctNewShot">＋ Shot</button><button class="btn primary" id="ctNewFood">＋ Essen</button>' : ''}
        <button class="btn" id="ctMenu">🖨 Getränkekarte</button>
        ${Auth.can('einrichtung') ? '<button class="btn" id="ctToDrinks">🥤 In Getränkevergabe übernehmen</button>' : ''}
      </div>
      <input type="search" id="ctSearch" placeholder="🔍 Getränk, Cocktail, Shot, Essen oder Zutat suchen …" autocomplete="off" value="${esc(ctState.query)}" style="margin-top:12px">
      <div class="chips" id="ctFilter">
        ${[['all', 'Alle'], ...CT_KINDS, ['free', 'Alkoholfrei'], ['alc', 'Mit Alkohol']].map(([k, l]) =>
          `<button class="chip ${ctState.filter === k ? 'active' : ''}" data-f="${k}">${l}</button>`).join('')}
      </div>
    </div>
    <div id="ctGrid"></div>
    ${canEditCt() || Auth.can('einrichtung') ? '<p class="ct-footer-link"><a href="#/einkauf">🛒 Einkaufsliste für die Party berechnen</a></p>' : ''}`;

  const draw = () => {
    const q = norm(ctState.query);
    const f = ctState.filter;
    const shown = list.filter(c => (f === 'all' || f === ctKind(c) || (f === 'alc' && c.alcoholic) || (f === 'free' && !c.food && !c.alcoholic))
      && (!q || norm(c.name + ' ' + (c.ingredients || []).map(i => i.item).join(' ')).includes(q)));
    const card = c => `
      <button class="ct-card" data-id="${c.id}">
        <span class="ct-thumb">${ctImage(c)}</span>
        <strong>${esc(c.name)}</strong>
        <span class="ct-meta">${ctBadge(c)}${c.price ? `<span class="ct-price">${euro(c.price)}</span>` : ''}</span>
      </button>`;
    const html = CT_KINDS.map(([k, title]) => {
      const items = shown.filter(c => ctKind(c) === k);
      return items.length ? `<h2 class="ct-section">${title}</h2><div class="ct-grid">${items.map(card).join('')}</div>` : '';
    }).join('');
    document.getElementById('ctGrid').innerHTML = html || `<p class="muted">${list.length ? 'Nichts gefunden.' : 'Noch nichts angelegt.'}</p>`;
    document.querySelectorAll('.ct-card').forEach(b => b.addEventListener('click', () => { location.hash = '#/cocktails/' + b.dataset.id; }));
  };
  draw();
  document.getElementById('ctSearch').addEventListener('input', ev => { ctState.query = ev.target.value; draw(); });
  document.getElementById('ctFilter').addEventListener('click', ev => {
    const chip = ev.target.closest('.chip');
    if (!chip) return;
    ctState.filter = chip.dataset.f;
    document.querySelectorAll('#ctFilter .chip').forEach(c => c.classList.toggle('active', c === chip));
    draw();
  });
  document.getElementById('ctNew')?.addEventListener('click', () => openCocktailForm(null));
  document.getElementById('ctNewLong')?.addEventListener('click', () => openCocktailForm(null, 'longdrink'));
  document.getElementById('ctNewShot')?.addEventListener('click', () => openCocktailForm(null, 'shot'));
  document.getElementById('ctNewFood')?.addEventListener('click', () => openCocktailForm(null, 'food'));
  document.getElementById('ctNewDrink')?.addEventListener('click', () => openCocktailForm(null, 'drink'));
  document.getElementById('ctMenu').addEventListener('click', () => openCocktailMenu(list));
  document.getElementById('ctToDrinks')?.addEventListener('click', () => openCocktailsToDrinks(list, null));
}

// ---------- Rezeptseite ----------
async function renderCocktailDetail(id) {
  setTitle('Getränke & Essen', '#/cocktails');
  const list = await loadCocktails();
  const c = list.find(x => x.id === id);
  if (!c) {
    view.innerHTML = '<div class="card"><p>Diesen Eintrag gibt es nicht mehr.</p><a class="btn" href="#/cocktails">Zur Übersicht</a></div>';
    return;
  }
  const steps = String(c.steps || '').split('\n').map(s => s.trim()).filter(Boolean);
  const hasRecipe = (c.ingredients || []).length || steps.length;
  view.innerHTML = `
    <a class="btn small" href="#/cocktails" style="margin-bottom:12px">← Zur Übersicht</a>
    <div class="card ct-detail">
      <div class="ct-hero">
        <div class="ct-hero-img">${ctImage(c)}</div>
        <div class="ct-hero-text">
          <h2>${esc(c.name)}</h2>
          <div class="ct-meta">${ctBadge(c)}${c.food ? '' : `<span class="tag">${CT_GLASSES[c.glass] || 'Glas'}</span>`}</div>
          ${c.price ? `<p class="ct-hero-price">${euro(c.price)}</p>` : ''}
          ${c.note ? `<p class="muted">${esc(c.note)}</p>` : ''}
        </div>
      </div>
      <div class="ct-recipe" ${hasRecipe ? '' : 'hidden'}>
        <div>
          <h3 class="sub-title">Zutaten</h3>
          <ul class="list ct-ingredients">${(c.ingredients || []).map(i => `
            <li><span class="ct-amount">${esc(i.amount || '')}</span><span class="grow">${esc(i.item)}</span></li>`).join('')}</ul>
        </div>
        <div>
          <h3 class="sub-title">Zubereitung</h3>
          <ol class="ct-steps">${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
          ${!c.food && c.garnish && c.garnish !== 'none' ? `<p class="muted">Deko: ${CT_GARNISH[c.garnish]}</p>` : ''}
        </div>
      </div>
      <div class="action-row" style="margin-top:16px">
        ${canEditCt() ? '<button class="btn primary" id="ctEdit">✎ Bearbeiten</button>' : ''}
        ${Auth.can('einrichtung') ? '<button class="btn" id="ctOne">🥤 In Getränkevergabe übernehmen</button>' : ''}
        ${canEditCt() ? '<span class="grow"></span><button class="btn danger" id="ctDel">Löschen</button>' : ''}
      </div>
    </div>`;
  document.getElementById('ctEdit')?.addEventListener('click', () => openCocktailForm(c));
  document.getElementById('ctOne')?.addEventListener('click', () => openCocktailsToDrinks(list, c.id));
  document.getElementById('ctDel')?.addEventListener('click', async () => {
    if (!confirm(`„${c.name}“ löschen?`)) return;
    await DB.remove(c);
    toast(`${c.name} gelöscht`);
    location.hash = '#/cocktails';
  });
}

// ---------- Anlegen / Bearbeiten ----------
function openCocktailForm(c, asKind) {
  const isNew = !c;
  const kind = c ? ctKind(c) : asKind || 'cocktail';
  const isFood = kind === 'food', isPlain = kind === 'drink';
  const label = { food: 'Essen', drink: 'Getränk', cocktail: 'Cocktail', longdrink: 'Longdrink', shot: 'Shot' }[kind];
  const d = c || { name: '', alcoholic: false, price: 0, glass: isPlain ? 'flasche' : kind === 'shot' ? 'shot' : 'highball', colors: ['#ffd27a', '#ff9e4a'], garnish: isPlain || kind === 'shot' ? 'none' : 'orange',
    ingredients: [{ amount: '', item: '' }], steps: '', note: '', photo: '' };
  let photo = d.photo || '';
  const ingRow = (i = {}) => `<div class="ing-row">
    <input class="ing-amount" placeholder="Menge" maxlength="20" value="${esc(i.amount || '')}">
    <input class="ing-item" placeholder="Zutat" maxlength="60" value="${esc(i.item || '')}">
    <button type="button" class="btn small danger" data-rm aria-label="Zutat entfernen">✕</button></div>`;
  const modal = openModal(`
    <div class="modal-head"><div class="grow"><h2>${isNew ? (isFood || isPlain ? 'Neues ' : 'Neuer ') + label : label + ' bearbeiten'}</h2></div>
      <button class="icon-btn" data-close aria-label="Schließen">✕</button></div>
    <form id="ctForm" class="ev-form">
      <div class="ct-form-top">
        <div class="ct-form-img" id="ctPreview"></div>
        <div class="grow">
          <label for="cName">Name</label><input id="cName" required maxlength="60" value="${esc(d.name)}">
          <div class="row">
            <div class="shrink" style="width:130px"><label for="cPrice">Preis in €</label><input id="cPrice" inputmode="decimal" value="${d.price ? priceInput(d.price) : ''}"></div>
            <div ${isFood ? 'hidden' : ''}><label class="check" style="margin-top:26px"><input type="checkbox" id="cAlc" ${d.alcoholic ? 'checked' : ''}> enthält Alkohol</label></div>
          </div>
        </div>
      </div>
      <div class="row" ${isFood ? 'hidden' : ''}>
        <div><label for="cGlass">Glas</label><select id="cGlass">${Object.entries(CT_GLASSES).map(([k, l]) => `<option value="${k}" ${k === d.glass ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div><label for="cGarnish">Deko</label><select id="cGarnish">${Object.entries(CT_GARNISH).map(([k, l]) => `<option value="${k}" ${k === d.garnish ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="shrink"><label>Farbe oben / unten</label>
          <div class="row" style="gap:6px;flex-wrap:nowrap"><input type="color" id="cTop" value="${d.colors?.[0] || '#ffd27a'}"><input type="color" id="cBottom" value="${d.colors?.[1] || '#ff9e4a'}"></div></div>
      </div>
      <div class="action-row" style="margin-top:10px">
        <label class="btn small" style="margin:0">📷 Foto wählen<input type="file" id="cPhoto" accept="image/*" hidden></label>
        <button type="button" class="btn small" id="cNoPhoto" ${photo ? '' : 'hidden'}>Foto entfernen (Illustration zeigen)</button>
      </div>
      <div ${isPlain ? 'hidden' : ''}>
      <h3 class="sub-title">Zutaten</h3>
      <div id="ingList">${(d.ingredients && d.ingredients.length ? d.ingredients : [{}]).map(ingRow).join('')}</div>
      <button type="button" class="btn small" id="ingAdd" style="margin-top:6px">＋ Zutat</button>
      <label for="cSteps">Zubereitung (jede Zeile ein Schritt)</label>
      <textarea id="cSteps" rows="5" maxlength="2000">${esc(d.steps || '')}</textarea>
      </div>
      <label for="cNote">Hinweis (optional)</label>
      <input id="cNote" maxlength="120" value="${esc(d.note || '')}" placeholder="z. B. Unser Klassiker am Lagerfeuer">
      <p class="form-error" hidden></p>
      <div class="modal-actions"><span class="grow"></span>
        <button class="btn" type="button" data-close>Abbrechen</button>
        <button class="btn primary" type="submit">${isNew ? 'Anlegen' : 'Speichern'}</button></div>
    </form>`);
  modal.classList.add('wide');
  const $ = id => modal.querySelector('#' + id);
  const current = () => ({ name: $('cName').value || label, food: isFood, glass: $('cGlass').value, garnish: $('cGarnish').value,
    colors: [$('cTop').value, $('cBottom').value], photo });
  const preview = () => { $('ctPreview').innerHTML = ctImage(current()); $('cNoPhoto').hidden = !photo; };
  preview();
  ['cGlass', 'cGarnish', 'cTop', 'cBottom'].forEach(i => $(i).addEventListener('input', preview));
  $('cName').addEventListener('input', preview);
  $('ingAdd').addEventListener('click', () => { $('ingList').insertAdjacentHTML('beforeend', ingRow()); $('ingList').lastElementChild.querySelector('input').focus(); });
  $('ingList').addEventListener('click', ev => { if (ev.target.closest('[data-rm]')) ev.target.closest('.ing-row').remove(); });
  $('cNoPhoto').addEventListener('click', () => { photo = ''; preview(); });
  $('cPhoto').addEventListener('change', async ev => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    try { photo = await shrinkImage(file, 520); preview(); }
    catch { alert('Das Bild konnte nicht gelesen werden.'); }
  });
  if (isNew) $('cName').focus();

  $('ctForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const name = $('cName').value.trim();
    const ingredients = [...modal.querySelectorAll('.ing-row')].map(r => ({
      amount: r.querySelector('.ing-amount').value.trim(), item: r.querySelector('.ing-item').value.trim() })).filter(i => i.item);
    const err = msg => { const e = modal.querySelector('.form-error'); e.textContent = msg; e.hidden = !msg; };
    if (!name) return err('Bitte einen Namen eingeben.');
    if (!ingredients.length && !isPlain) return err('Bitte mindestens eine Zutat eintragen.');
    const all = await DB.all('cocktail');
    const rec = await DB.save('cocktail', { ...(c || {}), name, food: isFood, plain: isPlain, cat: kind === 'longdrink' || kind === 'shot' ? kind : '', alcoholic: !isFood && $('cAlc').checked, price: parsePrice($('cPrice').value),
      glass: $('cGlass').value, garnish: $('cGarnish').value, colors: [$('cTop').value, $('cBottom').value],
      ingredients, steps: $('cSteps').value.trim(), note: $('cNote').value.trim(), photo,
      order: c ? c.order : all.reduce((m, x) => Math.max(m, x.order ?? 0), 0) + 1 });
    closeModal();
    toast(isNew ? `${name} angelegt` : 'Gespeichert');
    if (location.hash === '#/cocktails/' + rec.id) renderCocktailDetail(rec.id); else location.hash = '#/cocktails/' + rec.id;
  });
}

// Foto verkleinern (JPEG), damit es klein genug für den Abgleich bleibt
function shrinkImage(file, max) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * scale);
      cv.height = Math.round(img.height * scale);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      resolve(cv.toDataURL('image/jpeg', 0.78));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Bild')); };
    img.src = url;
  });
}

// ---------- In die Getränkevergabe übernehmen ----------
async function openCocktailsToDrinks(list, onlyId) {
  const events = (await DB.all('drinkEvent')).filter(e => !e.archived).sort((a, b) => (b.start || '').localeCompare(a.start || ''));
  const modal = openModal(`
    <div class="modal-head"><div class="grow"><h2>In Getränkevergabe übernehmen</h2></div>
      <button class="icon-btn" data-close aria-label="Schließen">✕</button></div>
    ${events.length ? `
      <label for="tdEvent">Getränke-Event</label>
      <select id="tdEvent">${events.map(e => `<option value="${e.id}" ${e.id === currentEventId() ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>
      <h3 class="sub-title">Getränke, Cocktails &amp; Essen</h3>
      <div class="perm-grid">${list.map(c => `<label class="check"><input type="checkbox" name="ct" value="${c.id}" ${!onlyId || onlyId === c.id ? 'checked' : ''}>
        ${esc(c.name)} <span class="muted">${c.price ? euro(c.price) : 'ohne Preis'}</span></label>`).join('')}</div>
      <p class="muted" style="font-size:14px">Gibt es das Getränk im Event schon, wird nur der Preis aktualisiert.</p>
      <div class="modal-actions"><span class="grow"></span>
        <button class="btn" data-close>Abbrechen</button><button class="btn primary" id="tdGo">Übernehmen</button></div>`
      : `<p>Es gibt noch kein Getränke-Event. Lege zuerst in der Getränkevergabe ein Event an.</p>
         <div class="modal-actions"><span class="grow"></span><a class="btn primary" href="#/getraenke">Zur Getränkevergabe</a></div>`}`);
  modal.querySelector('#tdGo')?.addEventListener('click', async ev => {
    const evId = modal.querySelector('#tdEvent').value;
    const chosen = [...modal.querySelectorAll('[name=ct]:checked')].map(x => list.find(c => c.id === x.value));
    if (!chosen.length) return alert('Bitte mindestens einen Eintrag auswählen.');
    ev.currentTarget.disabled = true;
    const drinks = (await DB.all('drink')).filter(d => d.eventId === evId);
    let order = drinks.reduce((m, d) => Math.max(m, d.order ?? 0), 0);
    let added = 0, updated = 0;
    for (const c of chosen) {
      const same = drinks.find(d => norm(d.name) === norm(c.name));
      if (same) { if (same.price !== (c.price || 0)) { await DB.save('drink', { ...same, price: c.price || 0 }); updated++; } }
      else { await DB.save('drink', { name: c.name, price: c.price || 0, order: ++order, eventId: evId, cocktailId: c.id }); added++; }
    }
    closeModal();
    toast(`${added} Getränk(e) übernommen${updated ? `, ${updated} Preis(e) aktualisiert` : ''}`);
  });
}

// ---------- Druckbare Getränkekarte ----------
const MENU_THEMES = { klassisch: 'Klassisch (Creme & Gold)', modern: 'Modern (Weiß & Blau)', lagerfeuer: 'Lagerfeuer (dunkel)', sommer: 'Sommer (Mint & Grün)' };
const MENU_FONTS = { serif: 'Klassisch (Serifen)', sans: 'Modern (Arial)', hand: 'Verspielt' };
// Fertige Deko-Bilder: werden in die Ecken und an die Seiten der Karte gesetzt
const MENU_DECOS = {
  none: ['Keine', []],
  winter: ['Winter ❄️', ['❄️', '⛄', '🎄', '☃️', '❄️', '🧣']],
  sommer: ['Sommer ☀️', ['☀️', '🌴', '🍉', '🏖️', '🌺', '🍋']],
  lagerfeuer: ['Lagerfeuer 🔥', ['🔥', '⛺', '🌲', '🌙', '🌲', '✨']],
  party: ['Party 🎉', ['🎉', '🎈', '🎊', '🥳', '🎈', '🎶']],
  herbst: ['Herbst 🍂', ['🍂', '🎃', '🍁', '🌰', '🍄', '🍂']],
  flugplatz: ['Flugplatz ✈️', ['✈️', '☁️', '🪂', '🌤️', '☁️', '🛩️']],
};
const MENU_DEFAULTS = { title: 'Getränkekarte', subtitle: '', prices: true, theme: 'klassisch', font: 'serif', deco: 'none', cols: 2, images: true, ingredients: true,
  secDrink: 'Getränke', secFree: 'Cocktails alkoholfrei', secAlc: 'Cocktails mit Alkohol', secLong: 'Longdrinks', secShot: 'Shots', secFood: 'Essen', foot: 'Alkoholische Getränke geben wir nur an Personen ab 18 Jahren aus.' };
const menuPrefs = () => { try { return { ...MENU_DEFAULTS, ...JSON.parse(localStorage.getItem('ctMenu') || '{}') }; } catch { return { ...MENU_DEFAULTS }; } };

function menuHtml(list, prefs) {
  const item = c => `
    <div class="menu-item">
      ${prefs.images ? `<div class="menu-thumb">${ctImage(c)}</div>` : ''}
      <div class="menu-text">
        <div class="menu-line"><span class="menu-name">${esc(c.name)}</span>${prefs.prices && c.price ? `<span class="menu-dots"></span><span class="menu-price">${euro(c.price)}</span>` : ''}</div>
        ${prefs.ingredients ? `<div class="menu-ing">${esc((c.ingredients || []).map(i => i.item.replace(/\s*\(.*?\)/g, '').replace(/ zum Auffüllen/i, '')).filter(x => !/eiswürfel|crushed ice/i.test(x)).join(' · '))}</div>` : ''}
      </div>
    </div>`;
  const section = (title, items) => items.length ? `${title ? `<h2 class="menu-section">${esc(title)}</h2>` : ''}<div class="menu-items">${items.map(item).join('')}</div>` : '';
  return `
    <div class="menu-sheet theme-${esc(prefs.theme)} font-${esc(prefs.font)} ${Number(prefs.cols) === 1 ? 'one-col' : ''}">
      <div class="menu-deco" aria-hidden="true">${(MENU_DECOS[prefs.deco] || MENU_DECOS.none)[1].map(e => `<span>${e}</span>`).join('')}</div>
      <div class="menu-head">
        <div class="menu-orn">✦ ✦ ✦</div>
        <h1>${esc(prefs.title || 'Cocktailkarte')}</h1>
        ${prefs.subtitle ? `<p class="menu-sub">${esc(prefs.subtitle)}</p>` : ''}
      </div>
      ${section(prefs.secDrink, list.filter(c => ctKind(c) === 'drink'))}
      ${section(prefs.secFree, list.filter(c => ctKind(c) === 'cocktail' && !c.alcoholic))}
      ${section(prefs.secAlc, list.filter(c => ctKind(c) === 'cocktail' && c.alcoholic))}
      ${section(prefs.secLong, list.filter(c => ctKind(c) === 'longdrink'))}
      ${section(prefs.secShot, list.filter(c => ctKind(c) === 'shot'))}
      ${section(prefs.secFood, list.filter(c => c.food))}
      ${prefs.foot ? `<p class="menu-foot">${esc(prefs.foot)}</p>` : ''}
      <div class="menu-orn">✦</div>
    </div>`;
}

function openCocktailMenu(list) {
  const prefs = menuPrefs();
  const chosen = new Set(prefs.ids && prefs.ids.length ? prefs.ids.filter(id => list.some(c => c.id === id)) : list.map(c => c.id));
  const modal = openModal(`
    <div class="modal-head"><div class="grow"><h2>🖨 Getränkekarte</h2></div>
      <button class="btn primary small" id="mPrint">Drucken</button>
      <button class="icon-btn" data-close aria-label="Schließen">✕</button></div>
    <div class="menu-layout">
      <div class="menu-opts">
        <h3 class="sub-title" style="margin-top:0">Gestaltung</h3>
        <label for="mTheme">Design</label>
        <select id="mTheme">${Object.entries(MENU_THEMES).map(([k, l]) => `<option value="${k}" ${k === prefs.theme ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <label for="mFont">Schrift</label>
        <select id="mFont">${Object.entries(MENU_FONTS).map(([k, l]) => `<option value="${k}" ${k === prefs.font ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <label for="mDeco">Deko-Bilder</label>
        <select id="mDeco">${Object.entries(MENU_DECOS).map(([k, [l]]) => `<option value="${k}" ${k === prefs.deco ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <label for="mCols">Spalten</label>
        <select id="mCols"><option value="2" ${Number(prefs.cols) !== 1 ? 'selected' : ''}>2 Spalten</option><option value="1" ${Number(prefs.cols) === 1 ? 'selected' : ''}>1 Spalte</option></select>
        <label class="check"><input type="checkbox" id="mImages" ${prefs.images ? 'checked' : ''}> Bilder anzeigen</label>
        <label class="check"><input type="checkbox" id="mIng" ${prefs.ingredients ? 'checked' : ''}> Zutaten anzeigen</label>
        <label class="check"><input type="checkbox" id="mPrices" ${prefs.prices ? 'checked' : ''}> Preise anzeigen</label>
        <h3 class="sub-title">Texte</h3>
        <label for="mTitle">Titel</label><input id="mTitle" maxlength="40" value="${esc(prefs.title)}">
        <label for="mSub">Untertitel (optional)</label><input id="mSub" maxlength="60" value="${esc(prefs.subtitle)}" placeholder="z. B. BayAirn 2026 · Bar am Lagerfeuer">
        <label for="mSecDrink">Überschrift Getränke</label><input id="mSecDrink" maxlength="40" value="${esc(prefs.secDrink)}">
        <label for="mSecFree">Überschrift Cocktails alkoholfrei</label><input id="mSecFree" maxlength="40" value="${esc(prefs.secFree)}">
        <label for="mSecAlc">Überschrift Cocktails mit Alkohol</label><input id="mSecAlc" maxlength="40" value="${esc(prefs.secAlc)}">
        <label for="mSecLong">Überschrift Longdrinks</label><input id="mSecLong" maxlength="40" value="${esc(prefs.secLong)}">
        <label for="mSecShot">Überschrift Shots</label><input id="mSecShot" maxlength="40" value="${esc(prefs.secShot)}">
        <label for="mSecFood">Überschrift Essen</label><input id="mSecFood" maxlength="40" value="${esc(prefs.secFood)}">
        <label for="mFoot">Text unten (leer = keiner)</label><textarea id="mFoot" rows="2" maxlength="200">${esc(prefs.foot)}</textarea>
        <button class="btn small" type="button" id="mReset" style="margin-top:8px">Auf Standard zurücksetzen</button>
        <h3 class="sub-title">Auf der Karte</h3>
        ${list.map(c => `<label class="check"><input type="checkbox" name="mc" value="${c.id}" ${chosen.has(c.id) ? 'checked' : ''}> ${esc(c.name)}</label>`).join('')}
        <p class="muted" style="font-size:13px;margin-top:12px">Tipp: Im Druckdialog „Hintergrundgrafiken“ aktivieren, dann erscheinen auch die Farben.</p>
      </div>
      <div class="menu-preview" id="mPreview"></div>
    </div>`, { onClose: endPrint });
  modal.classList.add('wide', 'fullscreen');
  const $ = id => modal.querySelector('#' + id);
  const read = () => ({ title: $('mTitle').value.trim(), subtitle: $('mSub').value.trim(), prices: $('mPrices').checked,
    theme: $('mTheme').value, font: $('mFont').value, deco: $('mDeco').value, cols: Number($('mCols').value), images: $('mImages').checked, ingredients: $('mIng').checked,
    secDrink: $('mSecDrink').value.trim(), secFree: $('mSecFree').value.trim(), secAlc: $('mSecAlc').value.trim(), secLong: $('mSecLong').value.trim(), secShot: $('mSecShot').value.trim(), secFood: $('mSecFood').value.trim(), foot: $('mFoot').value.trim(),
    ids: [...modal.querySelectorAll('[name=mc]:checked')].map(x => x.value) });
  const draw = () => {
    const p = read();
    localStorage.setItem('ctMenu', JSON.stringify(p));
    $('mPreview').innerHTML = menuHtml(list.filter(c => p.ids.includes(c.id)), p);
  };
  draw();
  modal.addEventListener('input', draw);
  modal.addEventListener('change', draw);
  $('mReset').addEventListener('click', () => {
    if (!confirm('Gestaltung und Texte der Karte auf Standard zurücksetzen?')) return;
    localStorage.setItem('ctMenu', JSON.stringify({ ids: read().ids }));
    openCocktailMenu(list);
  });
  $('mPrint').addEventListener('click', () => {
    const p = read();
    printNow(menuHtml(list.filter(c => p.ids.includes(c.id)), p));
    fitMenuToPage();
  });
}

// Zu lange Karte verkleinern, damit sie auf ein A4-Blatt passt (Maße wie in der Druck-Regel in styles.css)
function fitMenuToPage() {
  const area = document.getElementById('printArea');
  const sheet = area.querySelector('.menu-sheet');
  area.style.cssText = 'display:block;position:absolute;left:-10000px;top:0';
  // Höhe in mm, wenn die Karte w mm breit angelegt wird
  const heightAt = w => { sheet.style.cssText = `width:${w}mm;padding:12mm;box-sizing:border-box;max-width:none`; return sheet.getBoundingClientRect().height / 3.7795; };
  // Zu hoch? Breiter anlegen und verkleinern, bis sie bei 180 mm Breite höchstens 255 mm hoch ist.
  // Breiter = kürzer, darum in ein paar Schritten nachrechnen, damit das Blatt gut gefüllt wird.
  let z = 1;
  for (let i = 0; i < 15; i++) {
    const next = Math.sqrt(z * Math.min(1, 255 / heightAt(180 / z))); // gedämpft, sonst springt es hin und her
    if (Math.abs(next - z) < 0.001) break;
    z = next;
  }
  if (heightAt(180 / z) * z > 255.5) z *= 255 / (heightAt(180 / z) * z); // Sicherheitsnetz: nie über 255 mm
  area.style.cssText = '';
  sheet.style.cssText = z < 1 ? `zoom:${z.toFixed(3)};width:${(180 / z).toFixed(1)}mm` : '';
  return z;
}
