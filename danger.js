"use strict";
// Опасности: сила радиации, мины, земли врага, закрытое небо. Что из этого на пути и что объезжать
const go = { rad: 0, mines: false, foe: false, sky: false, side: "", ...(() => { try { return JSON.parse(localStorage.getItem("ew-way")); } catch { return {}; } })() }; // куда можно ехать и за кого
go.rad = +go.rad || 0; // 0 - объезжать любую, 1 - через слабую можно, 2 - через любую, кроме смертельной
const REL = { // отношения по лору: a - союз, w - вражда, m - напряжённо, пары нет - нейтралы. Админ меняет их в редакторе, тогда они лежат в самой карте
  "kar|scand": ["a", "поставляют Карателям оружие"], "kar|toten": ["a", "поставляют Карателям оружие"], "scand|toten": ["a", "союз, но спорят из-за зверолюдов"], "beast|trot": ["a", "дружат"], "rapg|veil": ["a", "вместе ищут вакцину"], "beast|veil": ["a", "дружат"],
  "kar|trot": ["w", "вторая гражданская война"], "beast|toten": ["w", "Totenjäger их истребляют"], "toten|trot": ["w", "Totenjäger вооружают Карателей"], "toten|veil": ["w", "Totenjäger взяли Бельгию, истребляют зверолюдов"],
  "beast|kar": ["w", "Каратели ненавидят их: сплошная мутация и \"не люди\""], "beast|scand": ["m", "отношения сомнительные"], "beast|rapg": ["m", "иногда союзничают"], "scand|trot": ["m", "Союз вооружает Карателей"], "rapg|toten": ["m", "RAP-G ищут иммунных, Totenjäger их убивают"],
};
const isRel = (k, kind) => ((D.rel || REL)[pair(k)] || [])[0] === kind;
const pair = k => [k, go.side].sort().join("|");
const isFoe = k => !!go.side && !!k && k !== go.side && (k === "band" || go.side === "band" || isRel(k, "w"));
const isOurs = k => !k || k === go.side || !!go.side && isRel(k, "a"); // свои и союзники пропустят

// ---------- сила радиации ----------
const LEVELS = [["нет", ""], ["слабая", "жить можно, еду и воду проверять", "#d9d65a"], ["средняя", "маска от пыли, еда и вода привозные", "#f2a033"], ["сильная", "только в защите, не ночевать", "#e5482d"], ["смертельная", "развалины станций, не подходить", "#951b62"]];
let radMap = null; // rad.json: сетка с силой 0-4, строки с юга на север
const loadRad = () => fetch("rad.json", { cache: "no-cache" }).then(r => r.ok ? r.json() : null).then(r => { radMap = r; }).catch(() => { /* без файла радиация будет без силы */ });
function radCell(lon, lat) { // -1 - сюда сетка не доходит
  if (!radMap) return -1; const { lon0, lat0, step, rows } = radMap, x = Math.round((lon - lon0) / step), y = Math.round((lat - lat0) / step);
  return x < 0 || y < 0 || y >= rows.length || x >= rows[0].length ? -1 : +rows[y][x];
}
const radZones = () => D.items.filter(i => i.t === "rad");
const radLevel = (cell, zone) => cell > 0 ? cell : zone ? cell === 0 ? 1 : 2 : 0; // зона админа вне сетки: силы не знаем, считаем средней
const radAt = p => radLevel(radCell(...p), radZones().some(i => inside(i.g, p)));
const radHurts = n => go.side === "beast" && n < 4 ? 0 : n; // зверолюды по лору устойчивы, кроме смертельной
const radKnown = it => { const p = centre(it.g); return radCell(...p) > 0; }; // эту зону уже рисует сетка
const radDear = () => [[1, RISK, RISK * 1.6, RISK * 4, RISK * 16], [1, 1.2, RISK, RISK * 2, RISK * 16], [1, 1, 1.2, 2, RISK * 16]][go.rad];
const radPlace = () => { const { lon0, lat0, step, rows } = radMap, R = lon0 + step * (rows[0].length - 1), T = lat0 + step * (rows.length - 1); return [[lon0, T], [R, T], [R, lat0], [lon0, lat0]]; };
async function radPicture() { // картинка слоя: края сглажены, вода её закрывает. Рисуем с передышками, карта уже открыта
  const { lon0, lat0, step } = radMap, W = radMap.rows[0].length, H = radMap.rows.length, w = W * 5, top = unit([0, lat0 + step * (H - 1)])[1], low = unit([0, lat0])[1], h = Math.round(w * (low - top) / (step * (W - 1) / 360));
  const soft = n => { // сглаживаем только рисунок, расчёт идёт по самой сетке; каждую силу отдельно, чтобы пятна не усохли
    let rows = radMap.rows.map(r => Float32Array.from(r, v => v >= n));
    for (let t = 0; t < 3; t++) { rows = rows.map(r => r.map((v, i) => (2 * v + (r[i - 1] ?? v) + (r[i + 1] ?? v)) / 4)); rows = rows.map((r, j) => r.map((v, i) => (2 * v + (rows[j - 1] || r)[i] + (rows[j + 1] || r)[i]) / 4)); }
    return rows;
  }, parts = []; for (const n of [1, 2, 3, 4]) { await pause(); parts.push(soft(n)); }
  const c = el("canvas", { width: w, height: h }), g = c.getContext("2d"), img = g.createImageData(w, h), rgb = LEVELS.map(l => l[2] ? [1, 3, 5].map(i => parseInt(l[2].slice(i, i + 2), 16)) : null);
  for (let j = 0; j < h; j++) {
    if (!(j & 7)) await pause();
    const v = Math.max(0, (latAt(top + (low - top) * j / (h - 1)) - lat0) / step), y = Math.min(H - 2, v | 0), b = v - y;
    for (let i = 0; i < w; i++) {
      const u = i / (w - 1) * (W - 1), x = Math.min(W - 2, u | 0); if (parts[0][y][x] < .45 && parts[0][y][x + 1] < .45 && parts[0][y + 1][x] < .45 && parts[0][y + 1][x + 1] < .45) continue; // тут чисто
      const a = u - x, at = rows => (rows[y][x] * (1 - a) + rows[y][x + 1] * a) * (1 - b) + (rows[y + 1][x] * (1 - a) + rows[y + 1][x + 1] * a) * b, n = 1 + parts.findLastIndex(rows => at(rows) >= .45);
      if (n) { const o = (j * w + i) * 4; [img.data[o], img.data[o + 1], img.data[o + 2]] = rgb[n]; img.data[o + 3] = n > 1 ? 165 : at(parts[0]) < .6 ? 235 : 105; } // край слабой ярче, иначе на полях её не видно
    }
  }
  g.putImageData(img, 0, 0);
  return { url: c.toDataURL(), coordinates: radPlace() };
}

// ---------- небо ----------
const GUARD = { base: 45, bunker: 45, gun: 45, city: 30, lab: 20 }, HIGH = m => m === "plane"; // км вокруг места, где собьют и самолёт
const noGuard = f => !f || f === "beast" || f === "band"; // у зверолюдов и бандитов таких ракет нет
const guards = () => D.items.filter(i => GUARD[i.t] && !noGuard(i.f) && !wet.has(i.id)).map(i => ({ at: i.g, r: GUARD[i.t], f: i.f, name: i.name || KINDS[i.t][1] }));
function round(at, r) { // круг в км
  const out = []; for (let i = 0; i < 48; i++) { const a = i / 48 * 2 * Math.PI; out.push([at[0] + r * Math.sin(a) / 111.3 / Math.cos(at[1] * RAD), at[1] + r * Math.cos(a) / 111.3]); }
  return [[...out, out[0]]];
}
let skyOnly = false;
function onlySky(on) { // чтобы радиация, природа и цвета фракций не мешали смотреть небо
  if (on === skyOnly) return; skyOnly = on;
  for (const i of ["rad-force", "zone-fill", "zone-line"]) if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", !on && LAYERS.zones[2] ? "visible" : "none");
  for (const i of [...LAYERS.nature[1], "terr-edge"]) map.setLayoutProperty(i, "visibility", "none");
  if (on) map.setPaintProperty("terr-fill", "fill-opacity", 0); else showLayer("nature");
}
function showSky(on = false, only = false) { // границу кругов видно всегда, остальное - только когда смотришь небо или путь по воздуху
  if (!map || !map.getSource("sky")) return; onlySky(only);
  map.getSource("sky").setData(fc([...on ? terrs.filter(t => !isOurs(t.properties.f)).map(t => feat("MultiPolygon", t.geometry.coordinates, { n: isFoe(t.properties.f) ? 2 : 1 })) : [], ...guards().filter(g => !isOurs(g.f)).flatMap(g => [feat("Polygon", round(g.at, g.r), { n: 3, quiet: !on }), ...only ? [feat("Point", g.at, { n: 3 })] : []])]));
}
const SKY = [["Открыто", "свои, союзники, ничья земля и море"], ["Чужое", "вертолёту лучше договориться, самолёту всё равно", "#b98cff"], ["Враг", "вертолёт обстреляют с земли, самолёт пройдёт выше", "#ff8a3c"], ["Закрыто", "ПВО: без разрешения собьют и самолёт", "#ff3b30"]];
const sideSelect = fn => { // за кого едешь или летишь
  const s = el("select", { onchange: () => { go.side = s.value; keep(); fn(); } }, el("option", { value: "", textContent: "не важно" }), ...Object.entries(D.factions).map(([v, f]) => el("option", { value: v, textContent: f.name })));
  s.value = go.side; s.setAttribute("aria-label", "За кого ты"); return s;
};
const keep = () => { try { localStorage.setItem("ew-way", JSON.stringify(go)); } catch { /* нет места */ } };
function skyView() { // всё небо сразу, без маршрута
  LAYERS.sky[2] = true; showLayer("sky"); showSky(true, true);
  const list = guards().filter(g => !isOurs(g.f));
  sheet(el("h2", { textContent: "Небо" }), el("label", { className: "st" }, el("i", {}, "🎖"), el("span", {}, "За кого летишь"), sideSelect(skyView)),
    ...SKY.map(([t, what, c]) => info(c ? square(c) : "☁️", t, "", what)),
    el("h3", { textContent: "Где собьют" }), ...list.map(g => info("🚫", g.name, `${g.r} км вокруг`, (D.factions[g.f] || {}).name)));
}
const LOW = { ours: 1, alien: 1.6, foe: 5 }, SHOT = 40, DUST = 6; // во сколько раз дороже километр: над чужими, над врагом, под ПВО, над сильной радиацией
function skyAt(p, m, from) { // {n: 0-3, f, name}: 1 - чужие, 2 - враг, 3 - собьют. from - откуда взлетел: там тебя уже пустили
  const g = guards().find(g => !isOurs(g.f) && dist(g.at, p) < g.r && !(from && dist(g.at, from) < g.r)); if (g) return { n: 3, f: g.f, name: g.name };
  const f = HIGH(m) ? "" : (terrs.findLast(t => inside(t.geometry.coordinates, p)) || { properties: {} }).properties.f; return { n: isOurs(f) ? 0 : isFoe(f) ? 2 : 1, f };
}
function skyGrid(N, m, from) { // цена километра полёта в каждой клетке
  const g = el("canvas", { width: N.W, height: N.H }).getContext("2d", { willReadFrequently: true }); g.fillRect(0, 0, N.W, N.H); g.globalCompositeOperation = "lighter";
  for (const d of [0, 360, -360]) {
    const near = r => N.cells(r.map(([x, y]) => [x + d, y]));
    if (!HIGH(m)) for (const t of terrs) if (!isOurs(t.properties.f)) for (const p of t.geometry.coordinates) paint(g, p.map(near), isFoe(t.properties.f) ? "#0f0" : "#f00");
    for (const c of guards()) if (!isOurs(c.f) && dist(c.at, from) >= c.r) paint(g, round(c.at, Math.max(c.r, N.cell[N.H >> 1])).map(near), "#00f"); // на мелкой карте круг не меньше клетки
  }
  const px = g.getImageData(0, 0, N.W, N.H).data, on = (i, c) => px[i * 4 + c] > 127, out = new Float32Array(N.W * N.H);
  for (let i = 0; i < out.length; i++) out[i] = (on(i, 2) ? SHOT : on(i, 1) ? LOW.foe : on(i, 0) ? LOW.alien : 1) * (!HIGH(m) && N.level[i] > 2 ? DUST : 1);
  return out;
}

// ---------- что на пути ----------
function marks(w, m) { // км в опасных местах и какие куски рисовать красным
  if (w.marks) return w.marks;
  const air = REACH[m], zones = radZones(), mines = D.items.filter(i => i.t === "mines").flatMap(i => i.g), foes = terrs.filter(t => isFoe(t.properties.f)), out = { rad: [0, 0, 0, 0, 0], mines: 0, foe: {}, alien: {}, shot: {}, bad: [] }; let on = false;
  const add = (o, k, d) => { o[k] = (o[k] || 0) + d; };
  for (let i = 1; i < w.pts.length; i++) {
    const p = w.pts[i], q = w.pts[i - 1], whole = w.acc[i] - w.acc[i - 1], cuts = air ? Math.max(1, Math.ceil(whole / 15)) : 1; // дуга полёта из длинных кусков
    for (let c = 1; c <= cuts; c++) {
      const s = [q[0] + (p[0] - q[0]) * c / cuts, q[1] + (p[1] - q[1]) * c / cuts], before = [q[0] + (p[0] - q[0]) * (c - 1) / cuts, q[1] + (p[1] - q[1]) * (c - 1) / cuts], d = whole / cuts;
      const r = radHurts(radLevel(radCell(...s), zones.some(z => inside(z.g, s)))); out.rad[r] += d; let bad;
      if (air) { const k = skyAt(s, m, w.pts[0]); if (k.n) add([0, out.alien, out.foe, out.shot][k.n], k.n === 3 ? k.name : k.f, d); bad = k.n > 1 || !HIGH(m) && r > 2; }
      else { const n = inside(mines, s), f = foes.find(t => inside(t.geometry.coordinates, s)); if (n) out.mines += d; if (f) add(out.foe, f.properties.f, d); bad = r || n || f; }
      if (bad) { if (!on) out.bad.push([before]); out.bad[out.bad.length - 1].push(s); } on = !!bad;
    }
  }
  return w.marks = out;
}
function dangers(m, w) { // риски на этом пути и что объезжать
  const k = marks(w, m), km = v => `${Math.max(1, Math.round(v))} км`, air = REACH[m], long = v => DAY[m] ? (v / DAY[m] < .5 ? "меньше полудня в опасности, " : `${Math.ceil(v / DAY[m])} дн в опасности, `) : "";
  const save = () => { keep(); showWay(); }, who = o => Object.keys(o).map(f => D.factions[f].name).join(", "), sum = o => Object.values(o).reduce((a, b) => a + b, 0);
  const row = (icon, t, v, text) => { const r = info(icon, t, v, text); r.classList.add("risk"); return r; };
  const flip = (icon, t, value, on, fn) => { const b = el("button", { className: "st", onclick: () => { fn(); save(); } }, ...info(icon, t, value).childNodes); b.setAttribute("aria-pressed", on); b.classList.toggle("yes", on); return b; };
  const yes = (f, icon, t) => flip(icon, t, go[f] ? "можно" : "объезжать", go[f], () => { go[f] = !go[f]; });
  const rad = [4, 3, 2, 1].filter(n => k.rad[n] && (!air || !HIGH(m) && n > 2)).map(n => { const r = row(square(LEVELS[n][2]), "Радиация " + LEVELS[n][0], km(k.rad[n]), air ? "лететь повыше, не садиться" : (n > 1 ? long(k.rad[n]) : "") + LEVELS[n][1]); if (n === 1) r.classList.remove("risk"); return r; });
  const list = air ? [
    ...Object.entries(k.shot).map(([name, v]) => row("🚫", `Закрытое небо: ${name}`, km(v), "без разрешения собьют, договорись заранее")),
    sum(k.foe) ? row("⚔️", "Под тобой враг: " + who(k.foe), km(sum(k.foe)), "низко, обстреляют с земли") : null,
    sum(k.alien) ? info("👁", "Чужая земля: " + who(k.alien), km(sum(k.alien)), "лучше договориться заранее") : null, ...rad,
  ].filter(Boolean) : [...rad, k.mines ? row("💥", "Минное поле", km(k.mines), "без сапёра или того, кто знает проход, не ехать") : null,
    ...Object.entries(k.foe).map(([f, v]) => row("⚔️", "Земля врага: " + D.factions[f].name, km(v), long(v) + "могут остановить, обыскать или напасть"))].filter(Boolean);
  const clean = v => v && !marks(way[v], v).bad.length, alt = !air && k.bad.length && ["car", "boat", "foot"].find(v => v !== m && way[v] && clean(v));
  const stuck = !air && (!go.rad && k.rad.slice(1).some(Boolean) || go.rad === 1 && k.rad.slice(2).some(Boolean) || !go.mines && k.mines || !go.foe && sum(k.foe));
  return [el("h3", { textContent: air ? "Небо" : "Опасности" }),
    go.side === "beast" ? el("p", { className: "dim", textContent: "Зверолюдам радиация не вредит, кроме смертельной" }) : null,
    air && !go.sky && k.bad.length ? el("p", { className: "dim", textContent: "Совсем облететь не вышло, это самый безопасный путь" }) : null,
    stuck ? el("p", { className: "dim", textContent: "Совсем объехать не вышло, это самый безопасный путь" }) : null,
    alt ? el("p", { className: "dim", textContent: `Без опасностей можно ${{ car: "на машине", boat: "по воде", foot: "пешком" }[alt]}: ${lasts(alt, way[alt])}` }) : null,
    ...list.length ? list : [el("p", { className: "dim", textContent: air ? "Открыто, сбивать некому" : go.side ? "На этом пути их нет" : "Радиации и мин на этом пути нет" })],
    el("label", { className: "st" }, el("i", {}, "🎖"), el("span", {}, air ? "За кого летишь" : "За кого едешь"), sideSelect(showWay)),
    air ? flip("🚫", "Опасное небо", go.sky ? "лететь напрямик" : "облетать", go.sky, () => { go.sky = !go.sky; }) : null,
    air ? null : flip("☢️", "Радиация", ["объезжать", "через слабую можно", "через любую можно"][go.rad], go.rad > 0, () => { go.rad = (go.rad + 1) % 3; }),
    air ? null : yes("mines", "💥", "Через мины"), !air && go.side ? yes("foe", "⚔️", "Через земли врага") : null];
}
