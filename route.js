"use strict";
// Место на карте, ссылка на точку, маршрут, старые города, подсветка фракции
const MODES = { foot: ["🚶", "Пешком"], car: ["🚗", "На машине"], heli: ["🚁", "Вертолётом"], plane: ["✈️", "Самолётом"], boat: ["⛵", "По воде"] };
const RUINS = { city: "большой город", town: "небольшой город", village: "деревня", hamlet: "деревня" };
const ends = { a: null, b: null, via: [] }; // {name, at}: откуда, куда и куда заехать по пути
let plan = { want: {}, pins: {} }; // сколько ночёвок и какие выбрал человек
let way = null, mode = "", onWay = false, lit = "", asked = 0, herePin = null, wayPins = [];

const unit = ([lon, lat]) => [(lon + 180) / 360, .5 - Math.asinh(Math.tan(lat * RAD)) / 2 / Math.PI]; // доли мира
const latAt = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD;
function dist(a, b) {
  const s = Math.sin((b[1] - a[1]) * RAD / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin((b[0] - a[0]) * RAD / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(s)));
}
let boxes = new WeakMap(); // рамки фигур: далёкие отсекаем сразу. Обнуляет render(): фигуру могли поправить
function boxOf(p) {
  let b = boxes.get(p); if (b) return b; b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of p) for (const q of r) { if (q[0] < b[0]) b[0] = q[0]; if (q[1] < b[1]) b[1] = q[1]; if (q[0] > b[2]) b[2] = q[0]; if (q[1] > b[3]) b[3] = q[1]; }
  boxes.set(p, b); return b;
}
const inRings = (g, x, y) => g.some(p => {
  if (!editing) { const b = boxOf(p); if (x < b[0] || y < b[1] || x > b[2] || y > b[3]) return false; }
  let on = false;
  for (const r of p) for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) on = !on;
  return on;
});
const inside = (g, [x, y]) => [0, 360, -360].some(d => inRings(g, x + d, y)); // земли у Берингова пролива записаны с долготой больше 180
const areasAt = p => D.items.filter(i => shapeOf(i) === "area" && inside(i.g, p));

// ---------- старые города ----------
const UTF = new TextDecoder();
class Late { // строка из плитки: в ней названия на всех языках, читаем только нужные
  constructor(b, i, j) { this.b = b; this.i = i; this.j = j; }
  toString() { return this.s ??= UTF.decode(this.b.subarray(this.i, this.j)); }
}
const NEED = new Set(["class", "name", "name:ru", "name:latin"]);
const str = v => v === undefined ? "" : String(v);
async function oldTile(z, x, y) {
  const T = await getRoadTools(), n = 2 ** z, r = await fetch(T.url.replace("{z}", z).replace("{x}", (x % n + n) % n).replace("{y}", y));
  if (!r.ok) throw Error("плитка " + r.status);
  const pbf = new T.Pbf(await r.arrayBuffer()); pbf.readString = function () { const j = this.readVarint() + this.pos, i = this.pos; this.pos = j; return new Late(this.buf, i, j); };
  const L = new T.VectorTile(pbf).layers; for (const k in L) if (L[k]._keys) L[k]._keys = L[k]._keys.map(v => NEED.has(str(v)) ? str(v) : "_"); // лишние свойства не раскладываем
  return L;
}
function towns(layer, z, x, y) {
  const out = [], n = 2 ** z;
  for (let i = 0; layer && i < layer.length; i++) {
    const f = layer.feature(i), q = f.properties; q.class = str(q.class); if (!RUINS[q.class]) continue;
    const g = f.loadGeometry()[0][0], name = str(q["name:ru"]) || str(q["name:latin"]) || str(q.name);
    if (name) out.push({ name, c: q.class, at: [(x + g.x / layer.extent) / n * 360 - 180, latAt((y + g.y / layer.extent) / n)] });
  }
  return out;
}
async function oldPlace(at, far) { // что было здесь до войны: ближайший город и вода; far - карта далеко, деревни не нужны
  let lake = false;
  for (const z of far ? [7] : [10, 7]) {
    const [X, Y] = unit(at).map(v => v * 2 ** z), x = Math.floor(X), y = Math.floor(Y), L = await oldTile(z, x, y), W = z === 10 && L.water;
    for (let i = 0; W && !lake && i < W.length; i++) { const f = W.feature(i); lake = f.type === 3 && str(f.properties.class) !== "ocean" && inRings([f.loadGeometry().map(r => r.map(p => [p.x, p.y]))], (X - x) * W.extent, (Y - y) * W.extent); }
    const l = towns(L.place, z, x, y).map(t => ({ ...t, km: dist(at, t.at) })).sort((p, q) => p.km - q.km);
    if (l.length) return { lake, near: l[0] };
  }
  return { lake };
}
async function oldSearch(text, out, b) { // поиск OpenStreetMap: только по нажатию и не чаще раза в секунду, такие у него правила
  text = text.trim(); if (text.length < 2 || b.disabled) return;
  const say = t => out.replaceChildren(el("p", { className: "dim", textContent: t }));
  b.disabled = true; say("Ищу..."); setTimeout(() => b.disabled = false, 1500);
  let l; try {
    const r = await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&featureType=settlement&limit=8&accept-language=ru&q=" + encodeURIComponent(text), { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw Error("поиск " + r.status); l = await r.json();
  } catch (e) { console.warn(e); return say("Поиск не отвечает, попробуй позже"); }
  l = l.filter(r => !/округ|район|поселение|сельсовет/i.test(r.name)); // это области вокруг города с тем же именем
  if (!l.length) return say("Такого города не нашлось");
  out.replaceChildren(el("h3", { textContent: "Старые города" }), ...l.map(r => {
    const [first, ...rest] = r.display_name.split(", "), name = r.name || first, at = [+r.lon, +r.lat], c = RUINS[r.addresstype] ? r.addresstype : "town";
    return el("button", { className: "key log", onclick: () => { close(); map.jumpTo({ center: at, zoom: 7 }); place(at, null, { name, c, at }); } },
      name, el("span", { className: "dim", textContent: [...new Set([rest[0], rest[rest.length - 1]])].filter(Boolean).join(", ") }));
  }));
}

// ---------- место ----------
function pin(at, text, col) {
  const e = el("div", {}, el("div", { className: "pin", style: `background:${col}` }, el("b", { textContent: text })));
  return new maplibregl.Marker({ element: e, anchor: "bottom", offset: [0, -4] }).setLngLat(at).addTo(map);
}
function hereAt(at) { if (herePin) herePin.remove(); herePin = at && pin(at, "•", "#5ec8ff"); }
const info = (icon, label, value, sub) => el("div", { className: "st" }, el("i", {}, icon), el("span", {}, label, sub ? el("em", { textContent: sub }) : null), value || "");
const square = c => el("span", { className: "sw", style: `background:${c}` });
const middle = it => shapeOf(it) === "point" ? it.g : shapeOf(it) === "area" ? centre(it.g) : it.g[it.g.length >> 1];
async function place(at, it, town) { // it - объект админов, town - город из поиска
  const run = ++asked, far = !it && !town && map.getZoom() < 6; hereAt(at); $("body").inert = true; // пока считаем, кнопки прошлого места не нажимаются
  const slow = setTimeout(() => run === asked && sheet(el("h2", { textContent: "Смотрю, что здесь..." }), el("p", { className: "dim", textContent: "Загружаю карту этого места." })), 300);
  const wait_ = (p, no) => Promise.race([p.catch(() => no), new Promise(r => setTimeout(r, 7000, no))]); // плохая связь: покажем, что успели узнать
  const [deep, was, grows] = await Promise.all([wait_(depthAt(at), null), wait_(oldPlace(at, far), {}), wait_(natureAt(at), "")]), near = town || was.near;
  clearTimeout(slow); if (run !== asked) return;
  const own = !it && !far && near && (town || near.km < 5) ? near : null; if (own) hereAt(at = own.at);
  const fk = it && it.f || (terrs.findLast(t => inside(t.geometry.coordinates, at)) || { properties: {} }).properties.f, f = D.factions[fk], areas = areasAt(at).filter(a => a !== it), has = t => areas.some(a => a.t === t) || it && it.t === t;
  const next = D.items.filter(i => i !== it && shapeOf(i) === "point" && !wet.has(i.id)).map(i => ({ i, km: dist(at, i.g) })).sort((p, q) => p.km - q.km)[0];
  const rad = radLevel(radCell(...at), has("rad")), sky = skyAt(at);
  const zone = far && (f ? f.name : (areas.find(a => a.name) || {}).name || (has("rad") ? "Радиация" : has("anarchy") ? "Анархия, руины" : deep > 0 ? "Море" : "Ничья земля"));
  const owner = info(square(f ? f.color : "#5d6b77"), "Чья земля", f ? f.name + " ›" : has("anarchy") ? "анархия" : "ничья");
  const me = { at, name: it ? it.name || KINDS[it.t][1] : own ? own.name : "точка на карте" };
  if (oneEnd() && dist((ends.a || ends.b).at, at) >= 1) return setEnd(ends.a ? "b" : "a", me); // вторая точка: нажал - сразу путь
  const b = (t, fn, on) => { const x = bt(t, fn, on ? "on" : ""); x.style.flex = 1; return x; };
  sheet(el("h2", { textContent: it ? it.name || (it.t === "terr" && f ? f.name : KINDS[it.t][1]) : own ? own.name : zone || "Точка на карте" }),
    el("div", { className: "row", style: "margin:10px 0" }, b("🧭 Отсюда", () => setEnd("a", me), true), b("🏁 Сюда", () => setEnd("b", me)), b("🔗 Ссылка", () => share(at))),
    ends.a && ends.b ? el("div", { className: "row", style: "margin:8px 0" }, b("➕ Заехать сюда по пути", () => addVia(me), true)) : null,
    it && it.state ? info(square(STATES[it.state] || STATES["не решено"]), "Состояние", it.state) : null,
    it || own ? el("p", { className: "dim", textContent: it ? KINDS[it.t][1] + (D.factions[it.f] ? ", " + D.factions[it.f].name : "") : (RUINS[own.c] === "деревня" ? "Старая деревня" : "Старый город") + ", развалины" }) : null,
    f ? el("button", { className: "st", onclick: () => { close(); factionsView(fk); } }, ...owner.childNodes) : deep > 0 && !has("anarchy") ? null : owner,
    info("🌊", "Вода", deep === null ? "неизвестно" : deep > 500 ? "глубоко под водой" : deep > 0 ? `под водой, ${Math.round(deep)} м` : was.lake ? "озеро или река" : "суша"),
    grows && deep !== null && deep <= 0 && !was.lake ? info("🌲", "Местность", grows) : null,
    info(rad ? square(LEVELS[rad][2]) : "☢️", "Радиация", LEVELS[rad][0], rad ? LEVELS[rad][1] : null), info(sky.n ? "🚫" : "☁️", "Небо", SKY[sky.n][0].toLowerCase(), sky.n ? (sky.name ? sky.name + ", " : "") + SKY[sky.n][1] : null), has("mines") ? info("💥", "Минное поле", "да") : null,
    !own && !it && near ? info("🏚", "Старый город рядом", `${near.name}, ${Math.round(near.km)} км`) : null,
    next && next.km < 500 ? info("📍", "Ближайшее", `${next.i.name || KINDS[next.i.t][1]}, ${Math.round(next.km)} км`) : null,
    it && it.note ? el("p", { style: "margin-top:12px", textContent: it.note }) : null, ...placeMore(at, it ? it.name : own ? own.name : ""),
    ...areas.filter(a => a.note || a.name).flatMap(a => [el("h3", { textContent: a.name || a.t === "terr" && D.factions[a.f] && D.factions[a.f].name || KINDS[a.t][1] }), a.note ? el("p", { textContent: a.note }) : null]));
  keepTall("place"); hint(wayHint()); lift(at);
}
async function share([lon, lat]) { // только координаты: в адресе у админа лежит ключ, ему в ссылку нельзя
  const url = `${location.origin}${location.pathname}#p=${lat.toFixed(4)},${(((lon + 180) % 360 + 360) % 360 - 180).toFixed(4)}`;
  try { await navigator.clipboard.writeText(url); hint("Ссылка скопирована. Вставь её в чат"); }
  catch { const i = textInput(url, () => {}, "input", 200); i.readOnly = true; sheet(el("h2", { textContent: "Ссылка на точку" }), i, el("p", { className: "dim", textContent: "Скопируй и вставь в чат" })); i.select(); }
}
function openLink() {
  const m = location.hash.match(/[#&?]p=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/); if (!m) return;
  const at = [Math.max(-180, Math.min(180, +m[2])), Math.max(-84, Math.min(84, +m[1]))];
  map.jumpTo({ center: at, zoom: 7 }); place(at);
}
addEventListener("hashchange", () => lands.length && openLink());

// ---------- маршрут ----------
let RISK = 25; // во сколько раз опасный километр дороже обычного
const CELL = 128, WET = "под водой, ночевать нельзя", HOT = n => n > 1 ? `радиация ${LEVELS[n][0]}, ночевать опасно` : ""; // CELL - клеток сетки в плитке
const grounds = new Map(); // подготовленная местность: при смене переключателей заново не считается
let rested = 0; const bell = new MessageChannel(), sleepers = []; bell.port1.onmessage = () => { rested = performance.now(); sleepers.shift()(); };
const tired = () => performance.now() - rested > 24, rest = () => new Promise(r => { sleepers.push(r); bell.port2.postMessage(0); }); // долгий счёт прерываем, чтобы телефон успевал рисовать и слушать пальцы
async function pause(run) { if (tired()) await rest(); if (run !== undefined && run !== asked) throw Error("путь уже не нужен"); }
async function grid(A, B, pad, most = 36, run = asked) { // местность вокруг двух точек и опасности на ней
  const key = [rev, A, B, pad, most].join(); if (!grounds.has(key)) { const p = ground(A, B, pad, most); grounds.set(key, p); p.catch(() => grounds.delete(key)); if (grounds.size > 4) grounds.delete(grounds.keys().next().value); }
  const N = await grounds.get(key), risk = el("canvas", { width: N.W, height: N.H }).getContext("2d", { willReadFrequently: true }); // красное - радиация, зелёное - мины, синее - земля врага
  risk.fillRect(0, 0, N.W, N.H); risk.globalCompositeOperation = "lighter";
  for (const d of [0, 360, -360]) {
    const near = r => N.cells(r.map(([x, y]) => [x + d, y]));
    for (const it of D.items) if (it.t === "rad" || it.t === "mines") for (const p of it.g) paint(risk, p.map(near), it.t === "rad" ? "#f00" : "#0f0");
    for (const t of terrs) if (isFoe(t.properties.f)) for (const p of t.geometry.coordinates) paint(risk, p.map(near), "#00f");
  }
  const { mines, foe } = go, dose = radDear(), level = new Uint8Array(N.W * N.H), kind = new Uint8Array(N.W * N.H), rx = risk.getImageData(0, 0, N.W, N.H).data, on = (i, c) => rx[i * 4 + c] > 127;
  for (let i = 0; i < level.length; i++) { if (!(i & 16383) && tired()) await rest(); level[i] = radHurts(radLevel(N.radCells[i], on(i, 0))); kind[i] = level[i] + (on(i, 1) ? 5 : 0) + (on(i, 2) ? 10 : 0); }
  const price = Float64Array.from({ length: 20 }, (_, k) => dose[k % 5] * (k % 10 > 4 && !mines ? RISK : 1) * (k > 9 && !foe ? RISK : 1));
  return { ...N, run, level, enemy: i => kind[i] > 9, bad: i => level[i] > 1 || kind[i] % 10 > 4, dear: i => price[kind[i]] }; // опасный километр стоит как 25 обычных: объедет, если есть где
}
function paint(g, rings, c) { g.fillStyle = c; g.beginPath(); for (const r of rings) { r.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); } g.fill("evenodd"); }
async function ground(A, B, pad, most) { // высоты, озёра и дороги
  const a = unit(A), b = unit(B), span = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
  let z = 11, n, x0, x1, y0, y1;
  do {
    n = 2 ** --z; const p = Math.max(span * pad, .7 / n), cut = v => Math.max(0, Math.min(n - 1, Math.floor(v * n)));
    x0 = Math.floor((Math.min(a[0], b[0]) - p) * n); x1 = Math.floor((Math.max(a[0], b[0]) + p) * n); y0 = cut(Math.min(a[1], b[1]) - p); y1 = cut(Math.max(a[1], b[1]) + p);
  } while (z > 2 && (x1 - x0 + 1) * (y1 - y0 + 1) > most);
  const W = (x1 - x0 + 1) * CELL, H = (y1 - y0 + 1) * CELL, high = new Float32Array(W * H), road = new Uint8Array(W * H), places = [];
  const g = el("canvas", { width: W, height: H }).getContext("2d", { willReadFrequently: true });
  g.fillRect(0, 0, W, H); g.globalCompositeOperation = "lighter"; // красное - озёра, синее - стёртые дороги
  const cells = r => r.map(p => { const u = unit(p); return [(u[0] * n - x0) * CELL, (u[1] * n - y0) * CELL]; });
  const line = (l, k) => {
    for (let s = 1; s < l.length; s++) {
      const [x, y] = l[s - 1], [p, q] = l[s], m = Math.max(1, Math.ceil(Math.hypot(p - x, q - y) * 2));
      for (let t = 0; t <= m; t++) { const i = Math.floor(x + (p - x) * t / m), j = Math.floor(y + (q - y) * t / m); if (i >= 0 && j >= 0 && i < W && j < H && road[j * W + i] < k) road[j * W + i] = k; }
    }
  };
  const jobs = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const ox = (x - x0) * CELL, oy = (y - y0) * CELL;
    jobs.push(getHeights(z, (x % n + n) % n, y).then(d => { for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) high[(oy + j) * W + ox + i] = d[j * 512 + i * 2]; }));
    jobs.push(oldTile(z, x, y).then(L => {
      const each = (l, fn) => { for (let i = 0; l && i < l.length; i++) { const f = l.feature(i), e = l.extent; fn(str(f.properties.class), f.type, () => f.loadGeometry().map(r => r.map(p => [p.x / e * CELL + ox, p.y / e * CELL + oy]))); } };
      each(L.transportation, (c, type, geo) => { const k = BIG.has(c) ? 2 : SMALL.has(c) ? 1 : 0; if (k && type === 2) for (const l of geo()) line(l, k); });
      each(L.water, (c, type, geo) => { if (c !== "ocean" && type === 3) paint(g, geo(), "#f00"); });
      places.push(...towns(L.place, z, x, y));
    }));
  }
  await Promise.all(jobs);
  for (const d of [0, 360, -360]) {
    const near = r => cells(r.map(([x, y]) => [x + d, y]));
    for (const p of D.gone.road) paint(g, p.map(near), "#00f");
  }
  const px = g.getImageData(0, 0, W, H).data, lakes = new Uint8Array(W * H), lake = i => lakes[i] === 1;
  for (let i = 0; i < W * H; i++) { if (!(i & 16383) && tired()) await rest(); if (px[i * 4 + 2] > 127) road[i] = 0; if (px[i * 4] > 127) lakes[i] = 1; }
  for (const it of D.items) if (it.t === "road") line(cells(it.g), 2);
  const lon = i => (x0 + (i + .5) / CELL) / n * 360 - 180, lat = Array.from({ length: H }, (_, j) => latAt((y0 + (j + .5) / CELL) / n)), cell = lat.map(v => 40075 * Math.cos(v * RAD) / n / CELL);
  const mid = [lon(W / 2), lat[H >> 1]], reach = Math.max(...[[0, 0], [W - 1, 0], [0, H - 1], [W - 1, H - 1]].map(([i, j]) => dist(mid, [lon(i), lat[j]])));
  const spots = D.water.spots.filter(s => dist(mid, [s.lon, s.lat]) < reach + s.r), wetCell = new Uint8Array(W * H);
  const lons = Array.from({ length: W }, (_, k) => lon(k)), near = spots.map(s => ({ s, top: Math.sin(Math.min(Math.PI / 2, s.r / 12742)) ** 2 + 1e-9, c: Math.cos(s.lat * RAD), b: Float64Array.from(lons, v => Math.sin((v - s.lon) * RAD / 2) ** 2) }));
  for (let j = 0, i = 0; j < H; j++) { // то же, что levelAt, но дорогое считаем только в клетках, до которых очаг достаёт
    if (tired()) await rest(); const c = Math.cos(lat[j] * RAD), row = near.map(n => ({ ...n, a: Math.sin((lat[j] - n.s.lat) * RAD / 2) ** 2 })).filter(n => n.a < n.top);
    for (let k = 0; k < W; k++, i++) {
      let v = D.water.base;
      for (const n of row) { const x = n.a + c * n.c * n.b[k]; if (x >= n.top) continue; const t = 2.5 * (1 - 12742 * Math.asin(Math.min(1, Math.sqrt(x))) / n.s.r); if (t > 0) v += n.s.dh * (t >= 1 ? 1 : t * t * (3 - 2 * t)); }
      wetCell[i] = high[i] < v ? 1 : 0;
    }
  }
  const id = p => { const [x, y] = cells([p])[0]; return Math.max(0, Math.min(H - 1, y | 0)) * W + Math.max(0, Math.min(W - 1, x | 0)); };
  const radCells = new Int8Array(W * H); for (let i = 0; i < W * H; i++) { if (!(i & 16383) && tired()) await rest(); radCells[i] = radCell(lons[i % W], lat[i / W | 0]); }
  return { z, W, H, high, road, places, lake, cells, radCells, wetCell, cell, id, at: k => [lon(k % W), lat[k / W | 0]] };
}
async function astar(N, s, g, cost, least) { // cost(куда, откуда, км); least - самая дешёвая цена километра
  const { W, H, cell } = N, G = new Float32Array(W * H).fill(Infinity), P = new Int32Array(W * H).fill(-1), done = new Uint8Array(W * H), small = Math.min(...cell) * least, gx = g % W, gy = g / W | 0;
  let F = new Float64Array(65536), V = new Int32Array(65536), n = 0, turns = 0; // очередь: цена и клетка
  const push = (c, v) => {
    if (n === F.length) { const f = new Float64Array(n * 2), u = new Int32Array(n * 2); f.set(F); u.set(V); F = f; V = u; }
    let i = n++; while (i) { const p = (i - 1) >> 1; if (F[p] <= c) break; F[i] = F[p]; V[i] = V[p]; i = p; } F[i] = c; V[i] = v;
  };
  const pop = () => {
    const r = V[0]; if (!--n) return r; const c = F[n], v = V[n]; let i = 0;
    for (;;) { let k = 2 * i + 1; if (k >= n) break; if (k + 1 < n && F[k + 1] < F[k]) k++; if (c <= F[k]) break; F[i] = F[k]; V[i] = V[k]; i = k; }
    F[i] = c; V[i] = v; return r;
  };
  G[s] = 0; push(0, s);
  while (n) {
    if (!(++turns & 1023)) await pause(N.run);
    const k = pop(); if (k === g) break;
    if (done[k]) continue; done[k] = 1; // каждую клетку разбираем один раз
    const i = k % W, j = k / W | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const a = i + di, b = j + dj; if (!di && !dj || a < 0 || b < 0 || a >= W || b >= H) continue;
      const q = b * W + a, c = G[k] + cost(q, k, (di && dj ? Math.SQRT2 : 1) * cell[j]);
      if (c < G[q]) { G[q] = c; P[q] = k; push(c + Math.hypot(a - gx, b - gy) * small, q); }
    }
  }
  if (G[g] === Infinity) return null;
  const out = []; for (let k = g; k >= 0; k = P[k]) out.push(k); return out.reverse();
}
function snap(N, p, ok, far) { // ближайшая подходящая клетка не дальше far км
  const s = N.id(p), i = s % N.W, j = s / N.W | 0, R = Math.max(1, Math.round(far / N.cell[j])); let best = -1, top = Infinity;
  for (let b = Math.max(0, j - R); b <= Math.min(N.H - 1, j + R); b++) for (let a = Math.max(0, i - R); a <= Math.min(N.W - 1, i + R); a++) { const d = Math.hypot(a - i, b - j); if (d < top && ok(b * N.W + a)) { top = d; best = b * N.W + a; } }
  return best;
}
const dry = N => k => !N.wetCell[k] && (!N.lake(k) || N.road[k]), steep = (N, q, k, d) => Math.abs(N.high[q] - N.high[k]) / d;
const FOOT = N => [k => dry(N)(k) && N.high[k] < 6000, 10, .45, (q, k, d) => d * [1, .6, .45][N.road[q]] * N.dear(q) * (1 + Math.min(3, steep(N, q, k, d) / 25)) * (N.high[q] > 4500 ? 2 : 1)];
const CAR = N => [k => dry(N)(k) && N.high[k] < (N.road[k] ? 5600 : 3500), 10, .45, (q, k, d) => N.road[q] ? d * [0, .6, .45][N.road[q]] * N.dear(q) * (1 + Math.min(3, steep(N, q, k, d) / 25)) : steep(N, q, k, d) > 200 ? Infinity : d * 2.5 * N.dear(q) * (1 + steep(N, q, k, d) / 25)]; // без дороги машина не лезет выше 3500 м и на крутой склон
const SEA = N => [k => N.wetCell[k] || N.lake(k), 30, 1, (q, k, d) => d * N.dear(q)];
function straight(N, ks) { // по открытой воде корабль идёт прямо, а не по клеткам сетки, но опасного на прямой не больше
  const out = [], sea = k => N.wetCell[k] || N.lake(k), risk = l => l.reduce((n, k) => n + (N.dear(k) > 1), 0);
  const line = (a, b) => { const p = N.at(a), q = N.at(b); return arc(p, q, Math.max(2, Math.ceil(dist(p, q) / N.cell[a / N.W | 0]))).map(c => N.id([c[0] + 360 * Math.round((p[0] - c[0]) / 360), c[1]])); };
  for (let i = 0; i < ks.length;) {
    out.push(ks[i]); let end = i; while (end + 1 < ks.length && sea(ks[end + 1])) end++;
    if (!sea(ks[i]) || end - i < 3) { i++; continue; }
    let j = end, l = null; for (; j > i + 2; j = i + ((j - i) * .8 | 0)) if ((l = line(ks[i], ks[j])).every(sea) && risk(l) <= risk(ks.slice(i, j + 1))) break; else l = null;
    if (l) { out.push(...l.slice(1, -1).filter((k, n, m) => k !== (n ? m[n - 1] : ks[i]) && k !== ks[j])); i = j; } else i++;
  }
  return out;
}
async function trace(N, A, B, [ok, far, least, price, turn], rough = 2) { // null - пути нет, false - сюда так не добраться вовсе
  const s = snap(N, A, ok, far), g = snap(N, B, ok, far); if (s < 0 || g < 0) return false;
  let ks = await astar(N, s, g, (q, k, d) => ok(q) ? price(q, k, d) + (turn && N.wetCell[q] !== N.wetCell[k] ? turn : 0) : Infinity, least); if (!ks) return null;
  if (least !== .45) ks = straight(N, ks); // .45 - путь только по суше
  let pts = ks.map(N.at);
  for (let r = 0; r < 3; r++) pts = pts.map((p, i) => i && i < pts.length - 1 ? [(pts[i - 1][0] + 2 * p[0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * p[1] + pts[i + 1][1]) / 4] : p);
  pts = [A, ...pts.slice(1, -1), B];
  const acc = [0]; for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + dist(pts[i - 1], pts[i]));
  const eff = [0]; // eff - путь с поправкой: бездорожье и подъём отнимают силы и время
  for (let i = 1; i < pts.length; i++) { const d = acc[i] - acc[i - 1], up = Math.max(0, N.high[ks[i]] - N.high[ks[i - 1]]), wetK = N.wetCell[ks[i]]; eff.push(eff[i - 1] + (wetK ? d : d * (N.road[ks[i]] ? 1 : rough) + up / (rough > 1.5 ? 300 : 150))); } // 600 м подъёма пешком - час, правило Нейсмита
  return { ks, pts, acc, eff, km: acc[acc.length - 1], road: ks.filter(k => N.road[k]).length / ks.length };
}
// Цена в часах: корабль 25 км/ч, по суше машиной втрое дороже, чтобы ехать только до берега; пересадка 60 ч, чтобы корабль не таскали через перешейки
const MIX = N => [k => N.wetCell[k] || !N.lake(k) || N.road[k], 10, .04, (q, k, d) => (N.wetCell[q] ? d / 25 : d / 3 * [1.5, 1, .8][N.road[q]]) * N.dear(q), 60];
async function sail(N, A, B) { // до берега машиной, дальше корабль
  const w = await trace(N, A, B, MIX(N)); if (!w || !w.ks.some(k => N.wetCell[k])) return null;
  w.near = await along(N, w); w.legs = [];
  w.ks.forEach((k, i) => { const l = w.legs[w.legs.length - 1], sea = !!N.wetCell[k]; if (l && (l.sea === sea || i === w.ks.length - 1)) l.to = w.acc[i]; else w.legs.push({ sea, from: l ? l.to : 0, to: w.acc[i] }); });
  w.legs = w.legs.filter(l => l.to - l.from > 1);
  return w;
}
async function along(N, w) { // что рядом с дорогой: где ночевать
  if (N.z < 8) { // дальний путь: на такой мелкой карте почти нет городов, берём их вдоль дороги покрупнее
    const list = z => [...new Set(w.pts.filter((p, i) => !N.wetCell[w.ks[i]]).map(p => unit(p).map(v => Math.floor(v * 2 ** z)).join()))], z = [8, 7, 6].find(z => list(z).length <= 90) || 6;
    N.places = (await Promise.all(list(z).slice(0, 150).map(t => { const [x, y] = t.split(",").map(Number); return oldTile(z, x, y).then(L => towns(L.place, z, x, y), () => []); }))).flat();
  }
  w.open = []; w.pts.forEach((p, i) => { if (!w.open.length || w.acc[i] - w.open[w.open.length - 1].k > 3) w.open.push({ k: w.acc[i], e: w.eff[i], at: p, open: true, name: "Под открытым небом", sub: "городов рядом нет", bad: N.wetCell[w.ks[i]] ? WET : HOT(N.level[w.ks[i]]), rad: N.level[w.ks[i]] }); }); // ночёвка в поле, если города нет
  const seen = new Set(), all = [...D.items.filter(i => ["city", "base", "bunker"].includes(i.t) && !wet.has(i.id)).map(i => ({ name: i.name || KINDS[i.t][1], at: i.g, sub: KINDS[i.t][1] + (D.factions[i.f] ? ", " + D.factions[i.f].name : "") })),
    ...N.places.map(p => ({ ...p, sub: RUINS[p.c] + ", развалины" }))];
  const rows = [];
  for (const p of all) {
    await pause(N.run); let b = Infinity, k = 0, e = 0; w.pts.forEach((q, i) => { if (Math.abs(q[1] - p.at[1]) < .5) { const d = dist(p.at, q); if (d < b) { b = d; k = w.acc[i]; e = w.eff[i]; } } });
    rows.push({ ...p, b, k, e });
  }
  return rows.filter(p => p.b < Math.max(9, N.cell[N.H >> 1]) && !seen.has(p.name) && seen.add(p.name))
    .map(p => { const k = N.id(p.at), n = N.level[k]; return { ...p, rad: n, sub: p.sub + (n === 1 ? ", слабая радиация" : ""), bad: N.wetCell[k] ? WET : HOT(n) }; });
}
function arc(A, B, n) { // дуга, какой её видит самолёт
  const P = [A, B].map(([o, a]) => [Math.cos(a * RAD) * Math.cos(o * RAD), Math.cos(a * RAD) * Math.sin(o * RAD), Math.sin(a * RAD)]), w = Math.acos(Math.max(-1, Math.min(1, P[0].reduce((s, v, i) => s + v * P[1][i], 0)))) || 1e-9;
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, [x, y, z] = [0, 1, 2].map(k => (Math.sin((1 - t) * w) * P[0][k] + Math.sin(t * w) * P[1][k]) / Math.sin(w));
    return [Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD];
  });
}
function pull(N, ks, C) { // путь по клеткам - в прямые куски, если они не опаснее
  const sum = [0], cost = (a, b) => { const p = N.at(a), q = N.at(b), n = Math.max(2, Math.ceil(dist(p, q) / N.cell[a / N.W | 0])), step = dist(p, q) / n; let c = 0; arc(p, q, n).forEach((r, i) => { if (i) c += step * C[N.id([r[0] + 360 * Math.round((p[0] - r[0]) / 360), r[1]])]; }); return c; };
  for (let i = 1; i < ks.length; i++) sum.push(sum[i - 1] + dist(N.at(ks[i - 1]), N.at(ks[i])) * C[ks[i]]);
  const out = [ks[0]];
  for (let i = 0; i < ks.length - 1;) { let j = ks.length - 1; while (j > i + 1 && cost(ks[i], ks[j]) > (sum[j] - sum[i]) * 1.001) j = i + ((j - i) * .8 | 0); if (j <= i) j = i + 1; out.push(ks[j]); i = j; }
  return out.map(N.at);
}
async function glide(N, A, B, C) { // один перелёт: прямо или в обход опасного неба
  const list = p => { const pts = []; for (let i = 1; i < p.length; i++) pts.push(...arc(p[i - 1], p[i], Math.max(4, Math.ceil(dist(p[i - 1], p[i]) / 100))).slice(i > 1 ? 1 : 0)); return pts; };
  const long = l => l.reduce((s, p, i) => s + (i ? dist(l[i - 1], p) : 0), 0), plain = { pts: list([A, B]), km: dist(A, B) }; if (!C) return plain;
  const price = l => { let s = 0; for (let i = 1; i < l.length; i++) { const d = dist(l[i - 1], l[i]), n = Math.max(1, Math.ceil(d / N.cell[N.H >> 1])); for (let t = 1; t <= n; t++) s += d / n * C[N.id([l[i - 1][0] + (l[i][0] - l[i - 1][0]) * t / n, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * t / n])]; } return s; };
  plain.pts.forEach((p, i, l) => { p[0] += 360 * Math.round(((i ? l[i - 1] : A)[0] - p[0]) / 360); });
  if (price(plain.pts) < plain.km * 1.01) return plain;
  const ks = await astar(N, N.id(A), N.id([B[0] + 360 * Math.round((A[0] - B[0]) / 360), B[1]]), (q, k, d) => d * C[q], 1); if (!ks || ks.length < 3) return plain;
  const p = pull(N, ks, C); p[0] = A; p[p.length - 1] = B; const pts = list(p); pts.forEach((q, i, l) => { q[0] += 360 * Math.round(((i ? l[i - 1] : A)[0] - q[0]) / 360); });
  return price(pts) < price(plain.pts) * .97 ? { pts, km: long(pts), bent: true } : plain;
}
async function fly(A, B, m, wide) { // прыжками не длиннее reach км, садиться только на чистую сушу; не долететь - вернёт gap, самый длинный прыжок
  const reach = REACH[m], whole = dist(A, B); let list = [], N = null, C = null;
  const risky = () => { for (const p of arc(A, B, Math.ceil(whole / 15) + 1)) if (skyAt(p, m, A).n || !HIGH(m) && radHurts(radAt(p)) > 2) return true; };
  if (whole > reach || !go.sky && risky()) { N = await wide(); if (!go.sky) C = skyGrid(N, m, A); }
  if (whole <= reach) { const g = await glide(N, A, B, C); if (g.km <= reach) return { ...g, stops: [] }; }
  const spots = [];
  for (let step = 4; ; step *= 1.5) { // не больше 1500 мест, иначе телефон задумается
    spots.length = 0;
    const taken = new Set(); // по одному сухому месту на квадрат, чтобы не терять острова
    for (let k = 0; k < N.W * N.H; k++) {
      if (!(k & 4095)) await pause(N.run);
      if (N.wetCell[k] || N.lake(k) || N.bad(k) || !go.rad && N.level[k] || !go.foe && N.enemy(k) || C && C[k] >= SHOT || N.high[k] > 1500) continue;
      const box = (k / N.W / step | 0) * N.W + (k % N.W / step | 0); if (taken.has(box)) continue; taken.add(box);
      const at = N.at(k); if (dist(A, at) + dist(at, B) < whole * 2.3) spots.push({ at });
    }
    if (spots.length < 1500) break;
  }
  for (const i of D.items) if (["city", "base"].includes(i.t) && !wet.has(i.id) && radHurts(radAt(i.g)) < 2 && (go.foe || !isFoe(i.f)) && (go.sky || skyAt(i.g, m, A).n < 3)) spots.push({ at: i.g, name: i.name || KINDS[i.t][1], own: true });
  const all = [{ at: A }, ...spots, { at: B }], G = all.map(() => Infinity), P = [], done = [], end = all.length - 1; G[0] = 0;
  const cos = all.map(p => Math.cos(p.at[1] * RAD)), most = Math.sin(Math.min(Math.PI / 2, reach / 12742)) ** 2 * (1 + 1e-9);
  const ids = all.map(p => N.id([p.at[0] + 360 * Math.round((N.at(N.W >> 1)[0] - p.at[0]) / 360), p.at[1]]));
  const extra = (a, b, d) => { // сколько добавит опасное небо на прямой между местами
    if (!C) return 0; const x = a % N.W, y = a / N.W | 0, u = b % N.W, v = b / N.W | 0, n = Math.ceil(Math.max(Math.abs(u - x), Math.abs(v - y)) / 2) || 1; let s = 0;
    for (let t = 1; t <= n; t++) s += C[Math.round(y + (v - y) * t / n) * N.W + Math.round(x + (u - x) * t / n)] - 1; return Math.min(s / n * d, d * 3); // дальше кусок ещё облетит опасное сам
  };
  for (;;) {
    let k = -1; for (let i = 0; i <= end; i++) if (!done[i] && G[i] < Infinity && (k < 0 || G[i] < G[k])) k = i;
    if (k < 0) { // лучший путь, где самый длинный прыжок как можно короче
      const M = all.map((p, i) => i ? Infinity : 0), seen = [];
      for (;;) { let q = -1; for (let i = 0; i <= end; i++) if (!seen[i] && (q < 0 || M[i] < M[q])) q = i; if (q === end) return { gap: M[end] }; await pause(N.run); seen[q] = true; for (let i = 1; i <= end; i++) if (!seen[i] && M[i] > M[q]) M[i] = Math.min(M[i], Math.max(M[q], dist(all[q].at, all[i].at))); }
    }
    if (k === end) break; done[k] = true; await pause(N.run);
    for (let i = 1; i <= end; i++) if (!done[i]) { // dist() по частям: далёкие места отпадают без арксинуса
      const a = all[k].at, b = all[i].at, x = Math.sin((b[1] - a[1]) * RAD / 2) ** 2; if (x > most) continue; const y = x + cos[k] * cos[i] * Math.sin((b[0] - a[0]) * RAD / 2) ** 2; if (y > most) continue;
      const d = 12742 * Math.asin(Math.min(1, Math.sqrt(y))); let c = G[k] + d + (all[i].own ? 150 : 300); if (d < reach && c < G[i] && (c += extra(ids[k], ids[i], d)) < G[i]) { G[i] = c; P[i] = k; } }
  }
  for (let k = P[end]; k; k = P[k]) list.unshift(all[k]);
  for (let i = 0; i < list.length; i++) { // к ближайшему городу, если после этого всё ещё хватает бака
    const p = list[i], t = !p.name && (await oldPlace(p.at, true).catch(() => ({}))).near; if (p.name) continue;
    const ok = t && t.km < 60 && dist(i ? list[i - 1].at : A, t.at) < reach && dist(t.at, i < list.length - 1 ? list[i + 1].at : B) < reach && radHurts(radAt(t.at)) < (go.rad ? 2 : 1) && (go.sky || skyAt(t.at, m, A).n < (go.foe ? 3 : 2)) && !(await isWet(t.at).catch(() => true));
    list[i] = ok ? { at: t.at, name: t.name } : { ...p, name: (radAt(p.at) ? "Место в слабой радиации" : "Чистое место") + (t && t.km < 150 ? `, ${Math.round(t.km)} км от "${t.name}"` : ", города нет") };
  }
  const pts = [], stops = []; let km = 0, bent = false;
  for (const [i, p] of [...list, { at: B }].entries()) {
    await pause(N.run); const from = i ? list[i - 1].at : A; let g = await glide(N, from, p.at, C); if (g.km > reach) g = await glide(N, from, p.at, null); bent = bent || !!g.bent; // в обход не хватает бака - прямо
    km += g.km; if (p.name) stops.push({ ...p, k: km, leg: g.km }); pts.push(...g.pts.slice(i ? 1 : 0));
  }
  pts.forEach((p, i, l) => { p[0] += 360 * Math.round(((i ? l[i - 1] : A)[0] - p[0]) / 360); });
  return { km, pts, stops, bent };
}
async function findWays(A, B, run = asked) { // один кусок пути: от точки до точки
  B = [B[0] + 360 * Math.round((A[0] - B[0]) / 360), B[1]]; // через Берингов пролив короче - идём через него
  const best = { foot: null, car: null, boat: null }, KIND = { foot: [FOOT, 1.25], car: [CAR, 2], boat: [SEA, 1] }; let last;
  const danger = w => w.ks.reduce((s, k, i) => s + (i && w.N.dear(k) > 2 ? w.acc[i] - w.acc[i - 1] : 0), 0);
  for (const pad of [.25, 1.2]) { // не нашлось рядом или там опасно - ищем обход пошире
    const N = last = await grid(A, B, pad, 36, run);
    for (const m in KIND) {
      if (best[m] === false || best[m] && !danger(best[m])) continue;
      const w = await trace(N, A, B, KIND[m][0](N), KIND[m][1]); if (w) w.N = N;
      if (!best[m] ? w !== null : w && danger(w) < danger(best[m]) * .8) best[m] = w;
    }
    if (Object.values(best).every(w => w === false || w && !danger(w))) break;
  }
  if (!best.boat) best.boat = await sail(last, A, B);
  for (const m of ["foot", "car"]) if (best[m]) best[m].near = await along(best[m].N, best[m]);
  const seen = {}, wide = p => seen[p] = seen[p] || grid(A, B, p, p > 1 ? 80 : 36, run), air = async m => { const w = await fly(A, B, m, () => wide(.5)); return w.pts ? w : fly(A, B, m, () => wide(1.2)); }; // рядом сесть негде - ищем в обход, хоть через полюс
  const heli = await air("heli"), plane = await air("plane");
  return { foot: best.foot, car: best.car, heli: heli.pts && heli, plane: plane.pts && plane, boat: best.boat, gap: heli.gap };
}
async function findAll(points) { // весь путь через все остановки
  const run = asked, parts = []; for (let i = 1; i < points.length; i++) parts.push(await findWays(points[i - 1].at, points[i].at, run));
  const out = { gap: Math.max(...parts.map(p => p.gap || 0)) };
  for (const m in MODES) out[m] = join(parts.map(p => p[m] || m === "boat" && p.car && { ...p.car, legs: [{ sea: false, from: 0, to: p.car.km }] }), points, m);
  if (out.boat && out.boat.legs && !out.boat.legs.some(l => l.sea)) out.boat = null;
  for (const m of ["foot", "car"]) if (out[m]) sleep(out[m], m);
  if (out.boat && out.boat.legs) out.boat.beds = out.boat.legs.flatMap(l => l.sea ? [] : nights(out.boat, DAY.car, l.from, l.to) || []);
  return out;
}
function join(list, points, m) {
  if (!list.every(Boolean)) return null;
  const w = { km: 0, pts: [], acc: [], eff: [], near: [], open: [], stops: [], legs: list.some(p => p.legs) ? [] : null, road: 0, bent: list.some(p => p.bent) }; let e = 0;
  list.forEach((p, i) => {
    const turn = i ? 360 * Math.round((w.pts[w.pts.length - 1][0] - p.pts[0][0]) / 360) : 0, move = q => ({ ...q, k: q.k + w.km, e: q.e + e });
    const acc = p.acc || p.pts.reduce((l, q, j) => [...l, j ? l[j - 1] + dist(p.pts[j - 1], q) : 0], []), eff = p.eff || acc;
    w.pts.push(...p.pts.map(([x, y]) => [x + turn, y])); w.acc.push(...acc.map(v => v + w.km)); w.eff.push(...eff.map(v => v + e));
    for (const f of ["near", "open", "stops"]) w[f].push(...(p[f] || []).map(move));
    if (w.legs) w.legs.push(...(p.legs || [{ sea: true, from: 0, to: p.km }]).map(l => ({ ...l, from: l.from + w.km, to: l.to + w.km })));
    if (REACH[m] && i < list.length - 1) w.stops.push({ ...points[i + 1], k: w.km + p.km, leg: p.km - (p.stops.length ? p.stops[p.stops.length - 1].k : 0) });
    w.road += (p.road || 0) * p.km; w.km += p.km; e += eff[eff.length - 1];
  });
  w.road /= w.km || 1; const seen = new Set(); w.near = w.near.filter(p => !seen.has(p.name) && seen.add(p.name));
  for (const v of points.slice(1, -1)) { const q = w.near.find(p => dist(p.at, v.at) < 6); if (q) q.via = true; }
  return w;
}
function sleep(w, m) { // пересчитать ночёвки: false - столько не выйдет
  const l = nights(w, DAY[m], 0, w.km, plan.want[m] || 0, plan.pins[m] || []); if (!l) return false; w.beds = l; return true;
}
const hours = h => h < 1 ? `${Math.max(1, Math.round(h * 60))} мин` : h < 2 ? `${h.toFixed(1).replace(".", ",")} ч` : h < 48 ? `${Math.round(h)} ч` : `${Math.round(h / 24)} дн`;
const SPEED = { foot: 4, car: 45, heli: 220, plane: 450, boat: 25 }, DAY = { foot: 30, car: 220 }, REACH = { heli: 800, plane: 4000 }; // км в час, км в день с ночёвками, км без дозаправки
function lasts(m, w) {
  const days = n => `${n} дн`;
  if (REACH[m]) { const h = w.km / SPEED[m] + 1.5 * w.stops.length; return h <= 12 ? hours(h) : days(Math.ceil(h / 12)); } // посадка полтора часа, экипаж летает до 12 часов в день
  if (w.legs) return days(w.legs.reduce((s, l) => s + Math.max(1, l.sea ? Math.round((l.to - l.from) / SPEED.boat / 24) : legNights(w, l) + 1), 0));
  return DAY[m] && w.beds.length ? days(w.beds.length + 1) : hours((DAY[m] ? w.eff[w.eff.length - 1] : w.km) / SPEED[m]);
}
const legNights = (w, l) => w.beds.filter(n => n.k > l.from && n.k < l.to).length;
const clock = x => { const t = Math.round((8 + 10 * x) * 2) / 2, h = t % 24; return t === 24 ? "к полуночи" : `к ${h | 0}:${h % 1 ? "30" : "00"}${t >= 24 ? h < 5 ? " ночи" : " утра" : ""}`; }; // выезд в 8:00, дневная норма к 18:00
const effAt = (w, k) => { const i = w.acc.findIndex(v => v >= k); return i < 0 ? w.eff[w.eff.length - 1] : w.eff[i]; };
const pinned = (p, pins) => pins.some(q => q.name === p.name && dist(q.at, p.at) < 1);
function nights(w, day, from, to, want = 0, pins = []) { // лучший набор ночёвок: меньше дней, под крышей, без радиации, до темноты. want - ровно столько, pins - эти обязательно; null - не выйдет
  const E0 = effAt(w, from), E1 = effAt(w, to), even = want ? (E1 - E0) / (want + 1) : 0;
  const worth = p => (p.bad ? 3 : p.rad ? .4 : 0) + (p.via ? -.4 : p.open ? .5 : !p.c ? -.1 : { city: 0, town: .08 }[p.c] ?? .15) + (p.b || 0) / day / 2 + (isFoe(owner(p)) ? 1.5 : 0);
  const late = d => (d > day ? (d / day - 1) * 2 : 0) + (even ? ((d - even) / even) ** 2 : 0);
  let gap = -Infinity; const field = w.open.filter(p => p.e - gap > day * .08 && (gap = p.e, true));
  const all = [...w.near, ...field].filter(p => p.bad !== WET && p.k > from && p.k < to && (pinned(p, pins) || p.e > E0 + day * .1 && p.e < E1 - day * .1)).sort((p, q) => p.e - q.e), n = all.length;
  if (!want && !pins.length && E1 - E0 <= day * 1.1) return [];
  const pin = []; let lastPin = -1; for (let i = 0; i <= n; i++) { pin[i] = lastPin; if (i < n && pinned(all[i], pins)) lastPin = i; }
  const cost = all.map(worth);
  for (const most of [day * 1.6, day * 2.4]) {
    const G = Array.from({ length: want + 1 }, () => new Float64Array(n + 1).fill(Infinity)), P = G.map(() => new Int32Array(n + 1).fill(-1)); // G[сколько ночей позади][место]
    for (let i = 0; i <= n; i++) {
      const e = i < n ? all[i].e : E1, own = i < n ? 1 + cost[i] : 0; if (pin[i] < 0 && e - E0 <= most) G[0][i] = own + late(e - E0);
      for (let j = i - 1; j >= Math.max(0, pin[i]) && e - all[j].e <= most; j--) {
        const add = own + late(e - all[j].e);
        for (let l = want ? 1 : 0; l <= want; l++) { const c = G[want ? l - 1 : 0][j] + add; if (c < G[l][i]) { G[l][i] = c; P[l][i] = j; } }
      }
    }
    if (G[want][n] === Infinity) continue;
    const out = []; for (let i = P[want][n], l = want; i >= 0; i = P[want ? --l : 0][i]) out.unshift(all[i]);
    return out.map((p, i) => {
      const prev = i ? out[i - 1].e : E0, half = (prev + p.e) / 2;
      const rest = w.near.filter(q => q !== p && !out.includes(q) && q.k > from && q.k < to && q.e > prev + day * .3 && q.e < prev + day * 1.6 && Math.abs(q.e - p.e) < day / 2);
      const mark = q => worth(q) + (q.bad === WET ? 9 : 0) + late(q.e - prev) + Math.abs(q.e - p.e) / day;
      return { ...p, pin: pinned(p, pins), when: clock((p.e - prev) / day), hard: p.e - prev > day * 1.6, noon: w.near.filter(q => !q.bad && Math.abs(q.e - half) < day * .2).sort((a, b) => Math.abs(a.e - half) - Math.abs(b.e - half))[0], more: rest.sort((a, b) => mark(a) - mark(b)).slice(0, 6).map(q => ({ ...q, when: clock((q.e - prev) / day) })) };
    });
  }
  return null;
}
const oneEnd = () => !ends.a !== !ends.b; // первая точка есть, ждём вторую
function wayHint() { return ends.a && !ends.b ? `Откуда: ${ends.a.name}. Нажми на карте, куда, и я построю путь` : ends.b && !ends.a ? `Куда: ${ends.b.name}. Нажми на карте, откуда, и я построю путь` : ""; }
function drawWay(pts, beds, bad = []) {
  for (const p of wayPins) p.remove(); wayPins = [];
  map.getSource("way").setData(fc(pts ? [feat("LineString", pts, {}), ...bad.map(l => feat("LineString", l, { risk: 1 }))] : []));
  for (const p of beds || []) wayPins.push(new maplibregl.Marker({ element: el("div", { className: "nite", textContent: p.fuel ? "⛽" : "🛏" }) }).setLngLat(p.at).addTo(map));
  ends.via.forEach((v, i) => wayPins.push(pin(v.at, i + 1, "#8fd18a"))); if (ends.a) wayPins.push(pin(ends.a.at, "А", "#fff")); if (ends.b) wayPins.push(pin(ends.b.at, "Б", "#e8b800"));
}
function dropWay() { asked++; ends.a = ends.b = way = null; ends.via = []; mode = ""; plan = { want: {}, pins: {} }; onWay = false; if (map && map.getSource("way")) { drawWay(); showSky(); } hint(""); }
function setEnd(k, p) {
  const other = ends[k === "a" ? "b" : "a"]; if (other && dist(other.at, p.at) < 1) return hint("Это то же самое место. Выбери другое");
  if (ends.a && ends.b) { ends.via = []; mode = ""; plan = { want: {}, pins: {} }; } // это уже новый путь
  ends[k] = p; way = null; hereAt(null); drawWay();
  if (other) return showWay();
  $("sheet").hidden = true; hint(wayHint());
}
function addVia(p) { // порядок - какой даёт меньший крюк
  const all = [ends.a, ...ends.via, ends.b]; if (all.some(q => dist(q.at, p.at) < 1)) return hint("Это место уже есть в пути");
  if (ends.via.length >= 5) return hint("Больше пяти остановок не получится");
  let best = 0, top = Infinity; for (let i = 1; i < all.length; i++) { const d = dist(all[i - 1].at, p.at) + dist(p.at, all[i].at) - dist(all[i - 1].at, all[i].at); if (d < top) { top = d; best = i - 1; } }
  ends.via.splice(best, 0, p); hereAt(null); showWay();
}
async function showWay() {
  const run = ++asked, { a, b } = ends; hint("");
  sheet(el("h2", { textContent: "Считаю путь..." }), el("p", { className: "dim", textContent: [a, ...ends.via, b].map(p => p.name).join(" - ") })); await wait(30);
  const was = mode; let w; try { await fresh(); w = await findAll([a, ...ends.via, b]); } catch (e) { console.warn(e); if (run === asked) { dropWay(); close(); hint("Не получилось посчитать путь, попробуй ещё раз"); } return; }
  if (run !== asked) return;
  way = w; const m = [was, "car", "boat", "heli", "plane", "foot"].find(m => w[m]); if (!m) { ends.via.pop(); if (!ends.via.length) dropWay(); close(); return hint("Туда не добраться: вокруг вода"); }
  wayView(m, true); if (was && was !== m) hint(`${MODES[was][1]} туда не добраться, показываю другой путь`);
}
const owner = p => { if (p.f0 === undefined) p.f0 = (terrs.findLast(t => inside(t.geometry.coordinates, p.at)) || { properties: {} }).properties.f || ""; return p.f0; };
const whose = p => { const f = D.factions[owner(p)]; return f && !(p.sub || "").includes(f.name) ? `, земля: ${f.name}${isFoe(owner(p)) ? " (враг)" : ""}` : ""; };
const port = (w, l) => { const p = w.near.filter(p => p.bad !== WET && p.k >= l.from && p.k <= l.to && Math.abs(p.k - (l.from ? l.from : l.to)) < 80 && p.name !== ends.a.name && p.name !== ends.b.name), first = !l.from, t = p.sort((a, b) => first ? b.k - a.k : a.k - b.k)[0]; return t ? (first ? "до берега у " : "от берега у ") + `"${t.name}"` : first ? "до берега" : "от берега"; };
function night(p, i, m) { // ночёвка; по нажатию - другие места рядом и дневной привал
  const row = (q, icon, label) => info(icon, label, `${Math.round(q.k)} км`, `${q.when}, ${q.bad || q.sub}${whose(q)}`), pins = plan.pins[m] || [];
  const choose = l => { const old = plan.pins[m]; plan.pins[m] = l; if (!sleep(way[m], m)) { plan.pins[m] = old; sleep(way[m], m); return hint("Так не выйдет: за день столько не проехать"); } hint(""); const y = $("sheet").scrollTop; wayView(m); $("sheet").scrollTop = y; };
  const pick = q => { const r = row(q, "🏚", q.name); return el("button", { className: "st", title: "Ночевать здесь", onclick: () => choose([...pins.filter(x => x.name !== p.name), { name: q.name, at: q.at }]) }, ...r.childNodes); };
  const more = el("div", { className: "about", hidden: true }, p.noon ? info("🔥", "Привал днём: " + p.noon.name, `${Math.round(p.noon.k)} км`, "около 13:00, " + p.noon.sub) : null,
    p.more.length && DAY[m] ? el("p", { className: "dim", textContent: "Нажми на место, чтобы ночевать там" }) : null, ...p.more.map(q => q.bad || !DAY[m] ? row(q, q.bad ? "⛔" : "🏚", q.name) : pick(q)),
    DAY[m] && !p.open ? bt(p.pin ? "Отменить мой выбор" : "Ночевать точно здесь", () => choose(p.pin ? pins.filter(x => x.name !== p.name) : [...pins, { name: p.name, at: p.at }])) : null);
  const head = row(p, p.bad ? "⛔" : p.pin ? "📌" : p.open ? "⛺" : "⭐", `Ночь ${i + 1}: ${p.name}`); if (p.hard) head.querySelector("em").append(", почти без отдыха"); if (!more.childNodes.length) return [head];
  head.querySelector("em").append(p.more.length ? `, ещё рядом: ${p.more.length} ›` : " ›");
  const b = el("button", { className: "st", onclick: () => { more.hidden = !more.hidden; b.setAttribute("aria-expanded", !more.hidden); } }, ...head.childNodes); b.setAttribute("aria-expanded", false);
  return [b, more];
}
function counter(m) { // сколько ночёвок: меньше - дни длиннее, больше - короче
  const w = way[m], n = w.beds.length, set = v => { const old = plan.want[m]; plan.want[m] = v; if (sleep(w, m)) { hint(""); const y = $("sheet").scrollTop; wayView(m); $("sheet").scrollTop = y; } else { plan.want[m] = old; sleep(w, m); hint(v < n ? "Меньше не выйдет: пришлось бы ехать больше суток без сна" : "Больше не выйдет: негде остановиться"); } };
  const b = (t, title, v) => { const x = bt(t, () => set(v)); x.setAttribute("aria-label", title); return x; };
  return el("div", { className: "count" }, el("span", { textContent: "Ночёвок" }), n > 1 ? b("-", "Меньше ночёвок", n - 1) : null, el("b", { textContent: n }), b("+", "Больше ночёвок", n + 1), plan.want[m] || (plan.pins[m] || []).length ? bt("Как лучше", () => { plan.pins[m] = []; set(0); }) : null);
}
function wayView(m = mode, fit) {
  mode = m; const w = way[m], beds = w.beds || [], show = beds.slice(0, 30), stops = w.stops || [], km = v => `${Math.round(v)} км`;
  drawWay(w.pts, [...show.filter(p => !p.bad), ...stops.map(p => ({ ...p, fuel: true }))], marks(w, m).bad); showSky(!!REACH[m]);
  sheet(el("h2", { className: "sum", textContent: `${km(w.km)} · ${lasts(m, w)}` }),
    el("p", { className: "dim", textContent: `${[ends.a, ...ends.via, ends.b].map(p => p.name).join(" - ")}, ${w.legs ? "машиной до берега и кораблём" : m === "boat" ? "по воде" : stops.length ? `с посадками, до ${REACH[m]} км без заправки${w.bent ? ", в облёт опасного неба" : ""}` : REACH[m] ? w.bent ? "в облёт опасного неба" : "по прямой" : w.road > .7 ? "по старым дорогам" : w.road > .3 ? "по дорогам и бездорожью" : "по бездорожью"}${DAY[m] && beds.length ? `, примерно по ${DAY[m]} км в день` : ""}` }),
    el("div", { className: "modes" }, ...Object.entries(MODES).map(([k, [icon, title]]) => {
      const b = el("button", { className: k === m ? "on" : "", disabled: !way[k], title, onclick: () => wayView(k) }, icon, el("b", { textContent: way[k] ? lasts(k, way[k]) : "нет" })); b.setAttribute("aria-label", title); return b;
    })), ...dangers(m, w), el("h3", { textContent: "Остановки" }),
    ...ends.via.map((v, i) => info("📍", `${i + 1}. ${v.name}`, el("button", { textContent: "Убрать", onclick: () => { ends.via.splice(i, 1); showWay(); } }), "заехать по пути")),
    ends.via.length < 5 ? el("p", { className: "dim", textContent: "Нужно куда-то заехать? Нажми место на карте или найди поиском" }) : null,
    !way.heli ? el("p", { className: "dim", textContent: `Вертолёт сам не долетит: над водой или опасным местом ${Math.round(way.gap / 50) * 50} км без посадки, а бака хватает на ${REACH.heli}` }) : null,
    ...(w.legs || []).map(l => info(l.sea ? "🚢" : "🚗", l.sea ? "Кораблём" : "Машиной", km(l.to - l.from), l.sea ? `${Math.max(1, Math.round((l.to - l.from) / SPEED.boat / 24))} дн в море, еда и вода с собой` : port(w, l))),
    stops.length ? el("h3", { textContent: "Где сесть и заправиться" }) : null, stops.length ? el("p", { className: "dim", textContent: "Топлива там нет, его надо завезти заранее" }) : null, ...stops.map(p => info("⛽", p.name, km(p.k), `${km(p.leg)} без посадки${m === "plane" ? ", нужна полоса" : ""}${whose(p)}`)),
    show.length ? el("h3", { textContent: "Где переночевать" }) : null, show.length ? el("p", { className: "dim", textContent: "Лучшее место на каждую ночь, если выезжать в 8:00. Нажми, чтобы выбрать другое" }) : null, show.length && DAY[m] ? counter(m) : null, ...show.flatMap((p, i) => night(p, i, m)),
    beds.length > show.length ? el("p", { className: "dim", textContent: `И ещё ${beds.length - show.length}` }) : null);
  onWay = true; keepTall("way"); if (!fit) return;
  const b = new maplibregl.LngLatBounds(); for (const p of w.pts) b.extend(p);
  const wide = innerWidth >= 760; map.fitBounds(b, { maxZoom: 9, padding: { top: 70, left: 30, right: wide ? 430 : 60, bottom: wide ? 40 : $("sheet").offsetHeight + 25 } });
}

// ---------- фракции ----------
function glow(f) { // земли одной фракции ярко, остальное бледно
  if (f === lit) return; lit = f;
  const set = (id, prop, on, off, base) => map.setPaintProperty(id, prop, f ? ["case", ["==", ["get", "f"], f], on, off] : base);
  set("terr-fill", "fill-opacity", LAYERS.nature[2] ? .5 : .85, .1, terrBase()); set("terr-line", "line-opacity", 1, .15, 1); set("terr-name", "text-opacity", 1, .25, 1);
  set("points", "icon-opacity", 1, .35, 1); set("points", "text-opacity", 1, .35, 1);
  map.setPaintProperty("zone-fill", "fill-opacity", f ? .15 : 1); if (map.getLayer("rad-force")) map.setPaintProperty("rad-force", "raster-opacity", f ? .2 : radBase()); map.setPaintProperty("zone-line", "line-opacity", f ? .15 : .8);
  if (f) for (const i of LAYERS.terr[1]) map.setLayoutProperty(i, "visibility", "visible"); else showLayer("terr");
}
function factionsView(f) {
  const y = $("sheet").querySelector(".lit") ? $("sheet").scrollTop : 0; glow(f === lit ? "" : f);
  sheet(el("h2", { textContent: "Фракции" }), el("p", { className: "dim", textContent: "Нажми, чтобы увидеть её земли" }), ...factionRows());
  $("sheet").scrollTop = y; const on = $("sheet").querySelector(".lit"); if (on) on.scrollIntoView({ block: "center" });
  const its = D.items.filter(i => i.f === lit && shapeOf(i) !== "line"), land = lit && terrs.some(t => t.properties.f === lit); hint(lit && !land && !its.length ? "Своей земли на карте у неё нет" : "");
  if (!lit || !land && !its.length) return;
  const b = new maplibregl.LngLatBounds(); const parts = terrs.filter(t => t.properties.f === lit).flatMap(t => t.geometry.coordinates).map(g => { const l = g[0].map(p => p[0]), a = g[0].map(p => p[1]); return { g, w: Math.max(...l) - Math.min(...l), h: Math.max(...a) - Math.min(...a) }; }).filter(p => p.w < 180), top = Math.max(...parts.map(p => p.w * p.h));
  for (const p of parts) if (p.w * p.h > top * .1) for (const q of p.g[0]) b.extend(q); // без мелких дальних островов, иначе карта уезжает на полмира
  if (!land) for (const i of its) b.extend(middle(i));
  const wide = innerWidth >= 760; map.fitBounds(b, { maxZoom: 6, padding: { top: 70, left: 30, right: wide ? 430 : 60, bottom: wide ? 40 : $("sheet").offsetHeight + 25 } });
}
const factionRows = () => Object.entries(D.factions).flatMap(([k, f]) => [el("button", { className: "key" + (k === lit ? " lit" : ""), onclick: () => factionsView(k) }, square(f.color), f.name), ...k === lit ? [aboutFaction(k)] : []]);
function aboutFaction(k) { // что о ней уже есть на карте: описания земель и её места
  const its = D.items.filter(i => i.f === k && !wet.has(i.id)), notes = [...new Set(its.filter(i => i.t === "terr" && i.note).map(i => i.note))];
  const places = its.filter(i => shapeOf(i) === "point");
  return notes.length || places.length ? el("div", { className: "about" }, ...notes.map(t => el("p", { textContent: t })), ...places.map(i => el("button", { className: "key", onclick: () => { close(); map.flyTo({ center: i.g, zoom: 6 }); card(i); } }, "📍 " + (i.name || KINDS[i.t][1])))) : null;
}
