"use strict";
// Погода: обычная для месяца, не прогноз. Данные climate.json грузятся, только когда погоду открыли
const MON = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"], IN = ["январе", "феврале", "марте", "апреле", "мае", "июне", "июле", "августе", "сентябре", "октябре", "ноябре", "декабре"];
const HEAT = [[-35, "#6a4fb0"], [-20, "#3f6fc4"], [-8, "#5fb0dc"], [0, "#c3e3ea"], [8, "#a8cf8a"], [16, "#eedd7c"], [24, "#ee9a45"], [32, "#c9402f"]], RAIN = [[5, "#efe6c4"], [15, "#b5d9c4"], [25, "#6fb3c6"], [35, "#3f86bd"], [45, "#234f98"], [65, "#4a2f80"]];
const wx = { on: false, kind: "rain", m: 4, run: 0 }; // 4 - май, месяц ролки
let CL = null, clLoad = null;
const climate = () => clLoad ||= fetch("climate.json").then(r => { if (!r.ok) throw Error("погода"); return r.json(); }).then(c => { for (const g of c.grids) for (const k of ["t", "rain", "snow"]) g[k] = g[k].map(s => Int8Array.from(atob(s), ch => ch.charCodeAt(0) << 24 >> 24)); return CL = c; }).catch(e => { clLoad = null; throw e; });
function gridAt(g, list, lon, lat) { // между точками сетки сглаживаем
  const x = (lon - g.lon0) / g.dlon, y = (lat - g.lat0) / g.dlat; if (x < 0 || y < 0 || x > g.nx - 1 || y > g.ny - 1) return null; const i = Math.min(g.nx - 2, x | 0), j = Math.min(g.ny - 2, y | 0), a = x - i, b = y - j, at = (p, q) => list[q * g.nx + p];
  return mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b);
}
function weatherAt([lon, lat]) { // рядом с городом - числа города, иначе сетка
  lon = ((lon + 180) % 360 + 360) % 360 - 180; const c = CL.cities.map(c => [dist([lon, lat], [c.lon, c.lat]), c]).sort((p, q) => p[0] - q[0])[0]; if (c[0] < 40) return { ...c[1], city: c[1].name };
  for (const g of CL.grids) { const row = k => g[k].map(l => gridAt(g, l, lon, lat)), t = row("t"); if (t[0] !== null) return { t: t.map(Math.round), rain: row("rain").map(Math.round), snow: row("snow").map(Math.round) }; } return null;
}
const shade = (scale, v) => { let i = scale.findIndex(([n]) => v < n); if (i < 0) i = scale.length; const p = scale[Math.max(0, i - 1)], q = scale[Math.min(scale.length - 1, i)], k = p === q ? 0 : (v - p[0]) / (q[0] - p[0]), hex = c => [1, 3, 5].map(n => parseInt(c.slice(n, n + 2), 16)), a = hex(p[1]), b = hex(q[1]); return a.map((x, n) => Math.round(mix(x, b[n], k))); };
const wet_ = (g, m) => g.rain[m] + g.snow[m];
const gridsAt = (x, y) => CL.grids.some(q => x >= q.lon0 && y >= q.lat0 && x <= q.lon0 + q.dlon * (q.nx - 1) && y <= q.lat0 + q.dlat * (q.ny - 1));
const soft = (g, lon, lat) => { // у края данных погода тает, а не обрывается: чем ближе пустое место, тем прозрачнее
  if (Math.min(lon - g.lon0, g.lon0 + g.dlon * (g.nx - 1) - lon, lat - g.lat0, g.lat0 + g.dlat * (g.ny - 1) - lat) > 6) return 1;
  for (let r = 0; r <= 6; r += .5) for (let a = 0; a < 6.28; a += .524) if (!gridsAt(lon + r * Math.cos(a), lat + r * Math.sin(a))) return r / 6; return 1;
};
async function wxPicture(g, m, kind, ok) {
  const W = g.nx * 4, top = unit([0, g.lat0 + g.dlat * (g.ny - 1)])[1], low_ = unit([0, g.lat0])[1], R = g.lon0 + g.dlon * (g.nx - 1), H = Math.max(2, Math.round(W * (low_ - top) / ((R - g.lon0) / 360))), c = el("canvas", { width: W, height: H }), x = c.getContext("2d"), img = x.createImageData(W, H), pal = Array.from({ length: 256 }, (_, i) => shade(kind === "t" ? HEAT : RAIN, i - 80)); // палитра заранее: в каждой точке её не считаем
  for (let j = 0; j < H; j++) { if (!(j & 15)) { await pause(); if (!ok()) return null; } const lat = Math.max(g.lat0, Math.min(g.lat0 + g.dlat * (g.ny - 1), latAt(top + (low_ - top) * j / (H - 1)))); for (let i = 0; i < W; i++) { const lon = g.lon0 + (R - g.lon0) * i / (W - 1) * .99999, v = kind === "t" ? gridAt(g, g.t[m], lon, lat) : gridAt(g, g.rain[m], lon, lat) + gridAt(g, g.snow[m], lon, lat), o = (j * W + i) * 4; [img.data[o], img.data[o + 1], img.data[o + 2]] = pal[Math.max(0, Math.min(255, Math.round(v) + 80))]; img.data[o + 3] = 255 * soft(g, lon, lat); } }
  x.putImageData(img, 0, 0); return { url: c.toDataURL(), coordinates: [[g.lon0, g.lat0 + g.dlat * (g.ny - 1)], [R, g.lat0 + g.dlat * (g.ny - 1)], [R, g.lat0], [g.lon0, g.lat0]] };
}
async function drawWeather() {
  const run = ++wx.run, ok = () => run === wx.run && wx.on, { m, kind } = wx;
  for (const [i, g] of CL.grids.entries()) {
    const p = await wxPicture(g, m, kind, ok); if (!p || !ok()) return; const id = "wx" + i, src = map.getSource(id);
    if (src) src.updateImage(p); else { map.addSource(id, { type: "image", ...p }); map.addLayer({ id, type: "raster", source: id, paint: { "raster-opacity": .82, "raster-fade-duration": 0 } }, "water"); }
  }
  const data = fc(CL.cities.map(c => feat("Point", [c.lon, c.lat], { n: `${c.name} ${kind === "t" ? sign(c.t[m]) : wet_(c, m) + "%"}` })));
  if (map.getSource("wxn")) map.getSource("wxn").setData(data); else { map.addSource("wxn", { type: "geojson", data }); map.addLayer({ id: "wxn", type: "symbol", source: "wxn", layout: { "text-field": ["get", "n"], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-padding": 6 }, paint: { "text-color": "#fff", "text-halo-color": "#10161b", "text-halo-width": 1.8 } }); }
}
const sign = n => n > 0 ? "+" + n : String(n);
const HIDE = ["terr-name", "old-city", "points", "plants", "plants-ring", "plants-many", "plants-text", "who", "who-text"]; // чтобы подписи не спорили с погодой
function weatherOff() { if (!wx.on) return; wx.on = false; wx.run++; $("bWeather").classList.remove("on"); for (const id of ["wxn", "wx0", "wx1", "wx2"]) if (map.getLayer(id)) { map.removeLayer(id); map.removeSource(id); } for (const id of HIDE) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "visible"); for (const k in LAYERS) showLayer(k); }
async function weatherSheet() {
  sheet(el("h2", { textContent: "Погода" }), dim("Загружаю...")); const run = ++asked;
  try { await climate(); } catch { if (run === asked) sheet(el("h2", { textContent: "Погода" }), dim("Не загрузилась. Проверь интернет."), bt("Попробовать ещё раз", weatherSheet, "on")); return; } if (run !== asked || !map.getSource("terr")) return;
  wx.on = true; $("bWeather").classList.add("on"); for (const id of HIDE) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "none"); weatherPanel(); drawWeather();
}
function weatherPanel() {
  const names_ = el("div", { className: "months" }, ...MON.map((t, i) => el("button", { textContent: t, onclick: () => setM(i) }))), r = el("input", { type: "range", min: 0, max: 11, step: 1, value: wx.m }); r.value = wx.m; r.setAttribute("aria-label", "Месяц");
  const lit_ = () => { r.setAttribute("aria-valuetext", IN[wx.m]); head.textContent = "Погода в " + IN[wx.m]; [...names_.children].forEach((b, i) => b.classList.toggle("on", i === wx.m)); }, head = el("h2"), setM = i => { wx.m = +i; r.value = i; lit_(); drawWeather(); }, scale = wx.kind === "t" ? HEAT : RAIN; r.oninput = () => setM(r.value);
  sheet(head, segs([["t", "Тепло"], ["rain", "Дождь и снег"]], wx.kind, k => { wx.kind = k; weatherPanel(); drawWeather(); }), r, names_, el("div", { className: "scale", style: `background:linear-gradient(90deg,${scale.map(s => s[1]).join()})` }), el("div", { className: "ends" }, el("span", { textContent: wx.kind === "t" ? "-35" : "редко, 5 дней из 100" }), el("span", { textContent: wx.kind === "t" ? "+32" : "часто, 65 из 100" })), dim("Нажми на любое место, чтобы узнать погоду там. Посчитано для Европы, Азии и США.")); lit_();
}
const often = n => n < 3 ? "почти не бывает" : `идёт в ${n} ${plural(n, "дне", "днях", "днях")} из 100`;
function meaning(w, m) { // только то, что следует из чисел
  const out = [`В ${IN[m]} ${w.rain[m] >= 3 || w.snow[m] < 3 ? `дождь ${often(w.rain[m])}` : ""}${w.snow[m] >= 3 ? `${w.rain[m] >= 3 ? ", " : ""}снег ${often(w.snow[m])}` : ""}.${w.night ? ` Ночью около ${sign(w.night[m])}, днём около ${sign(w.day[m])}.` : ` В среднем ${sign(w.t[m])}.`}`];
  if (w.blizzard && w.blizzard[m] >= 3) out.push(`Метель бывает в ${w.blizzard[m]} ${plural(w.blizzard[m], "дне", "днях", "днях")} из 100.`); if (w.min) out.push(`Самый сильный мороз в этом месяце за 20 лет: ${sign(w.min[m])}.`.replace("Самый сильный мороз", w.min[m] < 0 ? "Самый сильный мороз" : "Самая холодная ночь")); return out;
}
async function placeName(at) { // [название, где точка]: город рядом, море или просто точка
  const [deep, was] = await Promise.all([depthAt(at).catch(() => null), oldPlace(at, map.getZoom() < 6).catch(() => ({}))]), sea = deep > 0; let n = was.near; if (n && !/[а-яё]/i.test(n.name)) n = (await oldPlace(at, true).catch(() => ({}))).near || n; // у деревень часто нет русского названия
  if (n && n.km < 5) return [n.name, ""];
  const km = n && Math.round(n.km), by = n ? `${km} км до старого города ${n.name}` : ""; return n && km < 60 && !sea ? [n.name, "Точка рядом: " + by] : [sea ? "море" : "точка на карте", by && `Ближе всего: ${by}`];
}
const weatherView = (at, name) => {
  let m = wx.m, failed = false, spot = name ? [name, ""] : null, asking = false;
  const view = () => {
    if (!spot && !asking) { asking = true; placeName(at).catch(() => ["точка на карте", ""]).then(s => { spot = s; if (tab !== "map" && stack[stack.length - 1].view === view) { stack[stack.length - 1].y = $("page").scrollTop; redraw(); } }); }
    const title = spot ? "Погода: " + spot[0] : "Погода"; if (!CL) { if (!failed) climate().then(redraw, () => { failed = true; redraw(); }); return { title, body: [dim(failed ? "Не загрузилась. Проверь интернет." : "Загружаю...")] }; }
    const w = weatherAt(at); if (!w) return { title, body: [el("p", { textContent: "Данных нет: погода посчитана для Европы, Азии и США." })] };
    const wets = w.rain.map((n, i) => n + w.snow[i]), top = Math.max(20, ...wets), rad = w.rad ?? radLevel(radCell(...at), radZones().some(z => inside(z.g, at))), pick = el("select", { className: "chip on", onchange: () => { m = +pick.value; redraw(); } }, ...IN.map((t, i) => el("option", { value: i, textContent: "в " + t }))); pick.value = m; pick.setAttribute("aria-label", "Месяц");
    return { title: w.city && !name ? "Погода: " + w.city : title, body: [spot && spot[1] && !w.city ? dim(spot[1]) : null, el("div", { className: "chips" }, pick), stats([sign(w.t[m]), "в среднем"], [`${wets[m]}%`, w.snow[m] > w.rain[m] ? "дней со снегом" : "дней с дождём"], ...w.night ? [[`${sign(w.night[m])} / ${sign(w.day[m])}`, "ночь и день"]] : []),
      h3("Что это значит для поста"), ...meaning(w, m).map(t => el("p", { textContent: t })), rad > 0 && w.dirty && w.dirty[m] >= 5 ? note("Первый дождь после долгой суши смывает с крыш и дорог радиоактивную пыль. Лучше переждать.") : null,
      h3("Дождь или снег, % дней"), bars(wets.map((n, i) => [n, MON[i], i === m]), top, "% дней"), h3("Температура по месяцам"), el("div", { className: "temps" }, ...w.t.map((n, i) => el("div", { className: i === m ? "on" : "" }, el("b", { textContent: sign(n) }), el("span", { textContent: MON[i] })))), dim("Это обычная погода месяца, а не прогноз на день.")] };
  };
  return view;
};
$("bWeather").onclick = () => { if (wx.on) { close(); weatherOff(); } else { close(); weatherSheet(); } };
