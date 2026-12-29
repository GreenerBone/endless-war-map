"use strict";
// Кисть и ластик: территории, зоны, старые дороги и ж/д. Фигуры складывает и вычитает Clipper в целых числах.
const WORLD = 2 ** 25, C = ClipperLib;
const BRUSH = { terr: "Территория", anarchy: "Анархия, руины", rad: "Радиация", mines: "Минное поле", road: "Дороги", rail: "Железные дороги" };
const isWay = k => k === "road" || k === "rail";
const brush = { kind: "terr", f: "", erase: false, px: 30, hand: false };

// мир режем по Берингову проливу, а не по 180: иначе Чукотка рвётся пополам
const toW = ([lon, lat]) => {
  if (lon < -169) lon += 360; else if (lon > 191) lon -= 360;
  return { X: Math.round((lon + 180) / 360 * WORLD), Y: Math.round((.5 - Math.asinh(Math.tan(lat * RAD)) / 2 / Math.PI) * WORLD) };
};
const fromW = p => [+(p.X / WORLD * 360 - 180).toFixed(4), +(Math.atan(Math.sinh(Math.PI * (1 - 2 * p.Y / WORLD))) / RAD).toFixed(4)];
const toPaths = g => g.flat().map(r => r.map(toW));
const { ctUnion: UNION, ctDifference: MINUS, ctIntersection: COMMON } = C.ClipType;
function combine(op, g, stroke) { // g - куски [[контур, дыра...]...], stroke - пути Clipper
  const c = new C.Clipper(), tree = new C.PolyTree(), F = C.PolyFillType;
  c.AddPaths(toPaths(g), C.PolyType.ptSubject, true); c.AddPaths(stroke, C.PolyType.ptClip, true);
  c.Execute(op, tree, F.pftEvenOdd, F.pftNonZero);
  return C.JS.PolyTreeToExPolygons(tree).map(p => [p.outer, ...p.holes].map(r => r.map(fromW)));
}
function strokeShape(points, px) {
  const r = px * WORLD / (512 * 2 ** map.getZoom()), o = new C.ClipperOffset(2, Math.max(1, r * .015)), out = new C.Paths();
  o.AddPath(points.map(toW), C.JoinType.jtRound, C.EndType.etOpenRound); o.Execute(out, r);
  return out;
}

// ---------- старые дороги: из плитки вырезаем стёртое ----------
let roadTools, wayV = 0;
async function lib(u) { for (let n = 0; ; n++) try { return await import(u); } catch (e) { if (n > 5) throw e; await wait(300 * (n + 1)); } } // плохая связь: пробуем ещё
function getRoadTools() {
  return roadTools ||= Promise.all([lib("./lib/mapbox-vector-tile-1-3-1.js"), lib("./lib/pbf-3-3-0.js"), lib("./lib/vt-pbf-3-1-3.js"),
    fetch("https://tiles.openfreemap.org/planet").then(r => r.json())]).then(([a, b, c, t]) => ({ VectorTile: a.VectorTile, Pbf: b.default, vt: c, url: t.tiles[0] })).catch(e => { roadTools = null; throw e; }); // в следующий раз попробуем снова
}
const BIG = new Set(["motorway", "trunk"]), SMALL = new Set(["primary", "secondary", "tertiary", "minor"]);
function cutLines(op, lines, mask) {
  const c = new C.Clipper(), tree = new C.PolyTree(), F = C.PolyFillType;
  c.AddPaths(lines, C.PolyType.ptSubject, false); c.AddPaths(mask, C.PolyType.ptClip, true);
  c.Execute(op, tree, F.pftEvenOdd, F.pftEvenOdd);
  return C.Clipper.OpenPathsFromPolyTree(tree);
}
function chain(lines) { // в данных дорога нарезана на куски у каждого моста и съезда - склеиваем в длинные линии
  const ends = new Map(), key = p => p.X + ":" + p.Y, used = new Set(), out = [];
  const dir = (p, q) => { const d = Math.hypot(q.X - p.X, q.Y - p.Y) || 1; return [(q.X - p.X) / d, (q.Y - p.Y) / d]; };
  for (const l of lines) for (const p of [l[0], l[l.length - 1]]) ends.has(key(p)) ? ends.get(key(p)).push(l) : ends.set(key(p), [l]);
  const grow = c => {
    for (;;) {
      const e = c[c.length - 1], [x, y] = dir(c[c.length - 2], e); let best = null, top = .7; // круче 45 градусов - уже поворот на другую дорогу
      for (const l of ends.get(key(e))) if (!used.has(l)) for (const r of [l, [...l].reverse()]) if (key(r[0]) === key(e)) {
        const d = dir(r[0], r[1]), t = d[0] * x + d[1] * y; if (t > top) { top = t; best = [l, r]; }
      }
      if (!best) return c;
      used.add(best[0]); c.push(...best[1].slice(1));
    }
  };
  for (const l of lines) if (!used.has(l)) { used.add(l); out.push(grow(grow([...l]).reverse())); }
  return out;
}
function thin(lines, gap) { // у вокзала двадцать путей рядом: идущие вдоль другой линии ближе gap не рисуем
  const cells = new Map(), out = [], size = l => l.slice(1).reduce((s, p, i) => s + Math.hypot(p.X - l[i].X, p.Y - l[i].Y), 0);
  chain(lines).map(l => [size(l), l]).sort((p, q) => q[0] - p[0]).forEach(([, l], n) => {
    const seg = [];
    for (let i = 1; i < l.length; i++) {
      const p = l[i - 1], q = l[i], len = Math.hypot(q.X - p.X, q.Y - p.Y), k = Math.ceil(len / gap * 2);
      for (let s = 0; s < k; s++) seg.push({ a: at(p, q, s / k), b: at(p, q, (s + 1) / k), m: at(p, q, (s + .5) / k), x: (q.X - p.X) / len, y: (q.Y - p.Y) / len, len: len / k });
    }
    for (const s of seg) {
      const cx = Math.floor(s.m.X / gap), cy = Math.floor(s.m.Y / gap); s.cell = cx + ":" + cy; s.off = false;
      for (let i = -1; i < 2 && !s.off; i++) for (let j = -1; j < 2 && !s.off; j++) s.off = (cells.get(cx + i + ":" + (cy + j)) || []).some(o => {
        const dx = o.m.X - s.m.X, dy = o.m.Y - s.m.Y;
        return o.n !== n && Math.abs(o.x * s.x + o.y * s.y) > .85 && Math.abs(dx * s.x + dy * s.y) < gap * .3 && Math.abs(dx * s.y - dy * s.x) < gap;
      });
    }
    const runs = []; // короткие обрывки и короткие пропуски не нужны: линия остаётся целой
    for (const s of seg) { const r = runs[runs.length - 1]; r && r.off === s.off ? (r.s.push(s), r.len += s.len) : runs.push({ off: s.off, s: [s], len: s.len }); }
    if (runs.length > 1) for (const r of runs) if (r.len < gap * 2) r.off = !r.off;
    let cur = null;
    for (const r of runs) for (const s of r.s) {
      if (r.off) { cur = null; continue; }
      if (cur) cur.push(s.b); else out.push(cur = [s.a, s.b]);
      s.n = n; cells.has(s.cell) ? cells.get(s.cell).push(s) : cells.set(s.cell, [s]);
    }
  });
  return out;
}
const at = (p, q, t) => ({ X: Math.round(p.X + (q.X - p.X) * t), Y: Math.round(p.Y + (q.Y - p.Y) * t) });
const GAP = { big: 9, small: 4, rail: 14 }; // в точках экрана
async function wayTile(url, signal) {
  const [, z, x, y] = url.match(/(\d+)\/(\d+)\/(\d+)/).map(Number), T = await getRoadTools();
  const r = await fetch(T.url.replace("{z}", z).replace("{x}", x).replace("{y}", y), { signal });
  if (!r.ok) throw Error("дороги " + r.status);
  const src = new T.VectorTile(new T.Pbf(await r.arrayBuffer())).layers.transportation, got = { big: [], small: [], rail: [] };
  if (!src) return { data: new ArrayBuffer(0) };
  for (let i = 0; i < src.length; i++) {
    const f = src.feature(i), k = f.properties.class, to = f.properties.service || f.properties.ramp ? "" : k === "rail" ? "rail" : BIG.has(k) ? "big" : SMALL.has(k) ? "small" : ""; // без запасных путей и съездов
    if (to && f.type === 2) for (const l of f.loadGeometry()) if (l.length > 1) got[to].push(l.map(p => ({ X: p.x, Y: p.y })));
  }
  const n = 2 ** z, tx = x / n * 360 - 180 < -169 ? x + n : x, E = src.extent, layers = {};
  const put = (layer, lines, big) => lines.length && (layers[layer] ||= { features: [] }).features.push({ type: 2, geometry: lines.map(l => l.map(p => [p.X, p.Y])), tags: { big } });
  for (const k in got) {
    const way = k === "rail" ? "rail" : "road", lines = thin(got[k], GAP[k] * E / 512);
    const mask = toPaths(D.gone[way]).map(p => p.map(q => ({ X: Math.round((q.X / WORLD * n - tx) * E), Y: Math.round((q.Y / WORLD * n - y) * E) })))
      .filter(p => p.some(q => q.X > -200) && p.some(q => q.X < E + 200) && p.some(q => q.Y > -200) && p.some(q => q.Y < E + 200));
    put(way, mask.length ? cutLines(MINUS, lines, mask) : lines, k === "big");
    if (mask.length) put(way + "_gone", cutLines(COMMON, lines, mask), k === "big");
  }
  return { data: T.vt.fromGeojsonVt(layers, { version: 2, extent: E }).slice().buffer };
}
function redrawWays() { map.getSource("ways").setTiles([`ways://{z}/{x}/{y}?${++wayV}`]); }

// ---------- мазок ----------
const ring = (x, y) => { const c = $("cursor").style; c.left = x + "px"; c.top = y + "px"; }; // кружок - область, которую закрасит кисть
function paint(points) {
  const s = strokeShape(points, brush.px), k = brush.kind, was = JSON.stringify(D);
  try {
    if (isWay(k)) { D.gone[k] = combine(brush.erase ? UNION : MINUS, D.gone[k], s); }
    else {
      const cut = (it, yes) => { if (yes) it.g = combine(MINUS, it.g, s); };
      const solid = k === "terr" || k === "anarchy"; // у земли один хозяин: новое закрашивает старое
      for (const it of D.items) cut(it, brush.erase || !solid ? brush.erase && it.t === k : it.t === "anarchy" && k !== "anarchy" || it.t === "terr" && !(k === "terr" && it.f === brush.f));
      if (solid && !(brush.erase && k === "anarchy")) for (const f of new Set(Object.values(D.countries)))
        D.cut[f] = combine(!brush.erase && k === "terr" && f === brush.f ? MINUS : UNION, D.cut[f] || [], s);
      if (!brush.erase) {
        const same = D.items.filter(i => i.t === k && (k !== "terr" || i.f === brush.f));
        let it = same.find(i => combine(COMMON, i.g, s).length) || k === "terr" && same[0];
        if (!it) D.items.push(it = { id: uid(), t: k, name: "", f: k === "terr" ? brush.f : "", note: "", g: [] });
        it.g = combine(UNION, it.g, s);
      }
      D.items = D.items.filter(i => shapeOf(i) !== "area" || i.g.length);
    }
  } catch (e) { console.error(e); D = JSON.parse(was); return hint("Мазок не получился, попробуй ещё раз"); }
  if (JSON.stringify(D) === was) return;
  undo.push(was); if (undo.length > 40) undo.shift(); $("bUndo").hidden = false;
  changed(); if (isWay(k)) redrawWays();
}
function startStroke(e) {
  e.preventDefault();
  const pts = [[e.lngLat.lng, e.lngLat.lat]], mouse = e.type === "mousedown", [go, end] = mouse ? ["mousemove", "mouseup"] : ["touchmove", "touchend"];
  const show = ev => {
    ring(ev.point.x, ev.point.y);
    const p = { k: "brush", w: brush.px * 2, c: brush.erase ? "#ffffff" : brush.kind === "terr" ? color(brush.f) : { anarchy: "#111519", rad: "#c4ff38", mines: "#ff783c" }[brush.kind] || "#ffd98a" };
    map.getSource("edit").setData(fc([pts.length > 1 ? feat("LineString", pts, p) : feat("Point", pts[0], p)]));
  };
  const stop = () => { map.off(go, move); map.off(end, done); map.off("touchcancel", stop); renderEdit(); };
  const move = ev => {
    if (ev.originalEvent.touches && ev.originalEvent.touches.length > 1) return stop(); // второй палец - двигаем карту, мазок не считаем
    pts.push([ev.lngLat.lng, ev.lngLat.lat]); show(ev);
  };
  const done = () => { stop(); dragged = true; setTimeout(() => dragged = false, 60); paint(pts); };
  map.on(go, move); map.on(end, done); map.on("touchcancel", stop); show(e);
}
function showGhosts() { // фантомы стёртого видны, только пока в руке кисть дорог
  const on = tool && tool.mode === "brush" ? brush.kind : "";
  for (const k of ["road", "rail"]) map.setLayoutProperty(`ghost-${k}`, "visibility", on === k ? "visible" : "none");
  if (on && isWay(on)) for (const l of [`old-${on}`, `old-${on}-edge`]) map.setLayoutProperty(l, "visibility", "visible");
  $("cursor").hidden = !on || brush.hand;
}
function brushSheet() {
  tool = { mode: "brush" }; sel = vert = null; renderEdit(); showGhosts();
  if (!D.factions[brush.f]) brush.f = Object.keys(D.factions)[0] || "";
  const way = isWay(brush.kind), again = fn => () => { fn(); brushSheet(); };
  const kind = el("select", {}, ...Object.entries(BRUSH).map(([k, t]) => el("option", { value: k, textContent: t })));
  kind.value = brush.kind; kind.onchange = again(() => { brush.kind = kind.value; brush.erase = isWay(kind.value); });
  const size = el("input", { type: "range", min: 4, max: 120, value: brush.px }), n = el("b", { textContent: brush.px });
  size.oninput = () => { brush.px = +size.value; n.textContent = size.value; $("cursor").style.width = $("cursor").style.height = brush.px * 2 + "px"; preview(); };
  const preview = () => { const top = $("sheet").getBoundingClientRect().top; ring(innerWidth / 2, (top > 100 ? top : innerHeight) / 2); }; // пока палец на ползунке - кружок посреди карты
  const mode = (t, on, fn) => bt(t, again(fn), on ? "on" : "");
  sheet(el("h2", { textContent: "Кисть" }), row(
    mode(way ? "Вернуть" : "Рисовать", !brush.hand && !brush.erase, () => { brush.hand = brush.erase = false; }),
    mode("Стереть", !brush.hand && brush.erase, () => { brush.hand = false; brush.erase = true; }),
    mode("Двигать карту", brush.hand, () => { brush.hand = true; })),
  field("Что", kind), brush.kind === "terr" && !brush.erase ? field("Чьё", fSelect(brush.f, v => brush.f = v, true)) : null,
  el("label", {}, "Размер ", n, size), bt("Назад", editSheet));
  size.oninput();
  hint(brush.hand ? "Двигай карту. Потом выбери, чем рисовать" : way ? (brush.kind === "rail" ? "Красное стёрто. Ж/д видно, если приблизить карту" : "Красным показано стёртое") : "Одним пальцем рисуешь, двумя двигаешь карту");
}
addEventListener("pointermove", e => { if (e.pointerType === "mouse" && e.target.closest("#map")) ring(e.clientX, e.clientY); });
