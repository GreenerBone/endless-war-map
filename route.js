"use strict";
// Место на карте, ссылка на точку, маршрут, старые города, подсветка фракции
const MODES = { foot: ["🚶", "Пешком"], car: ["🚗", "На машине"], heli: ["🚁", "Вертолётом"], plane: ["✈️", "Самолётом"], boat: ["⛵", "По воде"] };
const RUINS = { city: "большой город", town: "небольшой город", village: "деревня", hamlet: "деревня" };
const ends = { a: null, b: null }; // {name, at}: откуда и куда
let way = null, mode = "", onWay = false, lit = "", asked = 0, herePin = null, wayPins = [];

const unit = ([lon, lat]) => [(lon + 180) / 360, .5 - Math.asinh(Math.tan(lat * RAD)) / 2 / Math.PI]; // доли мира
const latAt = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD;
function dist(a, b) {
  const s = Math.sin((b[1] - a[1]) * RAD / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin((b[0] - a[0]) * RAD / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(s)));
}
const inRings = (g, x, y) => g.some(p => {
  let on = false;
  for (const r of p) for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) on = !on;
  return on;
});
const inside = (g, [x, y]) => [0, 360, -360].some(d => inRings(g, x + d, y)); // земли у Берингова пролива записаны с долготой больше 180
const areasAt = p => D.items.filter(i => shapeOf(i) === "area" && inside(i.g, p));

// ---------- старые города ----------
async function oldTile(z, x, y) {
  const T = await getRoadTools(), n = 2 ** z, r = await fetch(T.url.replace("{z}", z).replace("{x}", (x % n + n) % n).replace("{y}", y));
  if (!r.ok) throw Error("плитка " + r.status);
  return new T.VectorTile(new T.Pbf(await r.arrayBuffer())).layers;
}
function towns(layer, z, x, y) {
  const out = [], n = 2 ** z;
  for (let i = 0; layer && i < layer.length; i++) {
    const f = layer.feature(i), q = f.properties; if (!RUINS[q.class]) continue;
    const g = f.loadGeometry()[0][0], name = q["name:ru"] || q["name:latin"] || q.name;
    if (name) out.push({ name, c: q.class, at: [(x + g.x / layer.extent) / n * 360 - 180, latAt((y + g.y / layer.extent) / n)] });
  }
  return out;
}
async function oldPlace(at) { // что было здесь до войны: ближайший город и вода
  let lake = false;
  for (const z of [10, 7]) {
    const [X, Y] = unit(at).map(v => v * 2 ** z), x = Math.floor(X), y = Math.floor(Y), L = await oldTile(z, x, y), W = z === 10 && L.water;
    for (let i = 0; W && !lake && i < W.length; i++) { const f = W.feature(i); lake = f.type === 3 && f.properties.class !== "ocean" && inRings([f.loadGeometry().map(r => r.map(p => [p.x, p.y]))], (X - x) * W.extent, (Y - y) * W.extent); }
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
  const run = ++asked; hereAt(at); $("body").inert = true; // пока считаем, кнопки прошлого места не нажимаются
  const [deep, was] = await Promise.all([depthAt(at).catch(() => null), oldPlace(at).catch(() => ({}))]), near = town || was.near;
  if (run !== asked || editing) return;
  const own = !it && near && (town || near.km < 5) ? near : null; if (own) hereAt(at = own.at);
  const f = D.factions[it && it.f || (terrs.findLast(t => inside(t.geometry.coordinates, at)) || { properties: {} }).properties.f], areas = areasAt(at).filter(a => a !== it), has = t => areas.some(a => a.t === t) || it && it.t === t;
  const next = D.items.filter(i => i !== it && shapeOf(i) === "point" && !wet.has(i.id)).map(i => ({ i, km: dist(at, i.g) })).sort((p, q) => p.km - q.km)[0];
  const me = { at, name: it ? it.name || KINDS[it.t][1] : own ? own.name : "точка на карте" }, ask = ends.a && !ends.b;
  const b = (t, fn, on) => { const x = bt(t, fn, on ? "on" : ""); x.style.flex = 1; return x; };
  sheet(el("h2", { textContent: it ? it.name || (it.t === "terr" && f ? f.name : KINDS[it.t][1]) : own ? own.name : "Точка на карте" }),
    it || own ? el("p", { className: "dim", textContent: it ? KINDS[it.t][1] + (D.factions[it.f] ? ", " + D.factions[it.f].name : "") : (RUINS[own.c] === "деревня" ? "Старая деревня" : "Старый город") + ", развалины" }) : null,
    info(square(f ? f.color : "#5d6b77"), "Чья земля", f ? f.name : has("anarchy") ? "анархия" : "ничья"),
    info("🌊", "Вода", deep === null ? "неизвестно" : deep > 0 ? `под водой, ${Math.round(deep)} м` : was.lake ? "озеро или река" : "суша"),
    info("☢️", "Радиация", has("rad") ? "есть" : "нет"), has("mines") ? info("💥", "Минное поле", "да") : null,
    !own && !it && near ? info("🏚", "Старый город рядом", `${near.name}, ${Math.round(near.km)} км`) : null,
    next ? info("📍", "Ближайшее", `${next.i.name || KINDS[next.i.t][1]}, ${Math.round(next.km)} км`) : null,
    el("div", { className: "row", style: "margin-top:12px" }, b("🧭 Отсюда", () => setEnd("a", me), !ask), b("🏁 Сюда", () => setEnd("b", me), ask), b("🔗 Ссылка", () => share(at))),
    it && it.note ? el("p", { style: "margin-top:12px", textContent: it.note }) : null,
    ...areas.filter(a => a.note || a.name).flatMap(a => [el("h3", { textContent: a.name || a.t === "terr" && D.factions[a.f] && D.factions[a.f].name || KINDS[a.t][1] }), a.note ? el("p", { textContent: a.note }) : null]));
  hint(wayHint());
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
const CELL = 128; // клеток сетки в плитке
async function grid(A, B, pad) { // высоты, озёра, дороги и зоны вокруг двух точек
  const a = unit(A), b = unit(B), span = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
  let z = 11, n, x0, x1, y0, y1;
  do {
    n = 2 ** --z; const p = Math.max(span * pad, .7 / n), cut = v => Math.max(0, Math.min(n - 1, Math.floor(v * n)));
    x0 = Math.floor((Math.min(a[0], b[0]) - p) * n); x1 = Math.floor((Math.max(a[0], b[0]) + p) * n); y0 = cut(Math.min(a[1], b[1]) - p); y1 = cut(Math.max(a[1], b[1]) + p);
  } while (z > 2 && (x1 - x0 + 1) * (y1 - y0 + 1) > 36);
  const W = (x1 - x0 + 1) * CELL, H = (y1 - y0 + 1) * CELL, high = new Float32Array(W * H), road = new Uint8Array(W * H), places = [];
  const g = el("canvas", { width: W, height: H }).getContext("2d", { willReadFrequently: true });
  g.fillRect(0, 0, W, H); g.globalCompositeOperation = "lighter"; // красное - озёра, зелёное - радиация и мины, синее - стёртые дороги
  const fill = (rings, c) => { g.fillStyle = c; g.beginPath(); for (const r of rings) { r.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); } g.fill("evenodd"); };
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
      const each = (l, fn) => { for (let i = 0; l && i < l.length; i++) { const f = l.feature(i), e = l.extent; fn(f.properties, f.type, () => f.loadGeometry().map(r => r.map(p => [p.x / e * CELL + ox, p.y / e * CELL + oy]))); } };
      each(L.transportation, (q, type, geo) => { const k = BIG.has(q.class) ? 2 : SMALL.has(q.class) ? 1 : 0; if (k && type === 2) for (const l of geo()) line(l, k); });
      each(L.water, (q, type, geo) => { if (q.class !== "ocean" && type === 3) fill(geo(), "#f00"); });
      places.push(...towns(L.place, z, x, y));
    }));
  }
  await Promise.all(jobs);
  for (const d of [0, 360, -360]) {
    const near = r => cells(r.map(([x, y]) => [x + d, y]));
    for (const it of D.items) if (it.t === "rad" || it.t === "mines") for (const p of it.g) fill(p.map(near), "#0f0");
    for (const p of D.gone.road) fill(p.map(near), "#00f");
  }
  const px = g.getImageData(0, 0, W, H).data, lake = i => px[i * 4] > 127, bad = i => px[i * 4 + 1] > 127;
  for (let i = 0; i < W * H; i++) if (px[i * 4 + 2] > 127) road[i] = 0;
  for (const it of D.items) if (it.t === "road") line(cells(it.g), 2);
  const lon = i => (x0 + (i + .5) / CELL) / n * 360 - 180, lat = Array.from({ length: H }, (_, j) => latAt((y0 + (j + .5) / CELL) / n)), cell = lat.map(v => 40075 * Math.cos(v * RAD) / n / CELL);
  const mid = [lon(W / 2), lat[H >> 1]], reach = Math.max(...[[0, 0], [W - 1, 0], [0, H - 1], [W - 1, H - 1]].map(([i, j]) => dist(mid, [lon(i), lat[j]])));
  const spots = D.water.spots.filter(s => dist(mid, [s.lon, s.lat]) < reach + s.r), wetCell = new Uint8Array(W * H);
  for (let j = 0, i = 0; j < H; j++) for (let k = 0; k < W; k++, i++) wetCell[i] = high[i] < levelAt(lon(k), lat[j], spots) ? 1 : 0;
  const id = p => { const [x, y] = cells([p])[0]; return Math.max(0, Math.min(H - 1, y | 0)) * W + Math.max(0, Math.min(W - 1, x | 0)); };
  return { z, W, H, high, road, places, lake, bad, wetCell, cell, id, at: k => [lon(k % W), lat[k / W | 0]] };
}
function astar(N, s, g, cost, least) { // cost(куда, откуда, км); least - самая дешёвая цена километра
  const { W, H, cell } = N, G = new Float32Array(W * H).fill(Infinity), P = new Int32Array(W * H).fill(-1), heap = [[0, s]], small = Math.min(...cell) * least;
  const left = k => Math.hypot(k % W - g % W, (k / W | 0) - (g / W | 0)) * small;
  const push = e => { heap.push(e); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => {
    const r = heap[0], l = heap.pop(); if (!heap.length) return r;
    heap[0] = l;
    for (let i = 0; ;) { let c = 2 * i + 1; if (c >= heap.length) return r; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) return r; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; }
  };
  G[s] = 0;
  while (heap.length) {
    const [f, k] = pop(); if (k === g) break;
    if (f > G[k] + left(k) + .01) continue;
    const i = k % W, j = k / W | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const a = i + di, b = j + dj; if (!di && !dj || a < 0 || b < 0 || a >= W || b >= H) continue;
      const q = b * W + a, c = G[k] + cost(q, k, Math.hypot(di, dj) * cell[j]);
      if (c < G[q]) { G[q] = c; P[q] = k; push([c + left(q), q]); }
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
const LAND = N => [k => !N.wetCell[k] && (!N.lake(k) || N.road[k]), 10, .45, (q, k, d) => d * [1, .6, .45][N.road[q]] * (N.bad(q) ? 5 : 1) * (1 + Math.min(3, Math.abs(N.high[q] - N.high[k]) / d / 25))];
const SEA = N => [k => N.wetCell[k] || N.lake(k), 30, 1, (q, k, d) => d];
function trace(N, A, B, [ok, far, least, price]) { // null - пути нет, false - сюда так не добраться вовсе
  const s = snap(N, A, ok, far), g = snap(N, B, ok, far); if (s < 0 || g < 0) return false;
  const ks = astar(N, s, g, (q, k, d) => ok(q) ? price(q, k, d) : Infinity, least); if (!ks) return null;
  let pts = ks.map(N.at);
  for (let r = 0; r < 3; r++) pts = pts.map((p, i) => i && i < pts.length - 1 ? [(pts[i - 1][0] + 2 * p[0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * p[1] + pts[i + 1][1]) / 4] : p);
  pts = [A, ...pts.slice(1, -1), B];
  const acc = [0]; for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + dist(pts[i - 1], pts[i]));
  return { pts, acc, km: acc[acc.length - 1], road: ks.filter(k => N.road[k]).length / ks.length };
}
async function along(N, w) { // что рядом с дорогой: где ночевать
  if (N.z < 6) { // дальний путь: на такой мелкой карте почти нет городов, берём их вдоль дороги покрупнее
    const tiles = [...new Set(w.pts.map(p => unit(p).map(v => Math.floor(v * 64)).join()))].slice(0, 80);
    N.places = (await Promise.all(tiles.map(t => { const [x, y] = t.split(",").map(Number); return oldTile(6, x, y).then(L => towns(L.place, 6, x, y), () => []); }))).flat();
  }
  const seen = new Set(), all = [...D.items.filter(i => ["city", "base", "bunker"].includes(i.t) && !wet.has(i.id)).map(i => ({ name: i.name || KINDS[i.t][1], at: i.g, sub: KINDS[i.t][1] + (D.factions[i.f] ? ", " + D.factions[i.f].name : "") })),
    ...N.places.map(p => ({ ...p, sub: RUINS[p.c] + ", развалины" }))];
  return all.map(p => {
    let b = Infinity, k = 0; w.pts.forEach((q, i) => { if (Math.abs(q[1] - p.at[1]) < .5) { const d = dist(p.at, q); if (d < b) { b = d; k = w.acc[i]; } } });
    return { ...p, b, k };
  }).filter(p => p.b < Math.max(9, N.cell[N.H >> 1]) && !seen.has(p.name) && seen.add(p.name))
    .map(p => ({ ...p, bad: N.wetCell[N.id(p.at)] ? "под водой, ночевать нельзя" : areasAt(p.at).some(a => a.t === "rad") ? "радиация, ночевать нельзя" : "" }));
}
async function findWays(A, B) {
  B = [B[0] + 360 * Math.round((A[0] - B[0]) / 360), B[1]]; // через Берингов пролив короче - идём через него
  let land = null, sea = null;
  for (const pad of [.25, 1.2]) { // не нашлось рядом - ищем обход пошире
    const N = await grid(A, B, pad);
    if (land === null && (land = trace(N, A, B, LAND(N)))) land.near = await along(N, land);
    if (sea === null) sea = trace(N, A, B, SEA(N));
    if (land !== null && sea !== null) break;
  }
  const P = [A, B].map(([o, a]) => [Math.cos(a * RAD) * Math.cos(o * RAD), Math.cos(a * RAD) * Math.sin(o * RAD), Math.sin(a * RAD)]), w = Math.acos(Math.max(-1, Math.min(1, P[0].reduce((s, v, i) => s + v * P[1][i], 0)))) || 1e-9;
  const air = { km: dist(A, B), pts: Array.from({ length: 65 }, (_, i) => { // дуга, какой её видит самолёт
    const t = i / 64, [x, y, z] = [0, 1, 2].map(k => (Math.sin((1 - t) * w) * P[0][k] + Math.sin(t * w) * P[1][k]) / Math.sin(w));
    return [Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD];
  }) };
  air.pts.forEach((p, i, l) => { if (i) p[0] += 360 * Math.round((l[i - 1][0] - p[0]) / 360); else p[0] = A[0]; });
  return { foot: land, car: land, heli: air, plane: air, boat: sea };
}
const hours = h => h < 1 ? `${Math.max(1, Math.round(h * 60))} мин` : h < 2 ? `${h.toFixed(1).replace(".", ",")} ч` : h < 48 ? `${Math.round(h)} ч` : `${Math.round(h / 24)} дн`;
const SPEED = { car: 45, heli: 220, plane: 450, boat: 25 }; // км в час; пешком 30 км в день
const lasts = (m, km) => m === "foot" ? km < 30 ? hours(km / 4) : `${Math.round(km / 30)} дн` : hours(km / SPEED[m]);
function nights(w, step) { // подходящее место раз в step км
  const out = [], rest = step > 100 ? 30 : 8;
  for (let t = step; t < w.km - rest;) {
    const score = p => (p.bad ? 1e6 : 0) + Math.abs(p.k - t) - (!p.c || p.c === "city" ? step * .15 : 0); // большой город и живое место лучше
    const c = w.near.filter(p => Math.abs(p.k - t) < step / 2 && p.k > rest && p.k < w.km - rest && !out.includes(p)).sort((p, q) => score(p) - score(q))[0];
    if (c) out.push(c); t = Math.max(t, c ? c.k : 0) + step;
  }
  return out;
}
function wayHint() { return ends.a && !ends.b ? `Откуда: ${ends.a.name}. Нажми на карте, куда, или найди поиском` : ends.b && !ends.a ? `Куда: ${ends.b.name}. Нажми на карте, откуда, или найди поиском` : ""; }
function drawWay(pts, beds) {
  for (const p of wayPins) p.remove(); wayPins = [];
  map.getSource("way").setData(fc(pts ? [feat("LineString", pts, {})] : []));
  for (const p of beds || []) wayPins.push(new maplibregl.Marker({ element: el("div", { className: "nite", textContent: "🛏" }) }).setLngLat(p.at).addTo(map));
  if (ends.a) wayPins.push(pin(ends.a.at, "А", "#fff")); if (ends.b) wayPins.push(pin(ends.b.at, "Б", "#e8b800"));
}
function dropWay() { asked++; ends.a = ends.b = way = null; onWay = false; if (map && map.getSource("way")) drawWay(); hint(""); }
function setEnd(k, p) {
  const other = ends[k === "a" ? "b" : "a"]; if (other && dist(other.at, p.at) < 1) return hint("Это то же самое место. Выбери другое");
  ends[k] = p; way = null; hereAt(null); drawWay();
  if (other) return showWay();
  $("sheet").hidden = true; hint(wayHint());
}
async function showWay() {
  const run = ++asked, { a, b } = ends; hint("");
  sheet(el("h2", { textContent: "Считаю путь..." }), el("p", { className: "dim", textContent: `${a.name} - ${b.name}` })); await wait(30);
  let w; try { w = await findWays(a.at, b.at); } catch (e) { console.warn(e); if (run === asked) { dropWay(); close(); hint("Не получилось посчитать путь, попробуй ещё раз"); } return; }
  if (run !== asked) return;
  way = w; wayView(["car", "boat", "heli"].find(m => w[m]), true);
}
function wayView(m = mode, fit) {
  mode = m; const w = way[m], beds = m === "car" ? nights(w, 220) : m === "foot" ? nights(w, 30) : [], show = beds.slice(0, 30);
  const through = t => { let s = 0; const g = D.items.filter(i => i.t === t).flatMap(i => i.g); if (w.acc && g.length) for (let i = 1; i < w.pts.length; i++) if (inside(g, w.pts[i])) s += w.acc[i] - w.acc[i - 1]; return Math.round(s); };
  const rad = through("rad"), mines = through("mines");
  drawWay(w.pts, show.filter(p => !p.bad));
  sheet(el("h2", { className: "sum", textContent: `${Math.round(w.km)} км · ${lasts(m, w.km)}` }),
    el("p", { className: "dim", textContent: `${ends.a.name} - ${ends.b.name}, ${m === "boat" ? "по воде" : !w.near ? "по прямой" : w.road > .7 ? "по старым дорогам" : w.road > .3 ? "по дорогам и бездорожью" : "по бездорожью"}` }),
    el("div", { className: "modes" }, ...Object.entries(MODES).map(([k, [icon, title]]) => {
      const b = el("button", { className: k === m ? "on" : "", disabled: !way[k], title, onclick: () => wayView(k) }, icon, el("b", { textContent: way[k] ? lasts(k, way[k].km) : "нет" })); b.setAttribute("aria-label", title); return b;
    })),
    rad ? info("☢️", "Радиация по пути", `${rad} км`) : null, mines ? info("💥", "Минное поле по пути", `${mines} км`) : null,
    show.length ? el("h3", { textContent: "Где переночевать" }) : null, ...show.map(p => info(p.bad ? "⛔" : "🏚", p.name, `${Math.round(p.k)} км`, p.bad || p.sub)),
    beds.length > show.length ? el("p", { className: "dim", textContent: `И ещё ${beds.length - show.length}` }) : null);
  onWay = true; if (!fit) return;
  const b = new maplibregl.LngLatBounds(); for (const p of w.pts) b.extend(p);
  const wide = innerWidth >= 760; map.fitBounds(b, { maxZoom: 9, padding: { top: 70, left: 30, right: wide ? 430 : 60, bottom: wide ? 40 : $("sheet").offsetHeight + 25 } });
}

// ---------- фракции ----------
function glow(f) { // земли одной фракции ярко, остальное бледно
  if (f === lit) return; lit = f;
  const set = (id, prop, on, off, base) => map.setPaintProperty(id, prop, f ? ["case", ["==", ["get", "f"], f], on, off] : base);
  set("terr-fill", "fill-opacity", .85, .1, .5); set("terr-line", "line-opacity", 1, .15, 1); set("terr-name", "text-opacity", 1, .25, 1);
  set("points", "icon-opacity", 1, .35, 1); set("points", "text-opacity", 1, .35, 1);
  map.setPaintProperty("zone-fill", "fill-opacity", f ? .15 : 1); map.setPaintProperty("zone-line", "line-opacity", f ? .15 : .8);
  if (f) for (const i of LAYERS.terr[1]) map.setLayoutProperty(i, "visibility", "visible"); else showLayer("terr");
}
function factionsView(f) {
  const y = $("sheet").querySelector(".lit") ? $("sheet").scrollTop : 0; glow(f === lit ? "" : f);
  sheet(el("h2", { textContent: "Фракции" }), el("p", { className: "dim", textContent: "Нажми, чтобы увидеть её земли" }), ...factionRows());
  $("sheet").scrollTop = y; const on = $("sheet").querySelector(".lit"); if (on) on.scrollIntoView({ block: "nearest" });
  const land = lit && lands.find(x => x.properties.f === lit); hint(lit && !land ? "Её земель на карте пока нет" : "");
  if (land) map.easeTo({ center: land.geometry.coordinates, zoom: 2.8, padding: { bottom: innerWidth >= 760 ? 0 : $("sheet").offsetHeight, top: 0, left: 0, right: 0 } });
}
const factionRows = () => Object.entries(D.factions).map(([k, f]) => el("button", { className: "key" + (k === lit ? " lit" : ""), onclick: () => factionsView(k) }, square(f.color), f.name));
