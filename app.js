"use strict";
const $ = id => document.getElementById(id);
const tg = window.Telegram && Telegram.WebApp;
if (tg) { tg.ready(); tg.expand(); if (tg.isVersionAtLeast("7.7")) tg.disableVerticalSwipes(); }

const KINDS = {
  terr: ["area", "Территория фракции"], anarchy: ["area", "Анархия, руины"], rad: ["area", "Радиация"], mines: ["area", "Минное поле"],
  wall: ["line", "Стена"], rail: ["line", "Железная дорога"], road: ["line", "Дорога"],
  base: ["point", "База"], city: ["point", "Город"], factory: ["point", "Завод"], gun: ["point", "Гаусс-пушка"],
  lab: ["point", "Лаборатория"], bunker: ["point", "Бункер"], port: ["point", "Порт"], danger: ["point", "Опасное место"],
  npp: ["point", "АЭС"], hydro: ["point", "ГЭС"], coal: ["point", "Электростанция"], oil: ["point", "Нефть"], gas: ["point", "Газ"], mine: ["point", "Рудник"], field: ["point", "Поля"],
};
// значки 24x24: белым на кружке цвета фракции
const ICONS = {
  base: "M6 3h2v18H6zM9 4h10l-3 4 3 4H9z",
  city: "M3 21V10h6v11zM10 21V4h6v17zM17 21v-9h4v9z",
  factory: "M3 21V11l5 3v-3l5 3V4h3v10l5-2v9z",
  gun: "M11 2h2v4h-2zM11 18h2v4h-2zM2 11h4v2H2zM18 11h4v2h-4zM12 7a5 5 0 1 0 .01 0zM12 10a2 2 0 1 1-.01 0z",
  lab: "M9 2h6v2h-1v5l6 11H4l6-11V4H9z",
  bunker: "M2 19a10 10 0 0 1 20 0h-6v-5H8v5z",
  port: "M11 8V7a3 3 0 1 1 2 0v1h4v2h-4v8c3 0 5-2 6-5h2c-1 5-4 8-9 8s-8-3-9-8h2c1 3 3 5 6 5v-8H7V8z",
  danger: "M12 2a8 8 0 0 0-5 14v4h10v-4a8 8 0 0 0-5-14zM9 9a2 2 0 1 1-.01 0zM15 9a2 2 0 1 1-.01 0z",
  npp: "M14 2 5 14h6l-2 8 10-13h-6z", hydro: "M14 2 5 14h6l-2 8 10-13h-6z", coal: "M14 2 5 14h6l-2 8 10-13h-6z",
  oil: "M12 2c4 6 6 9 6 12a6 6 0 0 1-12 0c0-3 2-6 6-12z", gas: "M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-3 1-5 1-9z",
  mine: "M3 9c5-6 13-6 18 0l-2 1c-2-2-4-3-6-3v14h-2V7c-2 0-4 1-6 3z", field: "M11 22V12C7 12 5 9 5 5c4 0 6 2 7 5 1-3 3-5 7-5 0 4-2 7-6 7v10z",
};
const STATES = { "работает": "#4fc36b", "вполсилы": "#f0b93a", "стоит": "#ff5a4d", "под водой": "#5ea8e8", "не решено": "#93a5b3" }; // состояние места: цвет кольца
const PLANTS = { power: ["npp", "hydro", "coal"], food: ["field"], fuel: ["oil", "gas"], dig: ["mine"], works: ["factory"] }, plantOf = it => it.state === undefined && it.t === "factory" ? "" : Object.keys(PLANTS).find(k => PLANTS[k].includes(it.t)) || "";
const LAYERS = {
  terr: ["Территории", ["terr-fill", "terr-line", "terr-name"], true],
  nature: ["🌲 Природа и города", ["nature", "city-glow", "city-area", "city-house"], false],
  zones: ["Анархия, радиация, мины", ["zone-fill", "zone-line", "rad-force"], true],
  sky: ["Закрытое небо", ["sky-fill", "sky-line", "sky-dot"], true],
  lines: ["Стены и новые дороги", ["wall", "wall-teeth", "rail", "rail-dash", "road"], true],
  points: ["Базы, заводы, города", ["points"], true],
  power: ["⚡ Электричество", [], true], food: ["🌾 Поля, хлеб", [], true], fuel: ["🛢 Нефть и газ", [], false], dig: ["⛏ Руда, уголь, соль", [], false], works: ["🏭 Заводы", [], false],
  oldcity: ["Старые города", ["old-city"], true],
  oldroad: ["Дороги", ["old-road", "old-road-edge"], true],
  oldrail: ["Железные дороги", ["old-rail", "old-rail-edge"], true],
  oldland: ["Старые границы и страны", ["old-border", "old-country"], true],
};
const API = location.hostname === "localhost" && !location.search ? "/map" : "https://icy-hawk.hostedbyfps.com/map"; // бот: хранит карту и проверяет, кто админ
const LOCAL = location.hostname === "localhost" && new URLSearchParams(location.search).has("edit"); // редактор для разработки, без сохранения
// подпись Telegram; у кнопки под полем ввода её нет, поэтому админам бот кладёт в адрес свой ключ
const INIT = tg && tg.initData || (location.hash.match(/[#&?]k=(\d+\.\w+)/) || [])[1] || "", DRAFT = "ew-map-draft2", LAST = "ew-map-last", OFF = "ew-map-off";
let canEdit = LOCAL, BASE = null, rev = 0, dirty = false; // BASE - карта с сервера, от неё считаем свои правки
let began = null; // {at, map}: карта на момент, когда взялся править
let D, map, world, editing = false, tool = null, sel = null, vert = null, undo = [];

// ---------- высоты и вода ----------
const RAD = Math.PI / 180, heights = new Map();
function getHeights(z, x, y) {
  const k = `${z}/${x}/${y}`;
  if (heights.has(k)) return heights.get(k);
  const p = (async () => {
    const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${k}.png`);
    if (!r.ok) throw Error("высоты " + r.status);
    const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, 256, 256).data, h = new Float32Array(65536);
    for (let i = 0, j = 0; i < 65536; i++, j += 4) h[i] = d[j] * 256 + d[j + 1] + d[j + 2] / 256 - 32768;
    return h;
  })();
  heights.set(k, p);
  p.catch(() => heights.delete(k));
  if (heights.size > 160) heights.delete(heights.keys().next().value);
  return p;
}
function levelAt(lon, lat, spots = D.water.spots) { // уровень воды: общий + очаги; к краю очага плавно сходит на нет
  let v = D.water.base;
  const c = Math.cos(lat * RAD);
  for (const s of spots) { if (Math.abs(lat - s.lat) * 111 > s.r) continue; // очаг далеко
    const a = Math.sin((lat - s.lat) * RAD / 2), b = Math.sin((lon - s.lon) * RAD / 2);
    const km = 12742 * Math.asin(Math.min(1, Math.sqrt(a * a + c * Math.cos(s.lat * RAD) * b * b)));
    const t = 2.5 * (1 - km / s.r);
    if (t > 0) v += s.dh * (t >= 1 ? 1 : t * t * (3 - 2 * t));
  }
  return v;
}
const mix = (a, b, t) => a + (b - a) * t;
async function paintTile(url) {
  const m = url.match(/^(\w+):\/\/(\d+)\/(\d+)\/(\d+)/), kind = m[1], z = +m[2], x = +m[3], y = +m[4];
  const h = await getHeights(z, x, y), img = new ImageData(256, 256), o = img.data, n = 2 ** z, G = 33;
  const lats = Array.from({ length: G }, (_, i) => Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + i / (G - 1)) / n))) / RAD);
  const lvl = new Float32Array(G * G);
  if (kind === "water") for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) lvl[j * G + i] = levelAt((x + i / (G - 1)) / n * 360 - 180, lats[j]);
  const live = kind === "nature" && await wild(z, x, y, h);
  const cell = 156543 / n; // метров в пикселе у экватора
  for (let py = 0, i = 0; py < 256; py++) {
    const gy = py / 8, j0 = gy | 0, fy = gy - j0, lat = mix(lats[j0], lats[j0 + 1], fy);
    for (let px = 0; px < 256; px++, i++) {
      const e = h[i], k = i * 4;
      const dx = h[px < 255 ? i + 1 : i] - h[px ? i - 1 : i], dy = h[py < 255 ? i + 256 : i] - h[py ? i - 256 : i];
      const sh = Math.max(-1, Math.min(1, (dx + dy) / cell * (2 + z * .35)));
      if (live) {
        const s = 1 + sh * .4; o[k] = live[k] * s; o[k + 1] = live[k + 1] * s; o[k + 2] = live[k + 2] * s; o[k + 3] = 255;
      } else if (kind === "land") {
        const t = Math.min(1, Math.max(0, e) / 2600), s = 1 + sh * .34;
        const snow = Math.min(1, Math.max(0, (Math.abs(lat) - 50 + e / 450) / 18)) * .55;
        o[k] = mix(mix(112, 150, t), 196, snow) * s;
        o[k + 1] = mix(mix(113, 135, t), 203, snow) * s;
        o[k + 2] = mix(mix(88, 112, t), 205, snow) * s;
        o[k + 3] = 255;
      } else {
        const gx = px / 8, i0 = gx | 0, fx = gx - i0, q = j0 * G + i0;
        const d = mix(mix(lvl[q], lvl[q + 1], fx), mix(lvl[q + G], lvl[q + G + 1], fx), fy) - e;
        if (d <= 0) continue;
        const t = Math.min(1, d / 260), sea = Math.min(1, Math.max(0, -e) / 3500), s = 1 + sh * (e > 0 ? .16 : .1);
        o[k] = (e > 0 ? mix(58, 40, t) : mix(27, 14, sea)) * s; // затопленная суша светлее старого моря
        o[k + 1] = (e > 0 ? mix(122, 92, t) : mix(66, 38, sea)) * s;
        o[k + 2] = (e > 0 ? mix(146, 118, t) : mix(92, 58, sea)) * s;
        o[k + 3] = Math.min(255, 150 + d * 60);
      }
    }
  }
  return { data: await createImageBitmap(img) };
}
let waterV = 0, waterT;
function redrawWater() {
  clearTimeout(waterT);
  waterT = setTimeout(() => map.getSource("water").setTiles([`water://{z}/{x}/{y}?${++waterV}`]), 250);
}

// ---------- рисунки ----------
function icon(name, size, draw) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d"); draw(g);
  if (map.hasImage(name)) map.removeImage(name);
  map.addImage(name, g.getImageData(0, 0, size, size), { pixelRatio: 2 });
}
const color = f => (D.factions[f] || {}).color || "#5d6b77";
function makeIcons() {
  const hatch = (name, col, w) => icon(name, 32, g => {
    g.strokeStyle = col; g.lineWidth = w;
    for (const s of [-32, 0, 32]) { g.beginPath(); g.moveTo(s - 4, 36); g.lineTo(s + 36, -4); g.stroke(); }
  });
  hatch("p-anarchy", "rgba(12,14,16,.75)", 9);
  hatch("p-rad", "rgba(196,255,56,.6)", 4);
  icon("p-mines", 32, g => { g.fillStyle = "rgba(255,120,60,.85)"; for (const p of [8, 24]) { g.beginPath(); g.arc(p, p, 4, 0, 7); g.fill(); } });
  for (const k in ICONS) for (const f of ["", ...Object.keys(D.factions)]) icon(`${k}:${f}`, 60, g => {
    g.beginPath(); g.arc(30, 30, 26, 0, 7); g.fillStyle = color(f); g.fill(); g.lineWidth = 4; g.strokeStyle = "#10181f"; g.stroke();
    g.translate(13.2, 13.2); g.scale(1.4, 1.4);
    const p = new Path2D(ICONS[k]);
    g.strokeStyle = "rgba(16,24,31,.55)"; g.lineWidth = 1.2; g.stroke(p); g.fillStyle = "#fff"; g.fill(p, "evenodd");
  });
}

// ---------- вода и объекты ----------
let wet = new Set(), wetRun = 0;
async function depthAt([lon, lat]) { // сколько метров воды; меньше нуля - суша
  const n = 256, x = ((lon + 180) / 360 % 1 + 1) % 1 * n, y = (.5 - Math.asinh(Math.tan(lat * RAD)) / 2 / Math.PI) * n; // плитка z8, около 300-600 м на пиксель
  const h = await getHeights(8, x | 0, y | 0);
  return levelAt(lon, lat) - h[((y % 1) * 256 | 0) * 256 + ((x % 1) * 256 | 0)];
}
const isWet = async p => await depthAt(p) > 0;
async function findWet() { // затопленные точки игрокам не показываем, админ видит их в редакторе
  const run = ++wetRun, pts = D.items.filter(i => shapeOf(i) === "point");
  const res = await Promise.all(pts.map(i => isWet(i.g).catch(() => false)));
  if (run !== wetRun) return;
  wet = new Set(pts.filter((_, i) => res[i]).map(i => i.id)); render();
}
function fixData(m) { m.rel ||= { ...REL }; m.gone ||= {}; m.gone.road ||= []; m.gone.rail ||= []; m.cut ||= {}; return m; } // в исходной карте этого нет

// ---------- данные на карту ----------
const fc = features => ({ type: "FeatureCollection", features });
const feat = (type, coordinates, properties) => ({ type: "Feature", properties, geometry: { type, coordinates } });
const shapeOf = it => KINDS[it.t][0];
function centre(g) { // середина самого большого куска - сюда подпись
  let best = null, size = 0;
  for (const p of g) {
    let a = 0, x = 0, y = 0; const r = p[0];
    for (let i = 0; i < r.length; i++) {
      const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length], c = x1 * y2 - x2 * y1;
      a += c; x += (x1 + x2) * c; y += (y1 + y2) * c;
    }
    if (Math.abs(a) > size) { size = Math.abs(a); best = [x / 3 / a, y / 3 / a]; }
  }
  return best;
}
let lands = [], terrs = []; // подписи территорий (по ним ищем земли фракции) и сами территории
const names = () => { // земля может уходить за край экрана: подпись ставим на видимый кусок
  if (!map.getSource("name") || map.getZoom() >= 8) return;
  const b = map.getBounds(), w = Math.max(b.getWest(), -168), e = Math.min(b.getEast(), 190), s = Math.max(b.getSouth(), -80), n = Math.min(b.getNorth(), 84), out = [];
  for (const l of lands) {
    const part = l.g.filter(p => !(p[0].some(q => q[0] < -169) && p[0].some(q => q[0] > -169 && q[0] < 0))), // Аляску режет Берингов пролив
      g = w < e ? combine(COMMON, part, toPaths([[[[w, s], [e, s], [e, n], [w, n]]]])) : [];
    out.push(g.length ? { ...l, geometry: { type: "Point", coordinates: centre(g) } } : l);
  }
  map.getSource("name").setData(fc(out.map(({ g, ...f }) => f)));
};
function render() { boxes = new WeakMap();
  const terr = [], zone = [], line = [], point = [], name = [], plant = [];
  for (const f in D.factions) {
    const own = world.objects.countries.geometries.filter(c => D.countries[c.id] === f);
    if (!own.length) continue;
    let g = topojson.merge(world, own).coordinates;
    if ((D.cut[f] || []).length) g = combine(MINUS, g, toPaths(D.cut[f]));
    if (!g.length) continue;
    terr.push(feat("MultiPolygon", g, { color: color(f), f }));
    name.push({ ...feat("Point", centre(g), { name: D.factions[f].name, f }), g });
  }
  for (const it of D.items) {
    const p = { id: it.id, t: it.t, f: it.f || "", name: it.name || "", color: color(it.f), icon: `${it.t}:${D.factions[it.f] ? it.f : ""}` };
    if (shapeOf(it) === "area") {
      const shape = it.g.map(q => q.map(r => [...r, r[0]])); if (it.t !== "rad" || editing || !radKnown(it)) (it.t === "terr" ? terr : zone).push(feat("MultiPolygon", shape, p)); // силу такой зоны рисует rad.json
      const label = it.name || (D.factions[it.f] || {}).name, at = it.t === "terr" && label && centre(it.g);
      if (at) name.push({ ...feat("Point", at, { name: label, f: it.f }), g: shape });
    } else if (shapeOf(it) === "line") line.push(feat("LineString", it.g, p));
    else if (editing || !wet.has(it.id)) { const k = !editing && plantOf(it); if (!k) point.push(feat("Point", it.g, p)); else if (LAYERS[k][2]) plant.push(feat("Point", it.g, { ...p, c: STATES[it.state] || STATES["не решено"], name: p.name + (it.state && it.state !== "работает" ? `\n${it.state}` : "") })); }
  }
  lands = name; terrs = terr; for (const [k, v] of Object.entries({ terr, zone, line, point, plant })) map.getSource(k).setData(fc(v));
  names(); showSky(way && !!REACH[mode]);
  renderEdit();
}
function changed(water) {
  setDirty(true); render(); if (water) { redrawWater(); findWet(); }
}
function setDirty(on) {
  dirty = on; $("bSave").hidden = !on || !canEdit;
  if (tg && tg.isVersionAtLeast("6.2")) on ? tg.enableClosingConfirmation() : tg.disableClosingConfirmation();
  try { on ? localStorage.setItem(DRAFT, JSON.stringify({ rev, base: BASE, map: D, began })) : localStorage.removeItem(DRAFT); } catch { /* нет места - останется без черновика */ }
}
async function api(method, body, path = "") {
  const r = await fetch(API + path, { method, headers: { ...(INIT && { "X-Init": INIT }), ...(body && { "Content-Type": "application/json" }) }, body, signal: AbortSignal.timeout(method === "GET" ? 8000 : 40000) });
  return [r.status, await r.json()];
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function mergeMaps(base, mine, theirs) { // что менял я - моё, остальное - с сервера
  const keys = (b, m, t) => {
    const out = {};
    for (const k of new Set([...Object.keys(t), ...Object.keys(m)])) { const v = same(m[k], b[k]) ? t[k] : m[k]; if (v !== undefined) out[k] = v; }
    return out;
  };
  const byId = l => Object.fromEntries(l.map(x => ["_" + x.id, x])), list = (b, m, t) => Object.values(keys(byId(b), byId(m), byId(t)));
  return {
    ...theirs, factions: keys(base.factions, mine.factions, theirs.factions), countries: keys(base.countries, mine.countries, theirs.countries),
    cut: keys(base.cut, mine.cut, theirs.cut), gone: keys(base.gone, mine.gone, theirs.gone), items: list(base.items, mine.items, theirs.items), rel: keys(base.rel || {}, mine.rel || {}, theirs.rel || {}),
    water: { base: mine.water.base === base.water.base ? theirs.water.base : mine.water.base, spots: list(base.water.spots, mine.water.spots, theirs.water.spots) },
  };
}
const clone = m => JSON.parse(JSON.stringify(m));
function adopt(r, m) { rev = r; BASE = clone(fixData(m)); }
function swap(next) { D = next; makeIcons(); changed(true); redrawWays(); setDirty(!same(D, BASE)); }
async function saveMap() {
  const b = $("bSave"); if (b.disabled) return; b.disabled = true; hint("Сохраняю...");
  try {
    for (let i = 0; i < 4; i++) {
      const sent = JSON.stringify(D), [code, j] = await api("POST", JSON.stringify({ rev, map: D }));
      if (code === 409) {
        const theirs = fixData(j.map), next = mergeMaps(BASE, D, theirs); if (began) began.map = mergeMaps(BASE, began.map, theirs);
        adopt(j.rev, theirs); swap(next); undo = []; $("bUndo").hidden = true; if (editing) editSheet(); continue;
      }
      if (code !== 200) return hint(j.error || "Не сохранилось, попробуй ещё раз");
      adopt(j.rev, JSON.parse(sent)); setDirty(JSON.stringify(D) !== sent);
      return hint("Сохранено. Карта обновилась у всех");
    }
    hint("Карту сейчас меняет кто-то ещё. Попробуй ещё раз");
  } catch { hint("Бот не отвечает. Правки остались на этом устройстве, попробуй позже"); } finally { b.disabled = false; }
}
function remember() { undo.push(JSON.stringify(D)); if (undo.length > 40) undo.shift(); $("bUndo").hidden = !editing; }

const wait = ms => new Promise(r => setTimeout(r, ms));
async function askBot() { // связь с хостингом бывает плохой: спрашиваем, пока не ответит
  for (;; await wait(3000)) try { const [code, j] = await api("GET"); if (code === 200) return j; } catch { /* ещё раз */ }
}
function take(j, stock) {
  canEdit = !!j.can; adopt(j.rev, j.map || stock); D = clone(BASE); $("bEdit").hidden = !canEdit; if (!canEdit) return;
  try { // несохранённое с прошлого раза; если карту с тех пор изменили - складываем
    const d = JSON.parse(localStorage.getItem(DRAFT)); if (!d) return;
    const fit = m => d.rev === rev ? m : mergeMaps(d.base, m, BASE);
    D = fit(d.map); began = d.began ? { at: d.began.at, map: fit(d.began.map) } : { at: 0, map: clone(BASE) };
    setDirty(true); hint("Есть твои несохранённые правки. Нажми дискету, чтобы сохранить для всех");
  } catch (e) { console.warn(e); localStorage.removeItem(DRAFT); }
}
let freshAt = Date.now();
async function fresh() { // перед расчётом пути: вдруг админ поменял карту, пока она открыта
  if (LOCAL || editing || dirty || Date.now() - freshAt < 60000) return;
  try { const r = await Promise.race([api("GET"), wait(3000)]); if (!r || r[0] !== 200) return; freshAt = Date.now(); if (r[1].rev === rev || !r[1].map || editing) return; adopt(r[1].rev, r[1].map); D = clone(BASE); makeIcons(); render(); redrawWater(); findWet(); redrawWays(); } catch { /* считаем по той, что есть */ }
}
async function start() {
  const bot = LOCAL ? Promise.resolve({ rev: 0, can: true }) : askBot();
  const [live, stock, w] = await Promise.all([Promise.race([bot, wait(4000)]), fetch("data.json", { cache: "no-cache" }).then(r => r.json()), loadWorld(), loadRad()]);
  world = w;
  const keep = j => { try { if (j.map) localStorage.setItem(LAST, JSON.stringify({ rev: j.rev, map: j.map })); } catch { /* нет места */ } };
  if (live) { keep(live); take(live, stock); }
  else { // бот молчит - показываем последнюю виденную карту, его ответ подставим, когда дойдёт
    let last = null; try { last = JSON.parse(localStorage.getItem(LAST)); } catch { /* нет */ }
    take(last || { rev: 0 }, stock); hint("Бот пока не отвечает, карта может быть старой. Пробую ещё...");
    bot.then(j => { const show = () => { makeIcons(); render(); redrawWater(); findWet(); redrawWays(); }; hint(""); keep(j); take(j, stock); map.getSource("terr") ? show() : map.once("load", show); });
  }
  await drawMap();
}
const loadWorld = async () => (await fetch("lib/countries-50m.json")).json();
async function drawMap() {
  maplibregl.addProtocol("land", r => paintTile(r.url)); maplibregl.addProtocol("nature", r => paintTile(r.url)); maplibregl.addProtocol("water", r => paintTile(r.url));
  maplibregl.addProtocol("ways", (r, a) => wayTile(r.url, a.signal));
  const ru = ["coalesce", ["get", "name:ru"], ["get", "name:latin"], ["get", "name"]];
  const empty = () => ({ type: "geojson", data: fc([]) });
  const raster = k => ({ type: "raster", tiles: [`${k}://{z}/{x}/{y}`], tileSize: 256, maxzoom: 11 });
  const text = (size, extra) => ({ "text-font": ["Noto Sans Bold"], "text-size": size, "text-max-width": 8, ...extra });
  const old = (id, type, layer, rest) => ({ id, type, source: "old", "source-layer": layer, ...rest });
  const way = (id, layer, paint) => ({ id, type: "line", source: "ways", "source-layer": layer, layout: { "line-join": "round" }, paint });
  const zoomed = (...s) => ["interpolate", ["linear"], ["zoom"], ...s];
  const CITY = { filter: ["match", ["get", "class"], ["residential", "commercial", "industrial", "retail", "suburb", "quarter", "neighbourhood"], true, false], layout: { visibility: "none" } };
  map = window.map_ = new maplibregl.Map({
    container: "map", center: innerWidth < 760 ? [23, 56] : [32, 55], zoom: innerWidth < 760 ? 2.45 : 3, minZoom: .3, maxZoom: 14, maxPitch: 0, dragRotate: false, attributionControl: { compact: true },
    style: {
      version: 8, glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
      sources: {
        land: { ...raster("land"), attribution: "Высоты: Mapzen, AWS Terrain Tiles" }, water: raster("water"), nature: { ...raster("nature"), attribution: "Природа: NASA GIBS, MODIS" },
        old: { type: "vector", url: "https://tiles.openfreemap.org/planet" }, ways: { type: "vector", tiles: ["ways://{z}/{x}/{y}"], minzoom: 4, maxzoom: 14 },
        terr: empty(), zone: empty(), line: empty(), point: empty(), name: empty(), edit: empty(), way: empty(), sky: empty(), plant: { type: "geojson", data: fc([]), cluster: true, clusterRadius: 38, clusterMaxZoom: 5 }, ...radMap && { rad: { type: "image", url: "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==", coordinates: radPlace() } },
        countries: { type: "geojson", data: topojson.feature(world, world.objects.countries) },
      },
      layers: [
        { id: "bg", type: "background", paint: { "background-color": "#0e2433" } },
        { id: "land", type: "raster", source: "land", paint: { "raster-fade-duration": 0 } },
        { id: "nature", type: "raster", source: "nature", layout: { visibility: "none" }, paint: { "raster-fade-duration": 0 } },
        old("city-glow", "line", "landuse", { ...CITY, paint: { "line-color": "#ff9632", "line-opacity": zoomed(6.5, .55, 8.5, 0), "line-width": zoomed(4, 4, 9, 9), "line-blur": zoomed(4, 4, 9, 9) } }),
        old("city-area", "fill", "landuse", { ...CITY, paint: { "fill-color": "#ffe296", "fill-opacity": zoomed(6, .9, 9, .5), "fill-antialias": false } }),
        old("city-house", "fill", "building", { minzoom: 13, layout: { visibility: "none" }, paint: { "fill-color": "#6b5636", "fill-outline-color": "#2f2618" } }),
        { id: "terr-fill", type: "fill", source: "terr", paint: { "fill-color": ["get", "color"], "fill-opacity": .5 } },
        ...radMap ? [{ id: "rad-force", type: "raster", source: "rad", paint: { "raster-fade-duration": 0 } }] : [],
        { id: "zone-fill", type: "fill", source: "zone", paint: { "fill-pattern": ["concat", "p-", ["get", "t"]] } },
        { id: "country-hit", type: "fill", source: "countries", paint: { "fill-color": "#000", "fill-opacity": 0 } },
        old("old-lake", "fill", "water", { filter: ["!=", ["get", "class"], "ocean"], paint: { "fill-color": "#1b425c" } }),
        old("old-border", "line", "boundary", { filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]], paint: { "line-color": "#1a2026", "line-opacity": .55, "line-width": 1, "line-dasharray": [3, 2] } }),
        { id: "zone-line", type: "line", source: "zone", paint: { "line-color": ["match", ["get", "t"], "rad", "#c4ff38", "mines", "#ff783c", "#101417"], "line-width": 1.2, "line-opacity": .8 } },
        { id: "terr-edge", type: "line", source: "terr", layout: { visibility: "none", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-opacity": .45, "line-width": zoomed(2, 4, 8, 12) } },
        { id: "terr-line", type: "line", source: "terr", paint: { "line-color": ["get", "color"], "line-width": zoomed(2, 1.4, 8, 3.5) } },
        way("old-road-edge", "road", { "line-color": "#23282c", "line-opacity": .6, "line-width": ["interpolate", ["linear"], ["zoom"], 4, ["case", ["get", "big"], 1.6, .8], 12, ["case", ["get", "big"], 6, 4]] }),
        way("old-road", "road", { "line-color": ["case", ["get", "big"], "#f0cf86", "#d9cfb2"], "line-width": ["interpolate", ["linear"], ["zoom"], 4, ["case", ["get", "big"], .9, .4], 12, ["case", ["get", "big"], 4, 2.4]] }),
        way("old-rail-edge", "rail", { "line-color": "#15191d", "line-width": zoomed(8, 1.8, 14, 4) }),
        way("old-rail", "rail", { "line-color": "#e9ecee", "line-width": zoomed(8, .9, 14, 2.2), "line-dasharray": [4, 4] }),
        way("ghost-road", "road_gone", { "line-color": "#ff5a4d", "line-opacity": .85, "line-width": zoomed(4, 1.2, 12, 3), "line-dasharray": [2, 1.5] }),
        way("ghost-rail", "rail_gone", { "line-color": "#ff5a4d", "line-opacity": .85, "line-width": zoomed(8, 1.6, 14, 3.5), "line-dasharray": [2, 1.5] }),
        { id: "road", type: "line", source: "line", filter: ["==", ["get", "t"], "road"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffd98a", "line-width": 3 } },
        { id: "rail", type: "line", source: "line", filter: ["==", ["get", "t"], "rail"], paint: { "line-color": "#0f1418", "line-width": 5 } },
        { id: "rail-dash", type: "line", source: "line", filter: ["==", ["get", "t"], "rail"], paint: { "line-color": "#f2f2f2", "line-width": 2.4, "line-dasharray": [3, 3] } },
        { id: "wall", type: "line", source: "line", filter: ["==", ["get", "t"], "wall"], layout: { "line-join": "round" }, paint: { "line-color": "#10161b", "line-width": 7 } },
        { id: "wall-teeth", type: "line", source: "line", filter: ["==", ["get", "t"], "wall"], paint: { "line-color": ["get", "color"], "line-width": 4.5, "line-dasharray": [1.4, .6] } },
        { id: "water", type: "raster", source: "water", paint: { "raster-fade-duration": 0 } },
        { id: "sky-fill", type: "fill", source: "sky", filter: ["!=", ["geometry-type"], "Point"], paint: { "fill-color": ["match", ["get", "n"], 3, SKY[3][2], 2, SKY[2][2], SKY[1][2]], "fill-opacity": ["case", ["to-boolean", ["get", "quiet"]], 0, ["==", ["get", "n"], 3], .35, .3] } },
        { id: "sky-dot", type: "circle", source: "sky", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": 19, "circle-color": SKY[3][2], "circle-opacity": .35, "circle-stroke-color": SKY[3][2], "circle-stroke-width": 2 } },
        { id: "sky-line", type: "line", source: "sky", filter: ["all", ["==", ["get", "n"], 3], ["!=", ["geometry-type"], "Point"]], paint: { "line-color": "#ff5a4d", "line-width": 1.6, "line-dasharray": [2, 1.5] } },
        { id: "way-edge", type: "line", source: "way", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#10161b", "line-width": 9 } },
        { id: "way-line", type: "line", source: "way", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["case", ["has", "risk"], "#ff5a4d", "#5ec8ff"], "line-width": 5 } },
        old("old-country", "symbol", "place", { filter: ["==", ["get", "class"], "country"], maxzoom: 6, layout: text(zoomed(2, 10, 5, 15), { "text-field": ru }), paint: { "text-color": "#d9d6c6", "text-opacity": .75, "text-halo-color": "#20262b", "text-halo-width": 1 } }),
        old("old-city", "symbol", "place", { minzoom: 3.5, filter: ["match", ["get", "class"], ["city", "town"], true, false], layout: text(12, { "text-field": ru, "text-font": ["Noto Sans Regular"], "symbol-sort-key": ["get", "rank"], "text-padding": 10 }), paint: { "text-color": "#f3f1e6", "text-halo-color": "#20262b", "text-halo-width": 1.2 } }),
        { id: "terr-name", type: "symbol", source: "name", maxzoom: 8, layout: text(zoomed(2, 12, 6, 20), { "text-field": ["get", "name"], "text-transform": "uppercase", "text-letter-spacing": .06, "text-variable-anchor": ["center", "bottom", "top", "left", "right"], "text-radial-offset": 2.6 }), paint: { "text-color": "#fff", "text-halo-color": "#10161b", "text-halo-width": 1.8 } },
        { id: "points", type: "symbol", source: "point", layout: { "icon-image": ["get", "icon"], "icon-size": zoomed(2, .6, 6, 1), "icon-allow-overlap": true, ...text(12, { "text-field": ["step", ["zoom"], "", 4, ["get", "name"]], "text-anchor": "top", "text-offset": [0, 1.3], "text-optional": true }) }, paint: { "text-color": "#fff", "text-halo-color": "#10161b", "text-halo-width": 1.6 } },
        { id: "plants-many", type: "circle", source: "plant", filter: ["has", "point_count"], paint: { "circle-radius": 13, "circle-color": "#202c38", "circle-stroke-color": "#93a5b3", "circle-stroke-width": 2 } },
        { id: "plants-text", type: "symbol", source: "plant", filter: ["has", "point_count"], layout: text(12, { "text-field": ["to-string", ["get", "point_count"]], "text-font": ["Noto Sans Bold"], "text-allow-overlap": true }), paint: { "text-color": "#fff" } },
        { id: "plants-ring", type: "circle", source: "plant", filter: ["!", ["has", "point_count"]], paint: { "circle-radius": zoomed(2, 11, 6, 17), "circle-color": ["get", "c"] } },
        { id: "plants", type: "symbol", source: "plant", filter: ["!", ["has", "point_count"]], layout: { "icon-image": ["get", "icon"], "icon-size": zoomed(2, .6, 6, .95), "icon-allow-overlap": true, ...text(12, { "text-field": ["step", ["zoom"], "", 5, ["get", "name"]], "text-anchor": "top", "text-offset": [0, 1.4], "text-optional": true }) }, paint: { "text-color": "#fff", "text-halo-color": "#10161b", "text-halo-width": 1.6 } },
        { id: "edit-line", type: "line", source: "edit", filter: ["all", ["==", ["geometry-type"], "LineString"], ["!", ["has", "k"]]], paint: { "line-color": "#fff", "line-width": 2, "line-dasharray": [2, 1.5] } },
        { id: "edit-brush", type: "line", source: "edit", filter: ["all", ["==", ["geometry-type"], "LineString"], ["has", "k"]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "c"], "line-opacity": .5, "line-width": ["get", "w"] } },
        { id: "edit-dab", type: "circle", source: "edit", filter: ["all", ["==", ["geometry-type"], "Point"], ["has", "w"]], paint: { "circle-color": ["get", "c"], "circle-opacity": .5, "circle-radius": ["/", ["get", "w"], 2] } },
        { id: "edit-mid", type: "circle", source: "edit", filter: ["==", ["get", "k"], "mid"], minzoom: 4, paint: { "circle-radius": 4, "circle-color": "#17212b", "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 } },
        { id: "edit-vert", type: "circle", source: "edit", filter: ["match", ["get", "k"], ["vert", "spot"], true, false], paint: { "circle-radius": ["case", ["get", "on"], 9, 6], "circle-color": ["case", ["get", "on"], "#e8b800", "#fff"], "circle-stroke-color": "#17212b", "circle-stroke-width": 2 } },
      ],
    },
  });
  map.touchZoomRotate.disableRotation();
  map.on("error", e => console.warn(e.error && e.error.message));
  map.on("load", () => { document.querySelector(".maplibregl-ctrl-attrib").classList.remove("maplibregl-compact-show"); makeIcons(); for (const k in LAYERS) showLayer(k); showGhosts(); render(); findWet(); openLink(); firstTime(); try { sessionStorage.removeItem("ew-again"); } catch { /* нет хранилища */ } if (radMap) radPicture().then(r => map.getSource("rad").updateImage(r)); });
  map.on("moveend", names);
  map.on("click", onTap);
  for (const ev of ["mousedown", "touchstart"]) map.on(ev, startDrag);
}

// ---------- нажатия ----------
const box = p => [[p.x - 9, p.y - 9], [p.x + 9, p.y + 9]];
const item = id => D.items.find(i => i.id === id);
const spot = id => D.water.spots.find(s => s.id === id);
const near = e => [+e.lngLat.lng.toFixed(3), +e.lngLat.lat.toFixed(3)];
let dragged = false;
function onTap(e) {
  if (dragged) { dragged = false; return; }
  const mode = tool && tool.mode;
  if (mode === "new") return addTap(near(e));
  if (mode === "put") return putAt(near(e));
  if (mode === "country") {
    const c = map.queryRenderedFeatures(e.point, { layers: ["country-hit"] })[0]; if (!c) return;
    const id = String(c.id).padStart(3, "0"); remember();
    if (D.countries[id] === tool.f) delete D.countries[id];
    else if (tool.f) { // отдали целиком - прежние вырезы кистью внутри неё не в счёт
      D.countries[id] = tool.f; const own = topojson.feature(world, world.objects.countries.geometries.find(g => g.id === c.id)).geometry;
      if ((D.cut[tool.f] || []).length) D.cut[tool.f] = combine(MINUS, D.cut[tool.f], toPaths(own.type === "Polygon" ? [own.coordinates] : own.coordinates));
    }
    return changed();
  }
  if (mode === "water") {
    const s = map.queryRenderedFeatures(box(e.point), { layers: ["edit-vert"] })[0];
    return s ? spotForm(s.properties.id) : addSpot(near(e));
  }
  if (mode) return;
  if (wx.on) { hereAt(null); return push(weatherView(near(e))); } // точку не ставим: погода открывается отдельной страницей
  if (!editing) {
    const h = map.queryRenderedFeatures(box(e.point), { layers: map.getLayer("who") ? ["who", "plants-many"] : ["plants-many"] })[0];
    if (h && h.layer.id === "who") return oneEnd() ? place(h.geometry.coordinates) : tapWho(h);
    if (h) return map.easeTo({ center: h.geometry.coordinates, zoom: Math.min(6.2, map.getZoom() + 2) });
  }
  const see = (layers, exact) => map.queryRenderedFeatures(exact ? e.point : box(e.point), { layers });
  for (const layers of [["points", "plants"], ["wall", "rail", "road"], ["zone-fill", "terr-fill"]]) {
    if (!editing && layers[1] !== "plants") { if (way && see(["way-line"]).length) return hereAt(null), wayView(); if (layers[1] === "terr-fill") break; }
    const far = x => { if (x.geometry.type !== "Point") return 0; const p = map.project(x.geometry.coordinates); return Math.hypot(p.x - e.point.x, p.y - e.point.y); };
    const hit = see(layers, layers[1] === "terr-fill").filter(x => x.properties.id).sort((p, q) => far(p) - far(q))[0];
    if (hit) return editing ? itemForm(hit.properties.id) : card(item(hit.properties.id), layers[1] !== "plants" && near(e));
  }
  if (editing) return;
  const town = see(["old-city"])[0]; place(town ? town.geometry.coordinates : near(e), null, town && { name: town.properties["name:ru"] || town.properties["name:latin"] || town.properties.name, c: town.properties.class, at: town.geometry.coordinates, km: 0 });
}

// ---------- окно снизу ----------
function el(tag, props = {}, ...kids) { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(k => k != null)); return n; }
const PEEK = 142; // столько видно у свёрнутого окна: название и кнопки маршрута
const tall = {}; let sheetKind = ""; // высоту, выбранную пальцем, помним отдельно для места и для пути
function setTall(h) { $("sheet").style.maxHeight = h ? h + "px" : ""; tall[sheetKind] = h; }
function keepTall(kind) { sheetKind = kind; setTall(tall[kind] || 0); }
{ // ручка сверху: тянуть или просто нажать
  const g = $("grip"), s = $("sheet"), flip = () => setTall(s.offsetHeight > PEEK + 4 ? PEEK : 0); let y0 = null, h0 = 0, went = false;
  g.onpointerdown = e => { y0 = e.clientY; h0 = s.offsetHeight; went = false; g.setPointerCapture(e.pointerId); };
  g.onpointermove = e => { if (y0 === null) return; const d = y0 - e.clientY; if (Math.abs(d) > 5) went = true; if (went) setTall(Math.max(PEEK, Math.min(innerHeight - parseFloat(getComputedStyle(s).bottom) - 70, h0 + d))); };
  g.onpointerup = () => { if (y0 === null) return; y0 = null; if (!went) flip(); else if (s.offsetHeight < PEEK + 50) setTall(PEEK); }; g.onpointercancel = () => { y0 = null; };
  g.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } };
}
function sheet(...kids) { onWay = false; sheetKind = ""; setTall(0); $("body").inert = false; $("body").replaceChildren(...kids.filter(k => k != null)); $("sheet").hidden = false; $("sheet").scrollTop = 0; }
function hint(t) { $("hint").textContent = t || ""; $("hint").hidden = !t; if (t && t === wayHint()) $("hint").append(bt("Отмена", dropWay)); }
function close() {
  $("sheet").hidden = true; $("body").inert = false; tool = sel = vert = null; asked++; hereAt(null); glow(""); showGhosts(); for (const k of ["oldroad", "oldrail"]) showLayer(k);
  hint(editing ? "Нажми на объект, чтобы изменить" : wayHint()); renderEdit();
}
const bt = (t, f, cls) => el("button", { textContent: t, onclick: f, className: cls || "" });
const row = (...k) => el("div", { className: "row" }, ...k);
const key = (c, t) => el("div", { className: "key" }, el("span", { className: "sw", style: `background:${c}` }), t);
const card = (it, at) => editing ? itemForm(it.id) : place(at || middle(it), it);
function lift(at) { // окно снизу не должно закрывать место, о котором говорит
  if (innerWidth >= 760 || $("sheet").hidden) return;
  const y = map.project(at).y, top = $("sheet").offsetTop; if (y > top - 30) map.panBy([0, y - top / 2 - 30]);
}
function firstTime() {
  try { if (localStorage.getItem("ew-map-seen")) return; localStorage.setItem("ew-map-seen", "1"); } catch { return; }
  if ($("hint").hidden && $("sheet").hidden) hint("Нажми на любое место, чтобы узнать, что там");
}
function showLayer(k) { for (const i of LAYERS[k][1]) if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", LAYERS[k][2] ? "visible" : "none"); if (k === "nature" || k === "terr") showNature(); if (PLANTS[k] && terrs.length) render(); }
try { for (const k of JSON.parse(localStorage.getItem(OFF))) { const on = k[0] === "+", l = LAYERS[on ? k.slice(1) : k]; if (l) l[2] = on; } } catch { /* ничего не меняли */ } // "+" - включено
const keepLayers = () => { try { localStorage.setItem(OFF, JSON.stringify(Object.keys(LAYERS).map(k => (LAYERS[k][2] ? "+" : "") + k))); } catch { /* нет места */ } };
function picture(k) { // значок как на карте
  const { data, width, height } = map.getImage(`${k}:`).data, c = el("canvas", { width, height }); c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
  return el("img", { src: c.toDataURL(), alt: "" });
}
function layerBox(k, then) {
  const c = el("input", { type: "checkbox", checked: LAYERS[k][2] }); c.onchange = () => { LAYERS[k][2] = c.checked; showLayer(k); keepLayers(); if (then) then(); };
  return el("label", { className: "chk" }, c, LAYERS[k][0]);
}
function layersSheet() {
  const used = Object.keys(ICONS).filter(k => D.items.some(i => i.t === k && !wet.has(i.id)));
  sheet(el("h2", { textContent: "Карта" }), el("h3", { textContent: "Что показывать" }), ...Object.keys(LAYERS).filter(k => k !== "nature" && !PLANTS[k]).map(k => layerBox(k)), layerBox("nature", layersSheet),
    ...D.items.some(plantOf) ? [el("h3", { textContent: "Чем живут фракции" }), ...Object.keys(PLANTS).map(k => layerBox(k))] : [], bt("✈️ Где опасно летать", skyView),
    el("h3", { textContent: "Фракции" }), el("p", { className: "dim", textContent: "Нажми на фракцию, чтобы увидеть её земли" }), ...factionRows(),
    ...D.items.some(plantOf) ? [el("h3", { textContent: "Станции, поля и заводы" }), el("p", { className: "dim", textContent: "Число в тёмном кружке - сколько мест рядом, в светлом - сколько персонажей. Кольцо вокруг значка - состояние:" }), ...Object.entries(STATES).map(([t, c]) => key(c, t))] : [],
    ...LAYERS.nature[2] ? [el("h3", { textContent: "Природа и города" }), ...Object.values(NATURE).map(([c, t]) => key(c, t)), el("p", { className: "dim", textContent: "Снимок довоенный: где стоят здания, видно, а живёт ли там кто-то, нет" })] : [],
    el("h3", { textContent: "Зоны" }), key("#111519", "Анархия, руины"), ...LEVELS.slice(1).map(([t, what, c]) => key(c, `Радиация ${t}: ${what}`)), key("#c4ff38", "Радиация, сила неизвестна"), key(SKY[3][2], "Закрытое небо: собьют"), key("#ff783c", "Минное поле"),
    key("#3a7a92", "Затопленная суша"), key("#1b425c", "Старые моря и озёра"),
    el("h3", { textContent: "Значки" }), ...used.map(k => el("div", { className: "key" }, picture(k), KINDS[k][1])));
}

// ---------- поиск ----------
function bounds(it) {
  const b = new maplibregl.LngLatBounds(); for (const r of rings(it)) for (const p of r) b.extend(p); return b;
}
const ALSO = { // как ещё ищут эти фракции
  trot: "красные россия урал сибирь", kar: "белые россия кавказ", scand: "скандинавия финляндия швеция норвегия", toten: "тотенйегер немцы германия дания австрия рейх",
  veil: "стража франция французы париж", rapg: "америка американцы штаты", angels: "ангелус",
};
function findSheet() {
  const q = textInput("", () => {}), f = fSelect("*", () => fill()), list = el("div"), old = el("div"), far = bt("🔎 Искать среди старых городов", () => oldSearch(q.value, old, far));
  f.options[0].textContent = "Ничьё"; f.prepend(el("option", { value: "*", textContent: "Все фракции" })); f.value = "*";
  const fill = () => {
    const t = q.value.trim().toLowerCase().replaceAll("ё", "е");
    const hit = D.items.filter(i => (f.value === "*" || (i.f || "") === f.value) && (editing || !wet.has(i.id))
      && [i.name, i.note, KINDS[i.t][1], (D.factions[i.f] || {}).name, ALSO[i.f]].join(" ").toLowerCase().replaceAll("ё", "е").includes(t));
    const own = Object.keys(D.factions).filter(k => (f.value === "*" || f.value === k) && `${D.factions[k].name} ${ALSO[k] || ""}`.toLowerCase().replaceAll("ё", "е").includes(t));
    list.replaceChildren(...own.map(k => el("button", { className: "key", onclick: () => { if (editing) $("bEdit").click(); close(); factionsView(k); } }, el("span", { className: "sw", style: `background:${color(k)}` }), "Фракция: " + D.factions[k].name)),
      ...hit.filter(i => i.t !== "terr").slice(0, 100).map(i => el("button", { className: "key", onclick: () => { map.fitBounds(bounds(i), { maxZoom: 8, padding: 60 }); card(i); } },
        el("span", { className: "sw", style: `background:${color(i.f)}` }), i.name || nameless(i))));
    old.replaceChildren(); if (!list.children.length) list.append(el("p", { className: "dim", textContent: "На карте ролки такого нет. Может, это старый город?" }));
  };
  const marks = D.items.filter(i => i.name && shapeOf(i) !== "line"), nameless = i => { const at = middle(i), n = marks.map(m => [dist(at, middle(m)), m.name]).sort((p, q) => p[0] - q[0])[0]; return KINDS[i.t][1] + (n && n[0] < 1500 ? `, рядом ${n[1]}` : ""); };
  q.placeholder = "Фракция, город, база"; q.oninput = fill; q.onkeydown = e => { if (e.key === "Enter") far.click(); };
  sheet(el("h2", { textContent: "Найти на карте" }), q, field("Чьё", f), list, old, far); fill();
}

// ---------- редактор ----------
const uid = () => Math.random().toString(36).slice(2, 9);
function editSheet() {
  close();
  const group = s => row(...Object.keys(KINDS).filter(k => KINDS[k][0] === s).map(k => bt(KINDS[k][1], () => newItem(k))));
  const head = t => el("h3", { textContent: t });
  sheet(el("h2", { textContent: "Редактор" }), el("p", { className: "dim", textContent: LOCAL ? "Режим разработки, сохранения нет." : "Правки увидят все, когда нажмёшь дискету." }),
    row(bt("Кисть и ластик", brushSheet, "on")), head("Поставить точку"), group("point"), head("Провести линию"), group("line"), head("Обвести зону"), group("area"),
    head("Мир"), row(bt("Вода", waterSheet), bt("Страны фракций", countrySheet), bt("Фракции", factionSheet), bt("Отношения", () => relSheet()), readyWhat() ? bt("Добавить: " + readyWhat(), addReady, "on") : null),
    head("Вернуть"), row(bt("Как было до правок", backSheet, "bad"), bt("История изменений", historySheet)), head("Файл"), row(bt("Скачать карту", saveFile)), head("Всё сделал"), row(bt("Закончить правку", () => $("bEdit").click())));
}
const noVeil = () => D.factions.veil && !D.items.some(i => i.t === "terr" && i.f === "veil"), noPlaces = () => A && !D.items.some(i => i.t !== "factory" && plantOf(i));
const readyWhat = () => [noVeil() && "земли Les Veilleurs", noPlaces() && "95 станций, полей и заводов"].filter(Boolean).join(" и ");
async function addReady(e) { // утверждённое на картинках 5, 20 и 21: земля и точки интереса одной правкой, сразу для всех
  const b = e.currentTarget, had = dirty; if (b.disabled) return; b.disabled = true; let l = [];
  if (noPlaces()) try { const r = await fetch("places.json"); if (!r.ok) throw 0; l = await r.json(); } catch { b.disabled = false; return hint("Список не загрузился. Проверь интернет и попробуй ещё раз"); }
  remember(); if (noVeil()) D.items.push({ id: uid(), t: "terr", name: "", f: "veil", note: "Париж, Сатори, Шартр, Орлеан и три АЭС: Ножан, Дампьер и Сен-Лоран.", g: [[[[2.33, 49.54], [3.22, 49.33], [3.74, 48.8], [3.74, 48.3], [3.11, 47.76], [2.51, 47.64], [1.48, 47.7], [1.01, 48.21], [1.06, 48.89], [1.42, 49.35], [2.33, 49.54]]]] });
  D.items.push(...l.map(x => ({ id: uid(), t: x.t, name: x.name, f: D.factions[x.f] ? x.f : "", note: x.why, g: [x.lon, x.lat], state: x.state }))); changed(); findWet(); if (editing) editSheet();
  had ? hint("Добавил. Нажми дискету, чтобы увидели все") : await saveMap(); // были свои правки - без спроса их не отправляем
}
function newItem(t) {
  close(); tool = { mode: "new", t, shape: KINDS[t][0], g: [] };
  hint(tool.shape === "point" ? "Нажми на карту, где поставить" : "Нажимай точки по очереди");
}
function addTap(at) {
  if (tool.shape === "point") return finish(at);
  tool.g.push(at); newSheet();
}
function newSheet() {
  renderEdit();
  const line = tool.shape === "line", n = tool.g.length;
  if (!n) { $("sheet").hidden = true; return; }
  sheet(el("h2", { textContent: `${KINDS[tool.t][1]}: точек ${n}` }), row(
    n >= (line ? 2 : 3) ? bt("Готово", () => finish(line ? tool.g : [[tool.g]]), "on") : null,
    bt("Убрать последнюю", () => { tool.g.pop(); newSheet(); }), bt("Отмена", editSheet)));
}
async function finish(g) {
  if (tool.shape === "point" && await isWet(g).catch(() => false)) return hint("Здесь вода. Поставь на сушу");
  if (!tool || tool.mode !== "new") return;
  remember(); const it = { id: uid(), t: tool.t, name: "", f: "", note: "", g, ...plantOf({ t: tool.t, state: "" }) && { state: "работает" } };
  D.items.push(it); tool = null; changed(); itemForm(it.id);
}
const field = (label, input) => el("label", {}, label, input);
function fSelect(val, set, must) {
  const s = el("select", {}, must ? "" : el("option", { value: "", textContent: "Ничьё" }), ...Object.entries(D.factions).map(([k, f]) => el("option", { value: k, textContent: f.name })));
  s.value = val || ""; s.onchange = () => set(s.value); return s;
}
function textInput(val, set, tag = "input", max = 80) {
  const i = el(tag, { maxLength: max }); i.value = val || ""; if (tag === "input") i.type = "text"; else i.rows = 3;
  i.onchange = () => set(i.value.trim()); return i;
}
function itemForm(id) {
  const it = item(id), set = k => v => { remember(); it[k] = v; changed(); };
  sel = id; tool = null; hint(""); renderEdit();
  sheet(el("h2", { textContent: KINDS[it.t][1] }), field("Название", textInput(it.name, set("name"))), field("Чьё", fSelect(it.f, set("f"))), PLANTS.works.includes(it.t) || plantOf(it) ? field("Состояние", stateSelect(it.state, set("state"))) : null,
    field("Описание", textInput(it.note, set("note"), "textarea", 600)),
    row(bt("Готово", editSheet, "on"), bt(shapeOf(it) === "point" ? "Переставить" : "Править точки", () => shapeMode(id)),
      bt("Удалить", () => { remember(); D.items = D.items.filter(i => i.id !== id); changed(); editSheet(); hint("Удалено. Стрелка справа вернёт"); }, "bad")));
  if (shapeOf(it) === "point") lift(it.g);
}
function stateSelect(now, set) { const s = el("select", { onchange: () => set(s.value) }, ...[...new Set([...Object.keys(STATES), now || "не решено"])].map(t => el("option", { value: t, textContent: t }))); s.value = now || "не решено"; return s; }
function shapeMode(id) {
  const point = shapeOf(item(id)) === "point";
  sel = id; tool = { mode: "shape" }; vert = null;
  hint(point ? "Перетащи точку" : "Тащи белые точки. Тёмные между ними добавляют новую");
  sheet(row(bt("Готово", () => itemForm(id), "on"), point ? null : bt("Убрать жёлтую точку", dropVert, "bad"))); renderEdit();
}
function rings(it) { const s = shapeOf(it); return s === "area" ? it.g.flat() : s === "line" ? [it.g] : [[it.g]]; }
function dropVert() {
  if (!vert) return hint("Сначала нажми на белую точку");
  const it = item(sel), r = rings(it)[vert[0]];
  if (r.length <= (shapeOf(it) === "line" ? 2 : 3)) return hint("Меньше точек нельзя. Удали объект целиком");
  remember(); r.splice(vert[1], 1); vert = null; changed();
}
function circle(s) { // круг очага воды на карте
  const d = s.r / 6371, la0 = s.lat * RAD, out = [];
  for (let a = 0; a <= 360; a += 6) {
    const la = Math.asin(Math.sin(la0) * Math.cos(d) + Math.cos(la0) * Math.sin(d) * Math.cos(a * RAD));
    out.push([s.lon + Math.atan2(Math.sin(a * RAD) * Math.sin(d) * Math.cos(la0), Math.cos(d) - Math.sin(la0) * Math.sin(la)) / RAD, la / RAD]);
  }
  return out;
}
function renderEdit() {
  if (!map || !map.getSource("edit")) return;
  const out = [], mode = tool && tool.mode;
  if (mode === "new") {
    if (tool.g.length > 1) out.push(feat("LineString", tool.shape === "area" ? [...tool.g, tool.g[0]] : tool.g, {}));
    for (const p of tool.g) out.push(feat("Point", p, { k: "vert", on: false }));
  } else if (mode === "shape" && item(sel)) {
    const it = item(sel), area = shapeOf(it) === "area";
    rings(it).forEach((r, a) => r.forEach((p, i) => {
      out.push(feat("Point", p, { k: "vert", a, i, on: !!vert && vert[0] === a && vert[1] === i }));
      const n = r[i + 1] || area && r[0];
      if (n) out.push(feat("Point", [(p[0] + n[0]) / 2, (p[1] + n[1]) / 2], { k: "mid", a, i }));
    }));
  } else if (mode === "water") for (const s of D.water.spots) {
    if (s.id === sel) out.push(feat("LineString", circle(s), {}));
    out.push(feat("Point", [s.lon, s.lat], { k: "spot", id: s.id, on: s.id === sel }));
  }
  map.getSource("edit").setData(fc(out));
}
function startDrag(e) {
  dragged = false;
  const many = e.originalEvent.touches && e.originalEvent.touches.length > 1;
  if (tool && tool.mode === "brush" && !brush.hand && !many && !e.originalEvent.button) return startStroke(e);
  if (many || !tool || tool.mode !== "shape" && tool.mode !== "water") return;
  const hits = map.queryRenderedFeatures(box(e.point), { layers: ["edit-vert", "edit-mid"] }), h = hits.find(x => x.properties.k !== "mid") || hits[0];
  if (!h) return;
  e.preventDefault();
  const q = h.properties, s = q.k === "spot" && spot(q.id), it = !s && item(sel);
  let moved = false;
  const move = ev => {
    const p = near(ev);
    if (!moved) {
      moved = true; remember();
      if (q.k === "mid") rings(it)[q.a].splice(++q.i, 0, p);
      if (!s) vert = [q.a, q.i];
    }
    if (s) [s.lon, s.lat] = p; else if (shapeOf(it) === "point") it.g = p; else rings(it)[q.a][q.i] = p;
    renderEdit();
  };
  const [go, end] = e.type === "mousedown" ? ["mousemove", "mouseup"] : ["touchmove", "touchend"];
  map.on(go, move);
  map.once(end, async () => {
    map.off(go, move);
    if (moved && it && shapeOf(it) === "point" && await isWet(it.g).catch(() => false)) {
      D = JSON.parse(undo.pop()); changed(); return hint("Там вода. Вернул на место");
    }
    if (moved) { dragged = true; changed(!!s); if (it) findWet(); setTimeout(() => dragged = false, 60); }
    else if (q.k === "vert") { vert = [q.a, q.i]; renderEdit(); }
  });
}
function range(label, val, min, max, step, unit, set) {
  const out = el("b", { textContent: `${val} ${unit}` }), i = el("input", { type: "range", min, max, step });
  i.value = val; let first = true;
  i.oninput = () => { if (first) { remember(); first = false; } out.textContent = `${i.value} ${unit}`; set(+i.value); changed(true); };
  i.onchange = () => first = true;
  return el("label", {}, label + " ", out, i);
}
function waterSheet() {
  tool = { mode: "water" }; sel = null; renderEdit(); hint("Нажми на карту, чтобы добавить свой уровень в этом месте");
  sheet(el("h2", { textContent: "Вода" }), range("Уровень моря во всём мире: +", D.water.base, 0, 120, 1, "м", v => D.water.base = v),
    el("p", { className: "dim", textContent: "Белые точки на карте: места, где воды больше или меньше, чем везде." }),
    ...D.water.spots.map(s => el("button", { className: "key", onclick: () => { map.easeTo({ center: [s.lon, s.lat] }); spotForm(s.id); } }, `${s.name || "Без названия"}: ${s.dh > 0 ? "+" : ""}${s.dh} м`)),
    bt("Назад", editSheet));
}
function addSpot([lon, lat]) { remember(); const s = { id: uid(), name: "", lon, lat, r: 300, dh: 50 }; D.water.spots.push(s); changed(true); spotForm(s.id); }
function spotForm(id) {
  const s = spot(id); sel = id; tool = { mode: "water" }; renderEdit(); hint("Точку можно перетащить");
  sheet(el("h2", { textContent: "Вода в этом месте" }), field("Название", textInput(s.name, v => { remember(); s.name = v; changed(); })),
    range("Радиус", s.r, 50, 3000, 10, "км", v => s.r = v), range("Выше или ниже общего уровня:", s.dh, -100, 3500, 5, "м", v => s.dh = v),
    row(bt("Готово", waterSheet, "on"), bt("Удалить", () => { remember(); D.water.spots = D.water.spots.filter(x => x.id !== id); changed(true); waterSheet(); }, "bad")));
}
function countrySheet() {
  tool = { mode: "country", f: Object.keys(D.factions)[0] }; hint("Нажми на страну: отдать фракции или забрать");
  sheet(el("h2", { textContent: "Страны фракций" }), field("Кому отдаём", fSelect(tool.f, v => tool.f = v)),
    el("p", { className: "dim", textContent: "Страна закрасится целиком. Если нужна только часть, обведи её через \"Территория фракции\"." }), bt("Назад", editSheet));
}
function factionSheet() {
  tool = { mode: "none" }; hint("");
  const redraw = () => { makeIcons(); changed(); };
  const drop = (k, f) => sheet(el("h2", { textContent: `Удалить "${f.name}"?` }), el("p", { textContent: "Её земли и базы станут ничьими." }), row(bt("Назад", factionSheet), bt("Удалить", () => {
    remember(); delete D.factions[k]; delete D.cut[k]; for (const c in D.countries) if (D.countries[c] === k) delete D.countries[c]; redraw(); factionSheet();
  }, "bad")));
  sheet(el("h2", { textContent: "Фракции" }), ...Object.entries(D.factions).map(([k, f]) => {
    const c = el("input", { type: "color", value: f.color }); c.onchange = () => { remember(); f.color = c.value; redraw(); };
    return el("div", { className: "key" }, c, textInput(f.name, v => { if (v) { remember(); f.name = v; redraw(); } }, "input", 40), bt("✕", () => drop(k, f), "bad"));
  }), row(bt("Добавить", () => { remember(); D.factions[uid()] = { name: "Новая фракция", color: "#3bc9a8" }; redraw(); factionSheet(); }), bt("Назад", editSheet)));
}
function saveFile() { el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(D)], { type: "application/json" })), download: "data.json" }).click(); }
const when = ms => new Date(ms).toLocaleString("ru", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
function putBack(next) { // возврат - тоже правка: её можно отменить стрелкой, а всем она видна после дискеты
  remember(); swap(next); editSheet(); hint(dirty ? "Готово. Нажми дискету, чтобы так стало у всех. Стрелка - отменить" : "Готово, всё как было");
}
function backSheet() {
  if (!began || same(D, began.map)) return hint("Ты ещё ничего не менял");
  sheet(el("h2", { textContent: "Вернуть как было?" }), el("p", { textContent: `Карта станет такой, какой была ${began.at ? "в момент, когда ты открыл редактор: " + when(began.at) : "до твоих правок"}. Всё, что ты сделал после, уберётся.` }),
    row(bt("Назад", editSheet), bt("Вернуть", () => putBack(clone(began.map)), "bad")));
}
async function historySheet() {
  close(); const top = el("h2", { textContent: "История изменений" }), say = t => sheet(top, el("p", { className: "dim", textContent: t }), bt("Назад", editSheet));
  say("Загружаю...");
  let code, j; try { [code, j] = await api("GET", null, "/history"); } catch { return say("Бот не отвечает, попробуй позже"); }
  if (code !== 200) return say(j.error || "Не получилось, попробуй ещё раз");
  if (!j.log.length) return say("Карту ещё никто не менял.");
  sheet(top, el("p", { className: "dim", textContent: "Нажми на запись, чтобы увидеть всё и вернуть карту такой, какой она была после неё." }),
    ...j.log.map(e => el("button", { className: "key log", onclick: () => versionSheet(e) }, el("b", { textContent: `${when(e.ts * 1000)} ${e.who}` }), el("span", { className: "dim", textContent: e.what.slice(0, 3).join(", ") + (e.what.length > 3 ? ` и ещё ${e.what.length - 3}` : "") }))),
    bt("Назад", editSheet));
}
function versionSheet(e) {
  const show = async () => {
    hint("Загружаю..."); let code, j; try { [code, j] = await api("GET", null, "/old?rev=" + e.rev); } catch { return hint("Бот не отвечает, попробуй позже"); }
    code === 200 ? putBack(fixData(j.map)) : hint(j.error || "Не получилось, попробуй ещё раз");
  };
  sheet(el("h2", { textContent: when(e.ts * 1000) }), el("p", { className: "dim", textContent: e.who }), ...e.what.map(t => el("p", { textContent: t })),
    el("p", { className: "dim", textContent: e.rev === rev ? "Это карта, которую сейчас видят все." : e.has ? "" : "Сама карта этой версии уже не хранится." }),
    row(bt("Назад", historySheet), e.has && e.rev !== rev ? bt("Показать и вернуть", show, "on") : null));
}
$("bLayers").onclick = () => { close(); layersSheet(); };
$("bClose").onclick = () => { const back = way && !onWay && !editing; close(); if (back) wayView(); else if (!editing && !oneEnd()) dropWay(); };
$("bFind").onclick = () => { close(); findSheet(); };
$("bSave").onclick = saveMap;
$("bEdit").onclick = () => { if (editing && $("sheet").hidden) return editSheet(); editing = !editing; dropWay(); if (editing && !(began && dirty)) began = { at: Date.now(), map: clone(D) }; $("bEdit").classList.toggle("on", editing); $("bUndo").hidden = !editing || !undo.length; editing ? editSheet() : close(); render(); };
$("bUndo").onclick = () => { if (!undo.length) return; const b = tool && tool.mode === "brush"; swap(JSON.parse(undo.pop())); $("bUndo").hidden = !undo.length; b ? brushSheet() : editSheet(); };
start().catch(e => { console.error(e); hint("Карта не загрузилась. Проверь интернет и открой ещё раз."); });
