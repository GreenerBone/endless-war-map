"use strict";
// Кисть и ластик: территории, зоны, старые дороги и ж/д. Фигуры складывает и вычитает Clipper в целых числах.
const WORLD = 2 ** 25, C = ClipperLib, CDN = "https://cdn.jsdelivr.net/npm/";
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
function getRoadTools() {
  return roadTools ||= Promise.all([import(CDN + "@mapbox/vector-tile@1.3.1/+esm"), import(CDN + "pbf@3.3.0/+esm"), import(CDN + "vt-pbf@3.1.3/+esm"),
    fetch("https://tiles.openfreemap.org/planet").then(r => r.json())]).then(([a, b, c, t]) => ({ VectorTile: a.VectorTile, Pbf: b.default, vt: c, url: t.tiles[0] }));
}
const BIG = new Set(["motorway", "trunk"]), SMALL = new Set(["primary", "secondary", "tertiary", "minor"]);
function cutLines(op, lines, mask) {
  const c = new C.Clipper(), tree = new C.PolyTree(), F = C.PolyFillType;
  c.AddPaths(lines, C.PolyType.ptSubject, false); c.AddPaths(mask, C.PolyType.ptClip, true);
  c.Execute(op, tree, F.pftEvenOdd, F.pftEvenOdd);
  return C.Clipper.OpenPathsFromPolyTree(tree);
}
async function wayTile(url, signal) {
  const [, z, x, y] = url.match(/(\d+)\/(\d+)\/(\d+)/).map(Number), T = await getRoadTools();
  const r = await fetch(T.url.replace("{z}", z).replace("{x}", x).replace("{y}", y), { signal });
  if (!r.ok) throw Error("дороги " + r.status);
  const src = new T.VectorTile(new T.Pbf(await r.arrayBuffer())).layers.transportation, got = { big: [], small: [], rail: [] };
  if (!src) return { data: new ArrayBuffer(0) };
  for (let i = 0; i < src.length; i++) {
    const f = src.feature(i), k = f.properties.class, to = k === "rail" ? "rail" : BIG.has(k) ? "big" : SMALL.has(k) ? "small" : "";
    if (to && f.type === 2) for (const l of f.loadGeometry()) if (l.length > 1) got[to].push(l.map(p => ({ X: p.x, Y: p.y })));
  }
  const n = 2 ** z, tx = x / n * 360 - 180 < -169 ? x + n : x, E = src.extent, layers = {};
  const put = (layer, lines, big) => lines.length && (layers[layer] ||= { features: [] }).features.push({ type: 2, geometry: lines.map(l => l.map(p => [p.X, p.Y])), tags: { big } });
  for (const k in got) {
    const way = k === "rail" ? "rail" : "road", lines = got[k];
    const mask = toPaths(D.gone[way]).map(p => p.map(q => ({ X: Math.round((q.X / WORLD * n - tx) * E), Y: Math.round((q.Y / WORLD * n - y) * E) })))
      .filter(p => p.some(q => q.X > -200) && p.some(q => q.X < E + 200) && p.some(q => q.Y > -200) && p.some(q => q.Y < E + 200));
    put(way, mask.length ? cutLines(MINUS, lines, mask) : lines, k === "big");
    if (mask.length) put(way + "_gone", cutLines(COMMON, lines, mask), k === "big");
  }
  return { data: T.vt.fromGeojsonVt(layers, { version: 2, extent: E }).slice().buffer };
}
function redrawWays() { map.getSource("ways").setTiles([`ways://{z}/{x}/{y}?${++wayV}`]); }

// ---------- мазок ----------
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
  const show = () => {
    const p = { k: "brush", w: brush.px * 2, c: brush.erase ? "#ffffff" : brush.kind === "terr" ? color(brush.f) : { anarchy: "#111519", rad: "#c4ff38", mines: "#ff783c" }[brush.kind] || "#ffd98a" };
    map.getSource("edit").setData(fc([pts.length > 1 ? feat("LineString", pts, p) : feat("Point", pts[0], p)]));
  };
  const stop = () => { map.off(go, move); map.off(end, done); map.off("touchcancel", stop); renderEdit(); };
  const move = ev => {
    if (ev.originalEvent.touches && ev.originalEvent.touches.length > 1) return stop(); // второй палец - двигаем карту, мазок не считаем
    pts.push([ev.lngLat.lng, ev.lngLat.lat]); show();
  };
  const done = () => { stop(); dragged = true; setTimeout(() => dragged = false, 60); paint(pts); };
  map.on(go, move); map.on(end, done); map.on("touchcancel", stop); show();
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
  size.oninput = () => { brush.px = +size.value; n.textContent = size.value; $("cursor").style.width = $("cursor").style.height = brush.px * 2 + "px"; }; size.oninput();
  const mode = (t, on, fn) => bt(t, again(fn), on ? "on" : "");
  sheet(el("h2", { textContent: "Кисть" }), row(
    mode(way ? "Вернуть" : "Рисовать", !brush.hand && !brush.erase, () => { brush.hand = brush.erase = false; }),
    mode("Стереть", !brush.hand && brush.erase, () => { brush.hand = false; brush.erase = true; }),
    mode("Двигать карту", brush.hand, () => { brush.hand = true; })),
  field("Что", kind), brush.kind === "terr" && !brush.erase ? field("Чьё", fSelect(brush.f, v => brush.f = v, true)) : null,
  el("label", {}, "Размер ", n, size), bt("Назад", editSheet));
  hint(brush.hand ? "Двигай карту. Потом выбери, чем рисовать" : way ? (brush.kind === "rail" ? "Красное стёрто. Ж/д видно, если приблизить карту" : "Красным показано стёртое") : "Одним пальцем рисуешь, двумя двигаешь карту");
}
addEventListener("pointermove", e => { if (e.pointerType === "mouse") { $("cursor").style.left = e.clientX + "px"; $("cursor").style.top = e.clientY + "px"; } });
