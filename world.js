"use strict";
// Раздел "Мир": фракции, отношения, лор, ивенты, экскурсия. Тексты взяты из постов инфо-канала
const ABOUT = {
  scand: ["Финляндия, Швеция, Норвегия", "Холодная земля под снегом и метелями, половина Швеции и Норвегии под водой. Своя промышленность, карточки на еду и гаусс-пушки. Вход только из России, и он заминирован."],
  toten: ["Германия, Дания, Австрия", "Поняли, что после войны им будет тяжело выжить в сердце радиоактивной пустоши, и объединились. Всё идёт на оружие и технику. Истребляют зверолюдов и мутантов."],
  trot: ["Урал, Сибирь, Москва, часть Петербурга", "Воюют с Карателями за Россию. Оружие советское и российское, какое нашлось. Дружат со зверолюдами."],
  kar: ["Мурманск и север, Поволжье, Юг, часть Кавказа", "Штаб в Мурманске. Воюют с Нео-Троцкистами, оружие получают от Скандинавского союза и Totenjäger."],
  veil: ["Стража, Франция", "Уцелевшее правительство Франции и спецназ за стенами Парижа. В Сатори учат рекрутов GIGN. Принимают беженцев."],
  rapg: ["США, отряды по Европе", "США затоплены с краёв, но от ядерных ударов почти не пострадали. Много припасов, вертолёты и самолёты. Ищут людей с иммунитетом к вирусу \"Thanatos\"."],
  beast: ["живут везде понемногу", "Радиация им не вредит, поэтому живут и там, куда другие не сунутся: в центре и на западе Европы. Своих границ нет."],
  band: ["везде", "Отбирают у других. Враждуют со всеми. К востоку от Парижа у них немецкое оружие."],
  mut: ["живут везде понемногу", "Своей земли и общей фракции нет, у каждого свои отношения. С кем повезёт встретиться, так и выйдет. Среди них RAP-G ищет тех, кого не берёт вирус, а Totenjäger их убивают."],
  angels: ["бродят по Европе", "Сами по себе. Вскрывали бункеры. Их лаборатория \"Angelus\" в Бельгии разрушена ядерным взрывом."],
};
const RACES = [["Люди", "Большинство. От радиации их спасает только защита и осторожность."], ["Зверолюди", "Радиация им не вредит, кроме смертельной. Totenjäger их истребляют, Каратели ненавидят, со Скандинавским союзом всё сомнительно, Нео-Троцкисты и Les Veilleurs дружат с ними."], ["Мутанты", "Есть везде, своей земли нет. С кем повезёт встретиться, так и выйдет. Среди них RAP-G ищет тех, кого не берёт вирус."]];
const WORDS = [["Angelus", "подземная лаборатория Потерянных ангелов в Бельгии, разрушена"], ["GIGN", "спецназ Франции, рекрутов учат в Сатори"], ["Thanatos", "вирус PV-24, от него ищут вакцину"], ["Гаусс-пушка", "оружие Скандинавского союза"], ["Пустошь", "земли Европы после ядерных ударов"], ["Сорол", "тот, с кем пишешь сцену"], ["Рест", "перерыв: постов от тебя не ждут"], ["НПС", "персонаж без хозяина: бармен, часовой"], ["ГМ", "ведёт ивенты и отвечает за мир"]];
const EVENTS = [["Начало мая 2074", "Наступление Карателей", "Каратели наступают на Нео-Троцкистов в Петербурге, в Поволжье и на Юге.", [45, 53], 4], ["Сейчас", "Totenjäger взяли Бельгию", "Вся Бельгия у них, влияние растёт в Польше, Чехии и на севере Италии.", [4.5, 50.6], 5], ["Сейчас", "Вирус PV-24", "RAP-G и Les Veilleurs вместе ищут вакцину от \"Thanatos\". Нужны те, кого вирус не берёт.", [2.35, 48.86], 5]];
const relKind = { a: ["Союзники", "союз или дружба", "#4fc36b", ""], w: ["Враги", "вражда", "#ff5a4d", "9 6"], m: ["Напряжённо", "напряжённо, может повернуться по-разному", "#f0b93a", "1 8"], n: ["Нейтралы", "нейтралы", "#5d6b77", ""] };
const RING = ["kar", "scand", "toten", "rapg", "veil", "beast", "trot"];
let worldSeg = "f", relOn = "";
// мутанты - не фракция на карте, а список: видно всех, в какой бы фракции ни были. Зверолюды - своя фракция и нейтралы-зверолюды
const MUT = "mut", neutral = c => !c.f || /^нейтрал/.test(low(c.f)), folk = k => A.chars.filter(c => k === MUT ? /^мутант/.test(low(c.race)) : facKey(c.f) === k || k === "beast" && neutral(c) && /^зверол/.test(low(c.race)));
const fColor = k => k === MUT ? "#7fae3a" : color(k), fName = k => k === MUT ? "Мутанты" : (D.factions[k] || { name: k }).name, relOf = (a, b) => (D.rel || {})[[a, b].sort().join("|")];
function worldView() {
  const seg = segs([["f", "Фракции"], ["r", "Отношения"], ["l", "Лор"], ["e", "Ивенты"]], worldSeg, k => { worldSeg = k; stack[0].y = 0; redraw(); });
  return { title: "Мир", body: [seg, ...{ f: facList, r: relPage, l: lorePage, e: eventPage }[worldSeg]()] };
}
const facList = () => [...[...Object.keys(D.factions), MUT].map(k => { const n = folk(k).length; return line(el("span", { className: "ava", style: `background:${fColor(k)}` }), fName(k), [(ABOUT[k] || [""])[0], n ? `${n} ${plural(n, "персонаж", "персонажа", "персонажей")}` : ""].filter(Boolean).join(" · "), more(), () => push(facView(k))); }), A.people ? null : bt(`Все персонажи: ${A.chars.length}`, () => push(charsView), "wide")];
const facView = k => () => {
  const [where, text] = ABOUT[k] || ["", ""], notes = [...new Set(D.items.filter(i => i.f === k && i.t === "terr" && i.note).map(i => i.note))], who = folk(k), rel = RING.filter(x => x !== k && D.factions[x] && relOf(k, x));
  return { title: fName(k), body: [el("div", { className: "card edge", style: `--c:${fColor(k)}` }, where ? dim(where) : null, el("p", { textContent: text || notes.join("\n") || "О ней пока ничего не написано." })), el("div", { className: "two" }, k === MUT ? null : bt("На карте", () => toMap(() => factionsView(k))), bt("Создать персонажа", () => mine() ? newAnketa({ f: k }) : openTab("join"), "on")),
    rel.length || k === "band" ? [h3("Отношения"), k === "band" ? dim("Враждуют со всеми.") : el("div", { className: "chips" }, ...rel.map(x => { const [kind, why] = relOf(k, x), b = bt(`${fName(x)}: ${{ a: "союз", w: "вражда", m: "напряжённо" }[kind]}`, () => say(why), "chip"); b.style.borderColor = relKind[kind][2]; return b; }))] : null,
    who.length ? [h3(`${k === MUT ? "Персонажи" : "За них пишут"}: ${who.length}`), ...who.map(c => charLine(c, [kindOf(c), k === MUT && c.f].filter(Boolean).join(", ")))] : [h3("За них пишут"), dim("Пока никто. Можешь стать первым.")]] };
};
function relPage() {
  const list = RING.filter(k => D.factions[k]), W = 360, H = 350, R = 122, at = k => { const a = (list.indexOf(k) / list.length * 2 - .5) * Math.PI; return [W / 2 + R * Math.cos(a), H / 2 + R * Math.sin(a)]; }, S = (t, a, ...kids) => { const n = document.createElementNS("http://www.w3.org/2000/svg", t); for (const i in a) n.setAttribute(i, a[i]); n.append(...kids); return n; };
  if (relOn && !D.factions[relOn]) relOn = ""; const pick = k => { relOn = k; stack[stack.length - 1].y = $("page").scrollTop; redraw(); };
  const lines = Object.entries(D.rel || {}).map(([k, [kind]]) => { const [a, b] = k.split("|"); if (!list.includes(a) || !list.includes(b) || !relKind[kind]) return null; const [x, y] = at(a), [p, q] = at(b), mx = (x + p) / 2, my = (y + q) / 2, near_ = [1, list.length - 1].includes(Math.abs(list.indexOf(a) - list.indexOf(b))), f = near_ ? -.18 : .12; // соседи - дугой наружу, остальные чуть к середине
    return S("path", { d: `M${x} ${y}Q${mx + (W / 2 - mx) * f} ${my + (H / 2 - my) * f} ${p} ${q}`, fill: "none", stroke: relKind[kind][2], "stroke-width": 4, "stroke-linecap": "round", "stroke-dasharray": relKind[kind][3], opacity: relOn && relOn !== a && relOn !== b ? .12 : 1 }); }).filter(Boolean);
  const dots = list.map(k => { const [x, y] = at(k), pale = relOn && relOn !== k && !relOf(relOn, k), up = y < H / 2, g = S("g", { role: "button", tabindex: 0, "aria-label": fName(k), "aria-pressed": relOn === k, opacity: pale ? .4 : 1 }, S("circle", { cx: x, cy: y, r: 27, fill: "transparent" }), S("circle", { cx: x, cy: y, r: relOn === k ? 24 : 20, fill: color(k), stroke: relOn === k ? "#fff" : "#17212b", "stroke-width": relOn === k ? 3.5 : 6 }));
    const words = fName(k).split(" "), rows = words.length > 1 && fName(k).length > 11 ? [words.slice(0, -1).join(" "), words[words.length - 1]] : [fName(k)];
    rows.forEach((t, i) => g.append(S("text", { x: Math.max(48, Math.min(W - 48, x)), y: up ? y - 30 - (rows.length - 1 - i) * 14 : y + 40 + i * 14, "text-anchor": "middle" }, t))); g.onclick = e => { e.stopPropagation(); pick(relOn === k ? "" : k); }; g.onkeydown = e => { if (e.key === "Enter") pick(relOn === k ? "" : k); }; return g; });
  const ring = S("svg", { viewBox: `0 0 ${W} ${H}`, class: "ring" }, ...lines, ...dots); ring.onclick = () => relOn && pick("");
  const sample = kind => { const s = S("svg", { width: 44, height: 14 }, S("path", { d: "M3 7H41", stroke: relKind[kind][2], "stroke-width": 4, "stroke-linecap": "round", "stroke-dasharray": relKind[kind][3] })); return el("div", { className: "key" }, s, relKind[kind][1]); };
  if (!relOn) return [dim("Нажми на кружок, чтобы увидеть подробнее"), ring, sample("a"), sample("w"), sample("m"), dim("Нет линии - нейтралы."), D.factions.band ? line(el("span", { className: "ava", style: `background:${color("band")}` }), fName("band"), "враждуют со всеми, поэтому без линий", more(), () => push(facView("band"))) : null, el("div", { className: "card" }, el("b", { textContent: "Мутанты, Потерянные ангелы" }), dim("сами по себе, у каждого по-своему"))];
  const group = kind => { const l = [...list.filter(k => k !== relOn && (relOf(relOn, k) || ["n"])[0] === kind).map(k => [k, (relOf(relOn, k) || [, ""])[1]]), ...kind === "w" && D.factions.band ? [["band", "враждуют со всеми"]] : []]; if (!l.length) return []; const h = h3(relKind[kind][0]); h.style.color = relKind[kind][2]; return kind === "n" ? [h3("Нейтралы"), dim(l.map(x => fName(x[0])).join(", "))] : [h, ...l.map(([k, why]) => line(el("span", { className: "dot", style: `background:${color(k)}` }), fName(k), why))]; };
  return [dim("Нажми на пустое место, чтобы вернуть всех"), ring, el("h2", { textContent: fName(relOn) }), ...["a", "w", "m", "n"].flatMap(group), el("div", { className: "two" }, bt("О фракции", () => push(facView(relOn))), bt("Показать на карте", () => { const k = relOn; toMap(() => relMap(k)); }, "on"))];
}
function relMap(k) { // земли красятся по отношению к одной фракции; окно закрыли - цвета прежние
  const tone = x => x === k ? "#eef3f6" : x === "band" || k === "band" ? relKind.w[2] : relKind[(relOf(k, x) || ["n"])[0]][2], own = terrs.filter(t => t.properties.f === k).flatMap(t => t.geometry.coordinates);
  sheet(el("h2", { textContent: "Кто для них кто" }), dim(fName(k)), el("div", { className: "legend" }, key("#eef3f6", "свои"), ...["a", "w", "m", "n"].map(x => key(relKind[x][2], relKind[x][0].toLowerCase())))); map.setPaintProperty("terr-fill", "fill-color", ["match", ["get", "f"], ...Object.keys(D.factions).flatMap(x => [x, tone(x)]), "#5d6b77"]);
  map.setPaintProperty("terr-fill", "fill-opacity", .75); painted = true; const c = own.length && centre(own); if (c) map.easeTo({ center: c, zoom: 3, offset: aside() });
}
let painted = false;
const aside = () => innerWidth < 760 ? [0, -$("sheet").offsetHeight / 2] : [0, 0]; // чтобы место не оказалось под окном
new MutationObserver(() => { if (painted && $("sheet").hidden) { painted = false; map.setPaintProperty("terr-fill", "fill-color", ["get", "color"]); map.setPaintProperty("terr-fill", "fill-opacity", terrBase()); } }).observe($("sheet"), { attributes: true, attributeFilter: ["hidden"] });
const lorePage = () => [h3("Как всё случилось"),
  el("div", { className: "past" }, ...[["2054", "Государства повысили производство, ледники растаяли, пришла вода."], ["Потом", "Третья мировая и ядерные удары. Европа стала пустошью."], ["2074", "Группировки делят остатки. Ты здесь: сейчас май."]].flatMap(([t, x]) => [el("b", { textContent: t }), el("p", { textContent: x })])),
  h3("Почитать"), line(null, "Климат и земли", "где холодно, где радиация", more(), () => push(landView)), line(null, "Расы", "люди, зверолюди, мутанты", more(), () => push(() => ({ title: "Расы", body: RACES.map(([t, x]) => el("div", { className: "field" }, el("b", { textContent: t }), el("p", { textContent: x }))) }))), line(null, "Словарь", "кто такие GIGN, Angelus, Thanatos", more(), () => push(() => ({ title: "Словарь", body: WORDS.map(([t, x]) => el("div", { className: "field" }, el("b", { textContent: t }), el("p", { textContent: x }))) })))];
const landView = () => ({ title: "Климат и земли", body: [...[["Скандинавия", "Холод, снег и метели. Половина Швеции и Норвегии под водой, Финляндия почти уцелела."], ["Россия", "Холодная: чем западнее, тем теплее. На востоке много затоплено."], ["Европа", "Тёплая, для жизни и растений лучше всего. Но там радиация."], ["США", "Затоплены с краёв, от ядерных ударов почти не пострадали."], ["Канада и Мексика", "Под водой."]].map(([t, x]) => el("div", { className: "field" }, el("b", { textContent: t }), el("p", { textContent: x }))), el("div", { className: "two" }, bt("Погода на карте", () => toMap(weatherSheet), "on"))] });
const eventPage = () => [dim("Новые ивенты выходят в инфо-канале."), bt("Открыть канал", () => outside(A.link), "wide"), ...EVENTS.map(([t, name, text, at, z]) => el("div", { className: "card" }, dim(t), el("b", { textContent: name }), el("p", { textContent: text }), el("div", { className: "two" }, bt("На карте", () => toMap(() => { map.jumpTo({ center: at, zoom: z }); hint(name); setTimeout(() => { if ($("hint").textContent === name) hint(""); }, 5000); })))))];

const STEPS = [
  ["Мир после войны", "Сейчас май 2074 года. Ледники растаяли, потом была третья мировая и ядерные удары. Государств почти нет, землю делят группировки.", [23, 54], 2.45],
  ["Кто где живёт", "Цвет на карте - земля фракции. Красные - Нео-Троцкисты, жёлтые - Каратели. Они воюют друг с другом прямо сейчас.", [42, 55], 3.2],
  ["Что под водой", "Светлая вода - суша, которую затопило. Британия, Канада и Мексика ушли на дно целиком.", [2, 54], 3.2],
  ["Где опасно", "Цветные пятна - радиация: жёлтые слабая, красные сильная. Нажми на любое место, и карта скажет, что там.", [12, 49.5], 4],
  ["Твой персонаж", "Выбираешь фракцию и заполняешь анкету. Её проверяют, потом она появляется в канале.", [2.35, 48.86], 5],
  ["Первый пост", "Пост начинается с #имени персонажа, дальше текст, в конце @ник того, кому пишешь. Не с кем писать - загляни в \"Соролы\".", [23, 56], 2.45],
  ["Что ещё здесь есть", () => mine() ? `Внизу вкладки. "Соролы" - с кем писать, ${A.people ? "\"Люди\" - анкеты и участники, " : ""}"Мир" - фракции и лор, "Я" - твой кабинет. Забудешь - нажми "?".` : "Внизу вкладки. \"Персонажи\" - анкеты всех, \"Мир\" - фракции и лор, \"Вступить\" - как попасть в ролку. Забудешь - нажми \"?\".", [23, 54], 2.45],
];
function tour(n) {
  const [t, text_, at, z] = STEPS[n], last = n === STEPS.length - 1, text = typeof text_ === "function" ? text_() : text_, has = mine() && myChars().length;
  sheet(dim(`${n + 1} из ${STEPS.length}`), el("h2", { textContent: t }), el("p", { textContent: text }), el("div", { className: "steps" }, ...STEPS.map((_, i) => el("i", { className: i <= n ? "on" : "" }))),
    el("div", { className: "two" }, n ? bt("Назад", () => tour(n - 1)) : bt("Пропустить", close), last ? bt(has ? "Готово" : mine() ? "Создать персонажа" : "Как вступить", () => { close(); if (has) return; mine() ? newAnketa() : openTab("join"); }, "on") : bt("Дальше", () => tour(n + 1), "on")));
  map.easeTo({ center: at, zoom: z, duration: 900, offset: aside() });
}

// ---------- правка отношений: админ ----------
function relSheet(a = "", b = "") {
  tool = { mode: "none" }; hint(""); const ks = Object.keys(D.factions); a ||= ks[0]; b = b && b !== a ? b : ks.find(k => k !== a); const now = relOf(a, b) || ["n", ""], k = [a, b].sort().join("|");
  const set = (kind, why) => { remember(); if (kind === "n") delete D.rel[k]; else D.rel[k] = [kind, why.slice(0, 200)]; changed(); relSheet(a, b); };
  const kind = el("select", { onchange: () => set(kind.value, now[1]) }, ...Object.entries({ a: "Союз", w: "Вражда", m: "Напряжённо", n: "Нейтралы" }).map(([v, t]) => el("option", { value: v, textContent: t }))); kind.value = now[0];
  sheet(el("h2", { textContent: "Отношения" }), field("Кто", fSelect(a, v => relSheet(v, b), true)), field("С кем", fSelect(b, v => relSheet(a, v), true)), field("Как относятся", kind), now[0] === "n" ? null : field("Почему, коротко", textInput(now[1], v => set(now[0], v), "input", 200)), dim("Бандиты враждуют со всеми и так, вписывать их не нужно."), bt("Назад", editSheet));
}
