"use strict";
// Природа и города: спутниковая карта земного покрова, перекрашенная под нашу карту. Довоенная: города - это где стоят здания
const NATURE = { // цвет, как на картинке, и название
  city: ["#ffe296", "Города: здесь стоят здания"], forest: ["#2c5234", "Лес"], thin: ["#627448", "Редкий лес и болота"], field: ["#969a54", "Поля"], steppe: ["#c4aa62", "Степь"],
  tundra: ["#868476", "Тундра"], desert: ["#ceb68c", "Пустыня"], rock: ["#7e7064", "Горы"], snow: ["#e2e8ec", "Снег и лёд"],
};
const COVER = [[33, 138, 33], [49, 204, 49], [152, 204, 49], [150, 250, 150], [141, 186, 141], [186, 141, 141], [245, 222, 179], [218, 235, 157], [255, 213, 0], [240, 185, 103], [71, 131, 181], [250, 239, 115], [255, 0, 0], [153, 147, 86], [255, 255, 255], [191, 191, 189]]
  .reduce((m, [r, g, b], i) => m.set(r << 16 | g << 8 | b, i + 1), new Map()); // цвет у NASA -> номер класса 1-16, старая вода останется 0
const wildName = (c, lat) => c <= 5 ? "forest" : c === 8 || c === 11 || c === 9 && lat > 50 ? "thin" : c === 9 || c === 10 ? lat > 64 ? "tundra" : "steppe" : c === 12 || c === 14 ? "field" : c === 13 ? "city" : c === 15 ? "snow" : c < 8 && lat > 55 ? "tundra" : "desert";
const covers = new Map(), reliefs = new Map(), once = (store, k, most, make) => {
  if (!store.has(k)) { const p = make(); store.set(k, p); p.catch(() => store.delete(k)); if (store.size > most) store.delete(store.keys().next().value); }
  return store.get(k);
};
const cover = (z, x, y) => once(covers, `${z}/${x}/${y}`, 60, async () => { // классы и готовые цвета одной плитки
  const r = await fetch(`https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual/default/2020-01-01/GoogleMapsCompatible_Level8/${z}/${y}/${x}.png`);
  if (!r.ok) throw Error("природа " + r.status);
  const c = el("canvas", { width: 256, height: 256 }), g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(await createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" }), 0, 0);
  const img = g.getImageData(0, 0, 256, 256), d = img.data, k = new Uint8Array(65536);
  for (let i = 0; i < 65536; i++) k[i] = COVER.get(d[i * 4] << 16 | d[i * 4 + 1] << 8 | d[i * 4 + 2]) || 0;
  for (let i = 1; i < 65536; i++) if (!k[i]) k[i] = i % 256 && k[i - 1] || i > 255 && k[i - 256] || 0; // берег: где вода теперь, решают высоты, цвет берём у соседней суши
  for (let i = 65534; i >= 0; i--) if (!k[i]) k[i] = i % 256 < 255 && k[i + 1] || i < 65280 && k[i + 256] || 0;
  const rgb = Object.fromEntries(Object.entries(NATURE).map(([n, [h]]) => [n, [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))]));
  for (let j = 0, i = 0; j < 256; j++) {
    const lat = latAt((y + (j + .5) / 256) / 2 ** z), row = Array.from({ length: 17 }, (_, c) => rgb[c ? wildName(c, lat) : "field"]);
    for (let x = 0; x < 256; x++, i++) { const p = row[k[i]]; d[i * 4] = p[0]; d[i * 4 + 1] = p[1]; d[i * 4 + 2] = p[2]; d[i * 4 + 3] = 255; }
  }
  const s = d.slice(), turns = z < 8 ? 1 : 3; // снимок состоит из квадратов по полкилометра, смягчаем края
  for (let t = 0; t < turns; t++) for (const [step, end] of [[4, i => i % 256 === 255], [1024, i => i > 65279]]) {
    s.set(d); for (let i = 0; i < 65536; i++) for (let o = i * 4, e = o + 3; o < e; o++) d[o] = (2 * s[o] + s[(step === 4 ? i % 256 === 0 : i < 256) ? o : o - step] + s[end(i) ? o : o + step]) / 4;
  }
  g.putImageData(img, 0, 0); return { k, c };
});
// Горы: перепад высот в квадратах примерно 20 на 20 км
const blockOf = z => z > 4 ? 8 : 4;
const relief = (z, x, y) => once(reliefs, `${z}/${x}/${y}`, 60, async () => {
  const h = await getHeights(z, x, y), B = blockOf(z), n = 256 / B, out = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let a = 9e9, b = -9e9; for (let v = 0; v < B; v++) for (let u = 0; u < B; u++) { const e = h[(j * B + v) * 256 + i * B + u]; if (e < a) a = e; if (e > b) b = e; } out[j * n + i] = b - Math.max(a, 0); }
  return out;
});
async function mountains(z, x, y) { // функция: насколько гориста точка плитки, 0-1
  const q = Math.min(z, 5), n = 256 / blockOf(q), size = n / 2 ** (z - q), all = n * 2 ** q, x0 = x * size - .5, y0 = y * size - .5, tiles = new Map();
  const near = (v, w) => [Math.floor(v), Math.floor(v + w) + 1], [a, b] = near(x0, size), [c, d] = near(y0, size).map(v => Math.max(0, Math.min(all - 1, v))), jobs = [];
  for (let j = c / n | 0; j <= (d / n | 0); j++) for (let i = Math.floor(a / n); i <= Math.floor(b / n); i++) jobs.push(relief(q, (i + 2 ** q) % 2 ** q, j).then(r => tiles.set(`${i}/${j}`, r)));
  await Promise.all(jobs);
  const w = b - a + 1, g = new Float32Array(w * (d - c + 1)); // нужный кусок одним полем
  for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) g[(j - c) * w + i - a] = tiles.get(`${Math.floor(i / n)}/${j / n | 0}`)[(j % n) * n + (i % n + n) % n];
  return (u, v) => { // u, v - доли плитки
    const p = x0 + u * size, r = Math.max(c, Math.min(d - 1e-3, y0 + v * size)), i = Math.floor(p), j = Math.floor(r), s = p - i, t = r - j, o = (j - c) * w + i - a, l = Math.min(d - c, j - c + 1) * w + i - a;
    return Math.max(0, Math.min(1, ((g[o] * (1 - s) + g[o + 1] * s) * (1 - t) + (g[l] * (1 - s) + g[l + 1] * s) * t - 330) / 420));
  };
}
const snowLine = lat => 2700 + Math.max(0, Math.min(1, (42 - Math.abs(lat)) / 9)) * 2700; // на юге снег лежит выше: Альпы 2700 м, Тибет 5400
async function wild(z, x, y, h) { // цвета плитки без теней: природа, горы, снег на вершинах
  const q = Math.min(z, 8), up = z - q, [{ c }, hill] = await Promise.all([cover(q, x >> up, y >> up), mountains(z, x, y)]), n = 256 / 2 ** up;
  const g = el("canvas", { width: 256, height: 256 }).getContext("2d", { willReadFrequently: true }); g.drawImage(c, (x % 2 ** up) * n, (y % 2 ** up) * n, n, n, 0, 0, 256, 256);
  const d = g.getImageData(0, 0, 256, 256).data;
  for (let j = 0, i = 0; j < 256; j++) { const line = snowLine(latAt((y + j / 256) / 2 ** z)); for (let k = 0; k < 256; k++, i++) {
    const e = h[i]; if (e < 250) continue;
    const m = hill(k / 256, j / 256) * Math.min(1, (e - 250) / 500) * .85, s = Math.max(0, Math.min(1, (e - line) / 500)), o = i * 4;
    d[o] = mix(mix(d[o], 126, m), 226, s); d[o + 1] = mix(mix(d[o + 1], 112, m), 232, s); d[o + 2] = mix(mix(d[o + 2], 100, m), 236, s);
  } }
  return d;
}
async function natureAt([lon, lat]) { // что здесь растёт, словом
  const n = 2 ** 8, [u, v] = unit([lon, lat]), x = Math.floor(u * n), y = Math.floor(v * n), i = Math.min(255, (v * n - y) * 256 | 0) * 256 + Math.min(255, (u * n - x) * 256 | 0), X = (x % n + n) % n;
  const [{ k }, h, hill] = await Promise.all([cover(8, X, y), getHeights(8, X, y), mountains(8, X, y)]), name = k[i] ? wildName(k[i], lat) : "field", what = NATURE[name][1].split(":")[0].toLowerCase();
  if (h[i] > snowLine(lat) + 250) return "горы, снег"; if (name === "city") return "застройка"; return hill(u * n - x, v * n - y) > .5 && h[i] > 500 ? name === "snow" || name === "desert" ? "горы" : "горы, " + what : what;
}
// ---------- включить и выключить ----------
const terrBase = () => LAYERS.nature[2] ? .12 : .5, radBase = () => LAYERS.nature[2] ? .6 : 1; // заливка фракций и радиация не закрывают природу
function showNature() {
  map.setPaintProperty("terr-fill", "fill-opacity", terrBase()); if (map.getLayer("rad-force")) map.setPaintProperty("rad-force", "raster-opacity", radBase());
  map.setLayoutProperty("terr-edge", "visibility", LAYERS.nature[2] && LAYERS.terr[2] ? "visible" : "none");
}
