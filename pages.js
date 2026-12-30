"use strict";
// Приложение рядом с картой: Соролы, Мир, Я. Все данные о людях даёт бот и сам решает, кому что видно. Сюда их не класть: файл публичный.
const APP = API.replace(/map$/, "app"), SEEN = "ew-app";
let A = null, appAt = 0; // ответ бота: кто открыл, персонажи, соролы, метки
let stack = [], tab = "map", fromMap = false; // открытые страницы: верхняя видна, "Назад" её снимает
const NAV = { // значки 24x24, линиями
  map: ["Карта", "M9 4 3 6.5v13L9 17l6 3 6-2.500v-13L15 7zM9 4v13M15 7v13"], sorol: ["Соролы", "M4 4h12v9H8l-4 3.500zM16 8h4v12l-3.5-3H10v-4"],
  chars: ["Персонажи", "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 4.500a3.5 3.5 0 0 1 0 6.500M18 14.500c2 .8 3.5 2.7 3.5 5.5"],
  people: ["Люди", "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 4.500a3.5 3.5 0 0 1 0 6.500M18 14.500c2 .8 3.5 2.7 3.5 5.5"],
  world: ["Мир", "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18"], me: ["Я", "M12 11.500a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 21c0-4.5 3.5-7 7.5-7s7.5 2.5 7.5 7"],
  join: ["Вступить", "M14 4h5v16h-5M4 12h11M11 8l4 4-4 4"],
};
const mine = () => A.open === "my";
const TABS = () => A && !mine() ? ["map", "chars", "world", "join"] : ["map", "sorol", ...A && A.people ? ["people"] : [], "world", "me"]; // у прежней версии бота участников нет

// ---------- связь ----------
async function ask(path, body, type = "application/json") {
  const r = await fetch(APP + path, { method: body ? "POST" : "GET", headers: { ...INIT && { "X-Init": INIT }, ...body && { "Content-Type": type } }, body, signal: AbortSignal.timeout(type === "video/mp4" ? 300000 : body ? 90000 : 15000) });
  return [r.status, await r.json()];
}
let loading = null;
const loadApp = () => loading ||= (async () => {
  for (let n = 0; n < 4; n++) {
    if (n) await wait(1500 * n);
    try { const [code, j] = await ask(""); if (code !== 200) continue; A = j.open === "off" ? null : j; appAt = Date.now(); try { A ? localStorage.setItem(SEEN, "1") : localStorage.removeItem(SEEN); } catch { /* нет хранилища */ } return true; } catch { /* ещё раз */ }
  }
  return false;
})().finally(() => { loading = null; });
let sayT;
function say(t, ms = 4500) { $("toast").textContent = t; $("toast").hidden = !t; clearTimeout(sayT); sayT = setTimeout(() => { $("toast").hidden = true; }, ms); }
$("toast").onclick = () => say(""); // нажал на надпись - убрал
const dropToast = () => { if ($("toast").firstElementChild) say(""); }; // надпись с кнопками не ходит за человеком на другие страницы
document.addEventListener("pointerdown", e => { if (!$("toast").contains(e.target)) dropToast(); }, true);
async function act(q, b, lost = "Бот не отвечает. Проверь интернет и попробуй ещё раз") { // просьба боту; true - сделано
  if (b) { if (b.disabled) return false; b.disabled = true; }
  try {
    const [code, j] = await ask("", JSON.stringify(q)); if (code !== 200) { say(j.error || "Не получилось. Попробуй ещё раз", 7000); return false; }
    say(j.say); await loadApp(); drawWho(); return true;
  } catch { say(lost, 7000); return false; } finally { if (b) b.disabled = false; }
}

// ---------- страницы ----------
function drawNav() {
  document.body.classList.add("app"); $("nav").hidden = false; $("bWeather").hidden = $("bHelp").hidden = false;
  $("nav").replaceChildren(...TABS().map(k => {
    const b = el("button", { onclick: () => openTab(k) }, svg(NAV[k][1]), el("span", { textContent: NAV[k][0] })); if (k === (fromMap ? "map" : tab)) b.setAttribute("aria-current", "page"); return b;
  }));
}
function svg(d, size = 24) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linejoin": "round", "stroke-linecap": "round", "aria-hidden": "true" })) s.setAttribute(k, v);
  p.setAttribute("d", d); s.append(p); return s;
}
const ROOTS = { sorol: () => sorolView(), chars: () => charsView(), people: () => peopleRoot(), world: () => worldView(), me: () => meView(), join: () => joinView() };
let isNew = false; // приложение на этом устройстве открыли впервые
function openTab(k) {
  fromMap = false; stack = k === "map" ? [] : [{ view: ROOTS[k], y: 0 }]; tab = k; if (A) firstVisit(k); drawNav(); redraw(); if (k === "map") greet(isNew);
  if (k !== "map" && A && Date.now() - appAt > 60000) { const top = stack[0]; loadApp().then(ok => { if (ok && stack.length === 1 && stack[0] === top) redraw(); }); }
}
function push(view) { if (tab !== "map") stack[stack.length - 1].y = $("page").scrollTop; else if (stack.length) tab = stack.tab; else { tab = TABS().at(-1); fromMap = true; } stack.push({ view, y: 0 }); drawNav(); redraw(); }
function back() {
  dropToast();
  if (!$("viewer").hidden) return closeViewer();
  if (tab === "map") { if (!$("sheet").hidden) return $("bClose").click(); if (stack.length) { tab = stack.tab || "me"; drawNav(); return redraw(); } return; }
  if (stack.length > 1) { stack.pop(); redraw(); } else openTab("map");
}
function toMap(fn) { if (stack.length) { stack[stack.length - 1].y = $("page").scrollTop; stack.tab = tab; } tab = "map"; drawNav(); redraw(); close(); if (fn) fn(); }
function redraw() {
  const top = tab !== "map" && stack[stack.length - 1]; $("page").hidden = !top; $("foot").hidden = true; backButton(); if (!top) { $("page").replaceChildren(); return; }
  if (!A) { $("page").replaceChildren(el("p", { className: "dim", textContent: "Загружаю..." })); loadApp().then(ok => { if (ok) { drawNav(); redraw(); drawWho(); } else if (tab !== "map") $("page").replaceChildren(el("h1", { textContent: "Бот не отвечает" }), el("p", { textContent: "Проверь интернет. Карта пока работает и без него." }), bt("Попробовать ещё раз", redraw, "on")); }); return; }
  const { title, body, foot, hero } = top.view(), up = stack.length > 1 || fromMap ? el("button", { className: "up", onclick: back }, svg("M15 5l-7 7 7 7", 22)) : null; if (up) up.setAttribute("aria-label", "Назад");
  const [ask_, tip] = tabHelp(); $("page").replaceChildren(...hero ? [hero, up].filter(Boolean) : [], ...title ? [el("h1", {}, hero ? null : up, el("span", { textContent: title }), ask_ || null), tip || null].filter(Boolean) : [], ...body.flat().filter(Boolean));
  $("page").classList.toggle("hero", !!hero); $("foot").replaceChildren(...foot || []); $("foot").hidden = !foot; $("page").scrollTop = top.y;
}
function backButton() { if (!tg || !tg.BackButton || !tg.isVersionAtLeast("6.1")) return; const on = !!A && (tab !== "map" || !$("sheet").hidden && !editing || stack.length > 0); on ? tg.BackButton.show() : tg.BackButton.hide(); }
const reload = async () => { await loadApp(); redraw(); };
const outside = url => { if (tg && tg.openTelegramLink && url.startsWith("https://t.me/")) tg.openTelegramLink(url); else window.open(url, "_blank", "noopener"); };
async function letWrite() { // открыл карту из группы и "Старт" не нажимал - Telegram сам спросит разрешение на сообщения, без "Старта"
  const u = tg && tg.initData && tg.initDataUnsafe.user; if (!u || u.allows_write_to_pm || !tg.isVersionAtLeast("6.9")) return true;
  try { u.allows_write_to_pm = await new Promise(r => tg.requestWriteAccess(r)); } catch { return false; } return u.allows_write_to_pm;
}
async function toBot(what, b, id) { // бот сам шлёт экран в личку; ссылка со "Стартом" - только если Telegram писать так и не дал
  b.disabled = true; let code = 0, j = {};
  try {
    if (!await letWrite()) return say("Без разрешения бот не сможет прислать это в личку. Нажми ещё раз и разреши", 7000);
    for (let n = 0; n < 2 && (!n || code === 400); n++) { if (n) await wait(1200); [code, j] = await ask("", JSON.stringify({ do: "show", what, id })); }
  } catch { return say("Бот не отвечает. Проверь интернет и попробуй ещё раз", 7000); } finally { b.disabled = false; }
  if (code !== 200 && code !== 400) return say(j.error || "Не получилось. Попробуй ещё раз", 7000);
  if (code === 400) return outside(`https://t.me/${A.bot}?start=${{ card: "profile", look: "profile" }[what] || what}`);
  const x = bt("✕", () => say("")); x.setAttribute("aria-label", "Закрыть");
  say("Прислал в личку с ботом", 6000); $("toast").append(bt("Открыть чат", () => { say(""); outside(`https://t.me/${A.bot}`); if (tg && tg.initData) tg.close(); }), x); // сами не закрываемся: человек мог ещё не закончить здесь
}

// ---------- части страниц ----------
const plural = (n, one, few, many) => { const k = n % 100, d = k % 10; return k > 10 && k < 20 ? many : d === 1 ? one : d > 1 && d < 5 ? few : many; };
const ALIAS = { trot: /троцк/, kar: /карател/, scand: /скандин/, toten: /totenj|тотен/, veil: /veill|вейл|страж/, rapg: /rap.?g|рап|сша/, beast: /зверолюд/, angels: /ангел/, band: /бандит/ };
const low = s => (s || "").toLowerCase().replaceAll("ё", "е");
function facKey(name) { // в боте фракция записана словом, на карте - ключом
  const n = low(name); if (!n) return ""; const same_ = Object.keys(D.factions).find(k => low(D.factions[k].name) === n); return same_ || Object.keys(ALIAS).find(k => D.factions[k] && ALIAS[k].test(n)) || "";
}
const facColor = name => color(facKey(name));
const picUrl = (x, small) => `${APP}/pic?${new URLSearchParams({ t: x.t, i: x.i, v: x.v, ...small && { s: 1 }, ...small && x.c && { c: x.c, k: x.k } })}`; // c - как поставлен аватар, k - подпись бота
function ava(c, big) { // буква на цвете фракции, поверх - фото, если оно есть
  const box = el("span", { className: "ava" + (big ? " big" : ""), style: `background:${facColor(c.f)}` }, [...(c.name || "?")][0].toUpperCase());
  if (c.ava) { const i = el("img", { loading: "lazy", decoding: "async", alt: "" }); i.onerror = () => i.remove(); i.src = picUrl(c.ava, true); box.append(i); }
  return box;
}
const kindOf = c => [c.race, c.animal].filter(Boolean).join(", ");
const charBy = id => A.chars.find(c => c.id === id);
const myChars = () => (A.mine || []).map(charBy).filter(Boolean);
const spotOf = id => (A.where || {})[id];
const seeks = id => (A.sorol || []).find(r => r.char === id);
function line(left, title, sub, right, fn) { // строка списка
  const n = el(fn ? "button" : "div", { className: "line" }, left, el("span", { className: "t" }, el("b", { textContent: title }), sub ? el("em", { textContent: sub }) : null), right || null); if (fn) n.onclick = fn; return n;
}
const more = () => el("i", { className: "more", textContent: "›" }), tagged = t => el("span", { className: "tag", textContent: t });
const charLine = (c, sub, right) => line(ava(c), c.name, sub || [kindOf(c), c.f].filter(Boolean).join(", "), right || (seeks(c.id) ? tagged("ищет сорола") : more()), () => push(charView(c.id)));
const h3 = t => el("h3", { textContent: t }), dim = t => el("p", { className: "dim", textContent: t }), note = t => el("p", { className: "note", textContent: t });
const stats = (...l) => el("div", { className: "stats" }, ...l.map(([n, t, bad, fn]) => el(fn ? "button" : "div", fn ? { onclick: fn } : {}, el("b", { textContent: n, className: bad ? "bad" : "" }), el("span", { textContent: t }))));
let filterOn = ""; // на какой вкладке раскрыты фильтры
const filterBt = (k, any) => { const b = bt("Фильтр", () => { filterOn = filterOn === k ? "" : k; redraw(); }, "chip" + (any ? " on" : "")); b.setAttribute("aria-expanded", filterOn === k); return b; };
function segs(names, now, fn) { return el("div", { className: "segs" }, ...names.map(([k, t]) => { const b = bt(t, () => fn(k)); b.setAttribute("aria-pressed", k === now); return b; })); }
function chipSelect(name, all, options, now, set) {
  const s = el("select", { className: "chip" + (now ? " on" : ""), onchange: () => set(s.value) }, el("option", { value: "", textContent: all }), ...options.map(o => el("option", { value: o, textContent: o }))); s.value = now; s.setAttribute("aria-label", name); return s;
}
const when_ = ts => { const d = Math.floor((Date.now() / 1000 - ts) / 86400); return d < 1 ? "сегодня" : d < 2 ? "вчера" : `${d} ${plural(d, "день", "дня", "дней")}`; };

// ---------- персонажи ----------
let charQ = "", charF = "", charR = "", charP = "";
const restText = p => p.till === undefined ? "Сейчас в ресте" : !p.till ? "В ресте, бессрочно" : `В ресте до ${new Date(p.till + "T12:00").toLocaleDateString("ru", { day: "numeric", month: "long" })}, ${p.left ? `осталось ${p.left} ${plural(p.left, "день", "дня", "дней")}` : "последний день"}`;
function charsView() {
  const who = (A.people || []).find(p => p.name === charP), list = el("div"), q = textInput(charQ, () => {}), fs = [...new Set(A.chars.map(c => c.f))].sort((a, b) => a.localeCompare(b)), rs = [...new Set(A.chars.map(c => low(c.race)).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const fill = () => { charQ = q.value; const t = low(charQ.trim()), hit = A.chars.filter(c => (!charF || c.f === charF) && (!charR || low(c.race) === charR) && (!who || who.chars.includes(c.id)) && low(`${c.name} ${c.race} ${c.animal} ${(manOf(c.id) || {}).name || ""}`).includes(t)).sort((a, b) => a.name.localeCompare(b.name)); list.replaceChildren(...hit.map(c => charLine(c)), ...hit.length ? [] : [dim("Никого не нашлось")]); };
  q.placeholder = A.people ? "Имя, раса, вид или @ник" : "Имя, раса или вид"; q.type = "search"; q.oninput = fill; fill();
  return { title: `Персонажи: ${A.chars.length}`, body: [el("div", { className: "find" }, q, filterBt("chars", charF || charR || who)), filterOn === "chars" || charF || charR || who ? el("div", { className: "chips" }, chipSelect("Фракция", "Фракция", fs, charF, v => { charF = v; redraw(); }), chipSelect("Раса", "Раса", rs, charR, v => { charR = v; redraw(); }), A.people ? chipSelect("Участник", "Участник", A.people.map(p => p.name), who ? charP : "", v => { charP = v; redraw(); }) : null) : null, list] };
}

// ---------- участники ----------
let folkTab = "c", manQ = "";
const manOf = id => (A.people || []).find(p => p.chars.includes(id)), manBy = id => (A.people || []).find(p => p.id === id);
const manAva = (p, big) => ava({ name: p.name.replace("@", "") || "?", f: (charBy(p.chars[0]) || {}).f, ava: p.ava }, big);
const manReqs = p => A.sorol.filter(r => p.chars.includes(r.char));
let manSet = ""; // кого из участников показать команде
const seenText = p => [A.me.quota ? `${p.week} из ${A.me.quota} постов` : `постов: ${p.week}`, p.seen === null ? "ещё не писал" : p.seen > 1 ? `писал ${p.seen} ${plural(p.seen, "день", "дня", "дней")} назад` : p.seen ? "писал вчера" : "писал сегодня"].join(", ");
const namesOf = p => p.chars.map(charBy).filter(Boolean).slice(0, 3).map(c => c.name.split(" ")[0]).join(", ") + (p.chars.length > 3 ? ` и ещё ${p.chars.length - 3}` : "");
const manLine = (p, sub) => line(manAva(p), p.name, sub || namesOf(p), p.rest ? tagged(p.till ? `рест до ${p.till.slice(8)}.${p.till.slice(5, 7)}` : "в ресте") : manReqs(p).length ? tagged("ищет сорола") : more(), () => push(manView(p.id)));
function peopleRoot() {
  const seg = segs([["c", "Персонажи"], ["p", "Участники"], ["s", "Статистика"]], folkTab, k => { folkTab = k; stack[0].y = 0; redraw(); });
  return { title: "Люди", body: [seg, ...folkTab === "c" ? charsView().body : folkTab === "p" ? menList() : statTab === "w" && A.pulse ? [statChips(), ...weekStats()] : [A.pulse ? statChips() : null, ...castStats()]] };
}

// ---------- статистика ----------
const KINDSTAT = { "человек": ["Люди", "#338ced"], "зверолюд": ["Зверолюди", "#e76624"], "мутант": ["Мутанты", "#00a888"] }, NORACE = ["Не указано", "#5c6b7a"]; // цвета те же, что в /stats
let statTab = "c", statR = ""; // что открыто; выбранная раса
const statChips = () => el("div", { className: "chips" }, ...[["c", "Состав"], ["w", "Неделя"]].map(([k, t]) => { const b = bt(t, () => { statTab = k; redraw(); }, "chip" + (statTab === k ? " on" : "")); b.setAttribute("aria-pressed", statTab === k); return b; }));
const showChars = (f, r) => { charF = f; charR = r; charP = charQ = ""; folkTab = "c"; stack[0].y = 0; redraw(); };
function castStats() { // круг - расы, полосы - фракции
  const race = c => KINDSTAT[low(c.race)] ? low(c.race) : "", all = A.chars.length, by = [...Object.keys(KINDSTAT), ""].map(r => [r, ...KINDSTAT[r] || NORACE, A.chars.filter(c => race(c) === r).length]).filter(x => x[3]); if (!all) return [dim("Персонажей пока нет.")];
  if (!by.some(x => x[0] === statR)) statR = ""; const now = by.find(x => x[0] === statR && x[0]); let at = 0;
  const ring = by.map(([r, , c, n]) => { const p = n / all * 100, s = `<circle cx="60" cy="60" r="48" fill="none" stroke="${c}" stroke-width="17" pathLength="100" stroke-dasharray="${by.length > 1 ? Math.max(p - 1, .5) : 100} 100" stroke-dashoffset="${-at}"${now && r !== statR ? " opacity=\".22\"" : ""}/>`; at += p; return s; }).join(""), pic = el("span");
  pic.innerHTML = `<svg viewBox="0 0 120 120" aria-hidden="true"><g transform="rotate(-90 60 60)">${ring}</g><text x="60" y="${now ? 62 : 63}" class="n">${now ? now[3] : all}</text><text x="60" y="79" class="s">${now ? `из ${all}` : plural(all, "персонаж", "персонажа", "персонажей")}</text></svg>`; // чужих слов здесь нет, только числа
  const fs = [...new Set(A.chars.map(c => c.f))].map(f => [f, by.map(([r, , c]) => [c, now && r !== statR ? 0 : A.chars.filter(x => x.f === f && race(x) === r).length])]).map(([f, l]) => [f, l, l.reduce((s, x) => s + x[1], 0)]).filter(x => x[2]).sort((a, b) => b[2] - a[2] || a[0].localeCompare(b[0])), top = fs[0][2];
  return [el("div", { className: "cast" }, pic.firstChild, el("div", {}, ...by.map(([r, t, c, n]) => { const b = el("button", { onclick: () => { statR = statR === r ? "" : r; stack[0].y = $("page").scrollTop; redraw(); }, disabled: !r }, el("i", { style: "background:" + c }), t, el("b", { textContent: n }), el("em", { textContent: Math.round(n / all * 100) + "%" })); b.setAttribute("aria-pressed", !!r && r === statR); return b; }))),
    now ? bt(`Показать этих персонажей: ${now[3]}`, () => showChars("", statR), "wide on") : null, h3(now ? `${now[1]} по фракциям` : "По фракциям"),
    ...fs.map(([f, l, n]) => el("button", { className: "fbar", onclick: () => showChars(f, statR) }, el("span", { textContent: f || "Без фракции" }), el("span", {}, ...l.filter(x => x[1]).map(([c, k]) => el("i", { style: `background:${c};width:calc(${(k / top).toFixed(3)} * (100% - 36px))` })), el("b", { textContent: n })))), dim("Нажми на расу или фракцию, чтобы увидеть, кто в ней.")];
}
function weekStats() { // общий итог, первые трое и своё число: места всех остальных никому не показываем
  const { days, chars, new: fresh } = A.pulse, sum = days.reduce((a, b) => a + b, 0), best = A.people.filter(p => p.week).sort((a, b) => b.week - a.week || a.name.localeCompare(b.name)).slice(0, 3), day = i => new Date(Date.now() - (6 - i) * 864e5).toLocaleDateString("ru", { weekday: "short" });
  const b = bars(days.map((n, i) => [n, day(i), i === 6]), Math.max(1, ...days), "постов"); b.classList.add("week");
  return [stats([sum, plural(sum, "пост", "поста", "постов")], [chars, plural(chars, "персонаж писал", "персонажа писали", "персонажей писали")], [fresh, plural(fresh, "новый", "новых", "новых")]), h3("Посты по дням"), b,
    best.length ? [h3("Больше всех постов"), ...best.map(p => line(manAva(p), p.name, namesOf(p), el("b", { textContent: p.week }), () => push(manView(p.id))))] : null, el("div", { className: "card" }, "Твоих постов за неделю: ", el("b", { textContent: A.me.week })), bt("Весь топ", e => toBot("top", e.currentTarget), "wide")];
}
function menList() {
  const list = el("div"), q = textInput(manQ, () => {}), sets = { low: ["Ниже квоты", p => p.low], quiet: ["Молчат", p => p.quiet], rest: ["Рест", p => p.rest] }; if (!A.staff) manSet = "";
  const fill = () => { manQ = q.value; const t = low(manQ.trim()), hit = A.people.filter(p => (!manSet || sets[manSet][1](p)) && low([p.name, p.tag, ...p.chars.map(i => (charBy(i) || {}).name)].join(" ")).includes(t)); list.replaceChildren(...hit.map(p => manLine(p, manSet && manSet !== "rest" ? seenText(p) : "")), ...hit.length ? [] : [dim("Никого не нашлось")]); };
  const chips = A.staff ? el("div", { className: "chips" }, ...Object.entries(sets).filter(([k]) => k !== "low" || A.me.quota).map(([k, [t, fn]]) => { const b = bt(`${t}: ${A.people.filter(fn).length}`, () => { manSet = manSet === k ? "" : k; redraw(); }, "chip" + (manSet === k ? " on" : "")); b.setAttribute("aria-pressed", manSet === k); return b; })) : null;
  q.placeholder = "Ник, тег или персонаж"; q.type = "search"; q.oninput = fill; fill(); return [q, chips, chips && manSet ? dim("Эти кнопки видит только команда.") : null, list];
}
const manView = id => () => {
  const p = manBy(id), nick = p && p.name[0] === "@" && p.name.slice(1); if (!p) return { title: "Участник", body: [dim("У этого участника больше нет персонажей.")] };
  const reqs = manReqs(p), n = p.chars.length;
  return { title: "Участник", body: [
    el("div", { className: "who" }, manAva(p, true), el("span", { className: "t" }, el("b", { textContent: p.name }), p.since ? el("em", { textContent: "в РП с " + p.since }) : null, p.tag ? tagged("тег: " + p.tag) : null)),
    stats([p.week, plural(p.week, "пост за неделю", "поста за неделю", "постов за неделю")], [n, plural(n, "персонаж", "персонажа", "персонажей")], [p.ach, plural(p.ach, "ачивка", "ачивки", "ачивок")]),
    p.rest ? note(restText(p)) : null, A.staff ? [dim(seenText(p)), bt("Карточка для команды", e => toBot("who", e.currentTarget, id), "wide")] : null,
    p.my ? dim("Так тебя видят другие.") : el("div", { className: "two" }, nick ? bt("Написать", () => outside("https://t.me/" + nick)) : null, p.bot ? bt("Предложить сорол", () => push(offerView(id)), "on") : null),
    h3("Персонажи"), ...p.chars.map(charBy).filter(Boolean).map(c => charLine(c)), reqs.length ? [h3("Ищет сорола"), ...reqs.map(sorolCard)] : null] };
};
function offerView(id, with_ = 0) {
  const own = myChars(); let mine_ = own.length ? own[0].id : 0, word = "";
  return () => {
    const p = manBy(id); if (!p) return { title: "Предложить сорол", body: [dim("У этого участника больше нет персонажей.")] };
    const w = textInput(word, () => {}, "textarea", 300); w.oninput = () => { word = w.value; }; w.placeholder = "Например: встретимся у кордона?";
    return { title: "Предложить сорол", body: [dim(`Кому: ${p.name}. Бот пришлёт это в личку, с твоим ником.`),
      h3("С кем"), radio("with", [...p.chars.map(charBy).filter(Boolean).map(c => [c.id, withAva(c)]), [0, plain("Всё равно", "на выбор участника")]], with_, v => { with_ = v; }),
      own.length ? [h3("Твой персонаж"), radio("mine", [...own.map(c => [c.id, withAva(c)]), [0, plain("Ещё не знаю", "")]], mine_, v => { mine_ = v; })] : null, field("Пара слов, если хочешь", w)],
      foot: [bt("Отмена", back), bt("Отправить", async e => { if (await act({ do: "offer", to: id, with: with_, id: mine_, word }, e.currentTarget)) back(); }, "on")] };
  };
}
function faceView() { // чьё фото стоит в профиле
  const list = myChars().filter(c => c.ava), m = A.me, now = list.find(c => c.id === m.face) || list[0]; let v = m.face === "no" || !now ? "no" : now.id;
  return () => ({ title: "Твоя аватарка", body: [dim("Её видят в профиле и в списке участников. Само фото меняется у персонажа, кнопкой \"Аватар\"."), list.length ? radio("face", [...list.map(c => [c.id, withAva(c)]), ["no", el("span", { className: "line" }, ava({ name: m.name.replace("@", "") || "?", f: "" }), plain("Без фото", "первая буква ника"))]], v, x => { v = x; }) : dim("У твоих персонажей пока нет фото. Добавь его в анкету.")],
    foot: list.length ? [bt("Отмена", back), bt("Сохранить", async e => { if (await act({ do: "face", id: v }, e.currentTarget)) back(); }, "on")] : null });
}
const pages = new Map(); // страницы персонажей, которые уже открывали
async function loadChar(id, again) {
  const got = async more_ => { const [code, j] = await ask(`/char?id=${id}${more_ ? "&more=1" : ""}`); if (code !== 200) throw Error(j.error); pages.set(id, j); return j; };
  if (pages.has(id) && !again) return pages.get(id); return got();
}
function heroOf(c, p) { // большое фото наверху
  const face = c.ava || p && p.pics.find(x => x.t === "photo"); if (!face) return null;
  const b = el("button", { className: "face", onclick: () => p && viewPics(p.pics.length ? p.pics : [face], Math.max(0, p.pics.findIndex(x => x.v === face.v)), p.link) }, el("img", { src: picUrl(face), alt: "Фото: " + c.name })); b.firstChild.onerror = () => b.remove(); return b;
}
const artsOf = p => p && (p.pics.length || p.more) ? [h3(p.pics.length ? `Арты: ${p.pics.length}` : "Арты"), p.pics.length ? el("div", { className: "arts" }, ...p.pics.map((x, i) => thumb(x, () => viewPics(p.pics, i, p.link)))) : dim("Ищу фото в канале...")] : null;
const LONG = 220;
function charView(id) {
  return () => {
    const c = charBy(id), p = pages.get(id), own = mine() && A.mine.includes(id), at = c && spotOf(id); if (!c) return { title: "Персонаж", body: [dim("Этого персонажа уже нет.")] };
    if (!p) loadChar(id).then(() => redrawIf(id), e => say(e.message && !/fetch|abort|signal/i.test(e.message) ? e.message : "Анкета не загрузилась. Проверь интернет"));
    else if (p.more && !p.asked) { p.asked = true; ask(`/char?id=${id}&more=1`).then(([code, j]) => { if (code === 200) { j.asked = true; pages.set(id, j); redrawIf(id); } }, () => {}); } // фото старой анкеты бот ищет в канале
    const f = p && p.fields || {}, about = f["Краткая предыстория"] || f["Характер"] || f["Внешний вид"] || "", req = mine() && seeks(id);
    const hero = heroOf(c, p);
    return { hero, title: c.name, body: [
      el("div", { className: "sub" }, el("span", { textContent: [kindOf(c), c.f].filter(Boolean).join(", ") }), req ? tagged("ищет сорола") : null),
      stats([c.n, plural(c.n, "пост", "поста", "постов")], [c.idle === null ? "-" : c.idle ? `${c.idle} дн` : "сегодня", c.idle === null ? "ещё не писал" : c.idle ? "назад писал" : "писал"], ...mine() ? [[at ? at.name || "есть" : "нет", "место на карте"]] : []),
      el("div", { className: "two" }, at ? bt("На карте", () => toMap(() => showSpot(id))) : null, own ? bt(at ? "Переставить" : "Поставить на карту", () => toMap(() => putMode(id))) : null, own && at ? bt("Убрать с карты", async e => { if (await act({ do: "where", id }, e.currentTarget)) redraw(); }) : null,
        p && p.link ? bt("Анкета в канале", () => outside(p.link)) : null, p && mine() && (own || A.can) ? bt("Изменить", () => editAnketa(id), "on") : null, own && p && p.pics.some(x => x.t === "photo") ? bt("Аватар", () => push(avaView(id))) : null, own && !req ? bt("Искать сорола", () => push(sorolForm({ id }))) : null, !own && !req && (manOf(id) || {}).bot ? bt("Предложить сорол", () => push(offerView(manOf(id).id, id)), "on") : null, req && !req.my ? bt("Откликнуться", () => push(replyView(req.id)), "on") : null),
      own && A.wait.includes(id) ? note("Правка анкеты ждёт админов. Пока видна прежняя анкета.") : null,
      about ? [h3("Описание"), el("p", { textContent: about.length > LONG ? about.slice(0, LONG).replace(/\s+\S*$/, "") + "..." : about })] : null,
      p && (Object.keys(f).length || p.text) ? line(null, "Вся анкета", "", more(), () => push(ankView(id))) : p ? dim("Бот не нашёл пост этой анкеты в канале.") : dim("Загружаю анкету..."),
      artsOf(p),
      manOf(id) ? [h3("Чей персонаж"), manLine(manOf(id))] : p && p.by ? dim("Чей: " + p.by) : null] };
  };
}
function avaView(id, v) { // какое фото и какая его часть попадёт в кружок
  const c = charBy(id), list = ((pages.get(id) || {}).pics || []).filter(x => x.t === "photo"); let x = list.find(y => y.v === (v || c.ava && c.ava.v)) || list[0];
  const start = () => c.ava && c.ava.v === x.v && c.ava.c ? c.ava.c.split(",").map(Number) : [.5, .5, 1]; let [px, py, k] = start(); // середина кружка и доля короткой стороны
  const im = el("img", { alt: "", draggable: false }), box = el("div", { className: "crop" }, im), zoom = el("input", { type: "range", min: 1, max: 5, step: .01 }); zoom.setAttribute("aria-label", "Приблизить"); box.setAttribute("aria-label", "Фото в кружке, двигай пальцем");
  const size = () => { const w = im.naturalWidth || 1, h = im.naturalHeight || 1, n = 100 / (Math.min(w, h) * k); return [w * n, h * n]; }; // в процентах от кружка
  const fit = () => { k = Math.max(.2, Math.min(1, k)); const [w, h] = size(); px = Math.max(50 / w, Math.min(1 - 50 / w, px)); py = Math.max(50 / h, Math.min(1 - 50 / h, py)); Object.assign(im.style, { width: w + "%", height: h + "%", left: 50 - px * w + "%", top: 50 - py * h + "%" }); zoom.value = 1 / k; };
  const on = new Map(), gap = () => { const [a, b] = [...on.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  box.onpointerdown = e => { on.set(e.pointerId, [e.clientX, e.clientY]); box.setPointerCapture(e.pointerId); };
  box.onpointermove = e => {
    const was = on.get(e.pointerId); if (!was) return; const g = on.size === 2 ? gap() : 0, [w, h] = size(), n = box.clientWidth / 100; on.set(e.pointerId, [e.clientX, e.clientY]);
    px -= (e.clientX - was[0]) / on.size / (w * n); py -= (e.clientY - was[1]) / on.size / (h * n); if (g && gap()) k *= g / gap(); fit();
  };
  box.onpointerup = box.onpointercancel = e => on.delete(e.pointerId); box.onwheel = e => { e.preventDefault(); k *= e.deltaY > 0 ? 1.08 : .92; fit(); }; zoom.oninput = () => { k = 1 / zoom.value; fit(); };
  const save = bt("Сохранить", async e => { if (await act({ do: "ava", id, v: x.v, crop: [px, py, k].map(n => +n.toFixed(3)) }, e.currentTarget)) back(); }, "on"), tiles = el("div", { className: "arts" });
  const pick = () => { im.style.visibility = "hidden"; save.disabled = true; im.src = picUrl(x); tiles.replaceChildren(...list.map(y => { const b = thumb(y, () => { if (y === x) return; x = y; [px, py, k] = start(); pick(); }); b.classList.toggle("on", y === x); b.setAttribute("aria-label", "Взять это фото"); return b; })); };
  im.onload = () => { im.style.visibility = ""; save.disabled = false; fit(); }; im.onerror = () => say("Фото не загрузилось. Проверь интернет"); if (x) pick();
  return () => ({ title: "Аватар: " + c.name, body: x ? [box, el("label", { className: "zoom" }, dim("Приблизить"), zoom), dim("Двигай фото пальцем или мышкой. Так его увидят на карте и в списках."), list.length > 1 ? [h3("Какое фото"), tiles] : null] : [dim("У персонажа пока нет фото.")], foot: x ? [bt("Отмена", back), save] : null });
}
const redrawIf = id => { const t = stack[stack.length - 1]; if (tab !== "map" && t && t.char === id || t && tab !== "map" && !$("page").querySelector("input,textarea,select")) { t.y = $("page").scrollTop; redraw(); } };
const ankView = id => () => { const p = pages.get(id), c = charBy(id); return { hero: heroOf(c, p), title: "Анкета: " + c.name, body: [p.link ? bt("Открыть в канале", () => outside(p.link)) : null, p.pics.length > 1 || p.more ? artsOf(p) : null, Object.keys(p.fields).length ? null : el("p", { className: "raw", textContent: p.text }), ...Object.entries(p.fields).filter(([, v]) => v).map(([k, v]) => el("div", { className: "field" }, el("em", { textContent: k }), el("p", { textContent: v })))] }; };
function thumb(x, fn) {
  const b = el("button", { className: "art", onclick: fn }); if (x.t === "photo") { const i = el("img", { loading: "lazy", decoding: "async", alt: "" }); i.src = x.url || picUrl(x, true); b.append(i); } else b.append(el("span", { className: "play", textContent: "▶ видео" }));
  b.setAttribute("aria-label", x.t === "photo" ? "Открыть фото" : "Открыть видео"); return b;
}
let filmUrl = "";
function closeViewer() { $("viewer").hidden = true; $("viewer").replaceChildren(); if (filmUrl) URL.revokeObjectURL(filmUrl); filmUrl = ""; backButton(); }
function viewPics(list, i, link) { // фото и видео на весь экран
  closeViewer(); const x = list[i], box = el("div", { className: "big" }), v = $("viewer"), step = d => { const n = i + d; if (list[n]) viewPics(list, n, link); };
  const fail = () => box.replaceChildren(el("p", { textContent: x.t === "photo" ? "Фото не загрузилось." : "Видео здесь не открыть: оно слишком большое." }), link ? bt("Открыть в канале", () => outside(link), "on") : "");
  if (x.t === "photo") { const im = el("img", { alt: "" }); im.onerror = fail; im.src = x.url || picUrl(x); box.append(im); }
  else { box.append(el("p", { textContent: "Загружаю видео..." })); fetch(x.url || picUrl(x), { signal: AbortSignal.timeout(120000) }).then(r => { if (!r.ok) throw 0; return r.blob(); }).then(b => { if (!box.isConnected) return; filmUrl = URL.createObjectURL(b); box.replaceChildren(el("video", { src: filmUrl, controls: true, playsInline: true, autoplay: true })); }).catch(fail); } // целиком: иначе айфон его не играет
  let from = null; box.ontouchstart = e => { from = e.touches.length === 1 ? e.touches[0].clientX : null; }; box.ontouchend = e => { if (from === null || x.t !== "photo") return; const d = e.changedTouches[0].clientX - from; if (Math.abs(d) > 60) step(d < 0 ? 1 : -1); };
  const shut = bt("✕", closeViewer, "shut"); shut.setAttribute("aria-label", "Закрыть"); const l = bt("‹", () => step(-1)), r = bt("›", () => step(1)); l.setAttribute("aria-label", "Предыдущее"); r.setAttribute("aria-label", "Следующее"); l.disabled = !i; r.disabled = i === list.length - 1;
  v.replaceChildren(box, shut, ...list.length > 1 ? [el("div", { className: "turn" }, l, el("span", { textContent: `${i + 1} из ${list.length}` }), r)] : []); v.hidden = false; if (tg && tg.BackButton && tg.isVersionAtLeast("6.1")) tg.BackButton.show();
}

// ---------- я ----------
function meView() {
  const m = A.me, list = myChars(), top = Math.max(1, ...m.days), first = list.find(c => c.ava) || list[0], pick = el("button", { className: "bare pick", onclick: () => push(faceView()) }, ava({ name: m.name.replace("@", "") || "?", f: (first || {}).f, ava: m.ava }, true)); pick.setAttribute("aria-label", "Поменять аватарку");
  return { title: "Я", body: [
    el("div", { className: "who" }, A.people ? pick : first ? ava({ ...first, name: m.name.replace("@", "") || "?" }, true) : ava({ name: m.name.replace("@", "") || "?", f: "" }, true), el("span", { className: "t" }, el("b", { textContent: m.name }), m.since ? el("em", { textContent: "в РП с " + m.since }) : null, m.tag ? tagged("тег: " + m.tag.t) : null), bt("Настройки", () => push(mySettings))),
    A.test ? note("Вкладки пока видишь только ты. Открыть всем: команда /map в личке с ботом.") : null,
    stats([m.quota ? `${m.week}/${m.quota}` : m.week, "постов за неделю"], [m.debts.length, m.debts.length === 1 ? "ждёт ответа" : "ждут ответа", m.debts.length], [m.ach, plural(m.ach, "ачивка", "ачивки", "ачивок") + " ›", 0, e => toBot("ach", e.currentTarget)]),
    m.rest ? note("Рест: " + m.rest) : null,
    el("div", { className: "two" }, bt(draftName() ? "Дописать анкету" : "Создать персонажа", () => newAnketa(), list.length ? "" : "on"), bt(m.rest ? "Мой рест" : "Взять рест", e => toBot("rest", e.currentTarget))),
    h3("Ждут твоего ответа"), ...m.debts.length ? m.debts.map(d => line(ava(A.chars.find(c => c.name === d.who) || { name: d.who, f: "" }), d.who, `ждёт: ${d.to}, ${d.ago}${d.more > 0 ? `, и ещё ${d.more}` : ""}`, tagged("открыть"), () => outside(d.url))) : [dim("Долгов нет.")],
    h3("Мои персонажи"), ...list.map(myLine), ...list.length ? [] : [dim("Персонажей пока нет. Создай первого: это анкета из пяти коротких страниц.")],
    ...A.news.map(n => line(ava({ name: n || "?", f: "" }), n, "анкета на проверке")),
    h3("Посты за 14 дней"), m.days.some(Boolean) ? bars(m.days.map((n, i) => [n, new Date(Date.now() - (13 - i) * 864e5).getDate(), i === 13]), top, "постов") : dim("За две недели постов нет.")] };
}
function myLine(c) { // нет арта - кнопка сразу на страницу с фото
  const sub = [c.f, (spotOf(c.id) || {}).name || "места нет"].join(", "); if (!(A.me.bare || []).includes(c.id) || A.wait.includes(c.id)) return charLine(c, sub, more());
  return el("div", { className: "line" }, ava(c), el("button", { className: "t bare", onclick: () => push(charView(c.id)) }, el("b", { textContent: c.name }), el("em", { textContent: sub })), bt("Добавить арт", () => editAnketa(c.id), "tag"));
}
const PAGE_V = (document.currentScript.src.match(/\?(\d+)/) || [])[1] || "?"; // тот же номер, что у скриптов в index.html
const mySettings = () => ({ title: "Настройки", body: [
  A.people ? line(null, "Аватарка", "чьё фото стоит в профиле", more(), () => push(faceView())) : null,
  line(null, "Карточка", "придёт в личку, её можно переслать", more(), e => toBot("card", e.currentTarget)),
  line(null, "Оформление", "ачивки на карточке, часовой пояс, вид", more(), e => toBot("look", e.currentTarget)),
  dim("Карточку и оформление бот пришлёт в личку."), el("p", { className: "ver", textContent: "v" + PAGE_V })] });
function bars(list, top, what) { // [[число, подпись, выделить]]
  return el("div", { className: "bars" }, ...list.map(([n, t, on]) => { const b = el("div", { title: `${n} ${what}` }, t ? el("b", { textContent: n }) : null, el("i", { className: on ? "on" : "", style: `height:${Math.max(n ? 6 : 2, Math.round(n / top * 64))}px` }), t ? el("span", { textContent: t }) : null); b.setAttribute("aria-label", `${t} ${n} ${what}`); return b; }));
}

// ---------- соролы ----------
const flt = { near: false, f: "", theme: "", volume: "" };
const NEAR = 500; // км
function sorolView() {
  const all = A.sorol, my = all.filter(r => r.my), spots = myChars().map(c => spotOf(c.id)).filter(Boolean), chip = (t, on, fn) => { const b = bt(t, fn, "chip" + (on ? " on" : "")); b.setAttribute("aria-pressed", on); return b; }, any = flt.near || flt.f || flt.theme || flt.volume;
  const list = all.filter(r => !r.my && (!flt.f || r.f === flt.f) && (!flt.theme || r.themes.includes(flt.theme)) && (!flt.volume || r.volume === flt.volume) && (!flt.near || spotOf(r.char) && spots.some(s => dist(s.at, spotOf(r.char).at) < NEAR)));
  const set = k => v => { flt[k] = v; redraw(); };
  return { title: "Соролы", body: [
    el("div", { className: "two" }, bt("Подать заявку", () => push(sorolForm({})), "on"), my.length ? bt(`Мои заявки: ${my.length}`, () => push(mySorols)) : null),
    el("div", { className: "chips" }, chip("Все", !any, () => { Object.assign(flt, { near: false, f: "", theme: "", volume: "" }); redraw(); }), chip("Рядом", flt.near, () => { if (!spots.length) return say("Сначала поставь своего персонажа на карту: Я, твой персонаж, \"Поставить на карту\"", 7000); flt.near = !flt.near; redraw(); }), filterBt("sorol", flt.f || flt.theme || flt.volume)),
    filterOn === "sorol" || flt.f || flt.theme || flt.volume ? el("div", { className: "chips" }, chipSelect("Фракция", "Фракция", [...new Set(all.map(r => r.f))].filter(Boolean).sort(), flt.f, set("f")), chipSelect("Тема", "Тема", [...new Set([...A.themes, ...all.flatMap(r => r.themes)])], flt.theme, set("theme")), chipSelect("Объём", "Объём", A.volumes.map(v => v[1]), flt.volume, set("volume"))) : null,
    ...list.map(sorolCard), list.length ? null : el("div", { className: "card" }, el("p", { textContent: any ? "По этому фильтру заявок нет." : "Сейчас чужих заявок нет." }), dim(any ? "Нажми \"Все\", чтобы увидеть остальные." : "Подай свою, и найдут тебя.")),
  ] };
}
const mySorols = () => { const my = A.sorol.filter(r => r.my); return { title: "Мои заявки", body: my.length ? my.map(sorolCard) : [dim("Заявок сейчас нет.")] }; };
function sorolCard(r) {
  const c = r.char && charBy(r.char), at = c && spotOf(c.id), who = c || { name: r.name, f: r.f };
  return el("div", { className: "card" }, el("div", { className: "line" }, ava(who), el("button", { className: "t bare", onclick: () => c && push(charView(c.id)) }, el("b", { textContent: r.name }), el("em", { textContent: [kindOf(r), r.f, at && at.name].filter(Boolean).join(", ") })), el("em", { textContent: when_(r.ts) })),
    r.note ? el("p", { textContent: r.note }) : null, dim([...r.themes, r.volume, r.freq && r.freq + (/день/.test(r.freq) ? "" : " в неделю")].filter(Boolean).join(" · ")),
    el("div", { className: "two" }, at ? bt("На карте", () => toMap(() => showSpot(c.id))) : null, r.my ? bt("Изменить", () => push(sorolForm({ rid: r.id }))) : null, r.my ? bt("Закрыть", () => push(sureView("Закрыть заявку?", `Заявка "${r.name}" уйдёт с доски.`, "Закрыть заявку", { do: "close", rid: r.id }))) : null,
      r.my ? null : r.did ? Object.assign(bt("Отклик отправлен", () => {}), { disabled: true }) : bt("Откликнуться", () => push(replyView(r.id)), "on")));
}
const sureView = (title, text, yes, q) => () => ({ title, body: [el("p", { textContent: text }), el("div", { className: "two" }, bt("Отмена", back), bt(yes, async e => { if (await act(q, e.currentTarget)) back(); }, "bad"))] });
function radio(name, options, now, set) { // [[значение, узел]]
  return el("div", { className: "radios" }, ...options.map(([v, n]) => { const i = el("input", { type: "radio", name, checked: v === now, onchange: () => set(v) }); return el("label", {}, i, n); }));
}
const plain = (t, sub) => el("span", { className: "t" }, el("b", { textContent: t }), sub ? el("em", { textContent: sub }) : null);
const withAva = c => el("span", { className: "line" }, ava(c), plain(c.name, [c.f, (spotOf(c.id) || {}).name].filter(Boolean).join(", ")));
function replyView(rid) {
  const list = myChars(); let who = list.length ? list[0].id : 0, word = "";
  return () => {
    const r = A.sorol.find(x => x.id === rid); if (!r) return { title: "Заявка", body: [dim("Эту заявку уже закрыли.")] };
    const w = textInput(word, () => {}, "textarea", 300); w.oninput = () => { word = w.value; }; w.placeholder = "Например: могу провести через кордон";
    const go_ = bt(who ? "Откликнуться" : "Заполнить анкету", async e => { if (!who) return newAnketa({ rid, word, to: r.name }); if (await act({ do: "reply", rid, id: who, word }, e.currentTarget)) { stack.pop(); redraw(); } }, "on");
    return { title: "Кем откликнуться?", body: [dim(`На заявку: ${r.name}, ${kindOf(r)}`), radio("who", [...list.map(c => [c.id, withAva(c)]), [0, plain("Новый персонаж", "сначала анкета, отклик уйдёт после проверки")]], who, v => { who = v; go_.textContent = v ? "Откликнуться" : "Заполнить анкету"; }), field("Пара слов автору, если хочешь", w)], foot: [bt("Отмена", back), go_] };
  };
}
function sorolForm({ rid, id }) {
  const r = rid && A.sorol.find(x => x.id === rid), free = myChars().filter(c => !seeks(c.id));
  const d = r ? { volume: (A.volumes.find(v => v[1] === r.volume) || [""])[0], freq: r.freq, themes: [...r.themes], note: r.note } : { id: id || (free[0] || {}).id, volume: "", freq: "", themes: [], note: "" };
  return () => {
    if (!r && !myChars().length) return { title: "Заявка на сорола", body: [el("p", { textContent: "Сначала нужен персонаж: заявка подаётся от него." }), bt("Создать персонажа", () => newAnketa(), "wide on")] };
    if (!r && !free.length) return { title: "Заявка на сорола", body: [el("p", { textContent: "У всех твоих персонажей заявка уже есть. Измени её или закрой в разделе \"Соролы\"." })] };
    const n = textInput(d.note, () => {}, "textarea", 300); n.oninput = () => { d.note = n.value; }; n.placeholder = "Что хочешь сыграть";
    return { title: r ? "Заявка: " + r.name : "Заявка на сорола", body: [
      r ? null : [h3("Кто ищет"), radio("char", free.map(c => [c.id, withAva(c)]), d.id, v => { d.id = v; })],
      h3("Сколько пишешь"), radio("vol", A.volumes.map(([k, t]) => [k, plain(t)]), d.volume, v => { d.volume = v; }), h3("Как часто в неделю"), radio("freq", A.freqs.map(t => [t, plain(t)]), d.freq, v => { d.freq = v; }),
      h3("Темы"), el("div", { className: "chips" }, ...[...new Set([...A.themes, ...d.themes])].map(t => { const b = bt(t, () => { const i = d.themes.indexOf(t); i < 0 ? d.themes.push(t) : d.themes.splice(i, 1); b.classList.toggle("on", i < 0); b.setAttribute("aria-pressed", i < 0); }, "chip" + (d.themes.includes(t) ? " on" : "")); b.setAttribute("aria-pressed", d.themes.includes(t)); return b; })),
      field("Что хочешь сыграть, если есть идея", n)], foot: [bt("Отмена", back), bt(r ? "Сохранить" : "Подать заявку", async e => { if (await act({ do: "sorol", ...d, rid }, e.currentTarget)) { stack.pop(); redraw(); } }, "on")] };
  };
}

// ---------- посторонний ----------
function joinView() {
  return { title: "Endless War", body: [el("p", { textContent: "Текстовая ролка в Telegram. Мир после ядерных ударов, 2074 год." }), el("p", { textContent: "Сюжет, правила и как вступить - в нашем канале." }), dim("Только 18+"), bt("Открыть канал", () => outside(A.link), "wide on"), bt("Посмотреть карту и лор", () => openTab("world"), "wide"),
    dim("Соролы и кабинет откроются, когда вступишь."), A.who ? null : dim("Уже в ролке? Отправь боту команду /map и открой карту кнопкой из ответа.")] };
}

// ---------- кто где ----------
let putFor = 0;
const faceKey = c => c.ava ? c.ava.k || c.ava.v : "", faces = new Map(); // фото для меток: "" - грузится или не вышло, тогда на метке буква
async function loadFaces(list) {
  const need = [...new Map(list.filter(([c]) => c.ava && !faces.has(faceKey(c))).map(([c]) => [faceKey(c), c.ava]))]; need.forEach(([k]) => faces.set(k, "")); let got = false;
  await Promise.all([0, 1, 2, 3].map(async () => { for (let one; one = need.pop();) try { // по четыре: связь на телефоне слабая
    const [key_, x] = one, im = new Image(); im.crossOrigin = "anonymous"; im.src = picUrl(x, true); await im.decode();
    const n = 84, k = n / Math.min(im.naturalWidth, im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k, g = el("canvas", { width: n, height: n }).getContext("2d");
    g.beginPath(); g.arc(n / 2, n / 2, n / 2, 0, 7); g.clip(); g.drawImage(im, (n - w) / 2, (n - h) / 2, w, h); map.addImage("who:" + key_, g.getImageData(0, 0, n, n), { pixelRatio: 3 }); faces.set(key_, "who:" + key_); got = true;
  } catch { /* останется буква */ } }));
  if (got) drawWho();
}
function drawWho() { // метки персонажей: рядом стоящие собираются в кружок с числом
  if (!A || !map || !map.getSource("terr")) return;
  const list = Object.entries(A.where || {}).map(([id, w]) => [charBy(+id), w]).filter(([c]) => c), data = fc(list.map(([c, w]) => feat("Point", w.at, { id: c.id, p: faces.get(faceKey(c)) || "", l: faces.get(faceKey(c)) ? "" : [...c.name][0].toUpperCase(), c: facColor(c.f), o: c.idle === null || c.idle > 30 ? .5 : 1 }))); // бледнеет, если персонаж месяц не писал
  loadFaces(list);
  if (map.getSource("who")) return map.getSource("who").setData(data);
  map.addSource("who", { type: "geojson", data, cluster: true, clusterRadius: 34, clusterMaxZoom: 16 }); const many = ["has", "point_count"], tone = ["case", many, 1, ["get", "o"]];
  map.addLayer({ id: "who", type: "circle", source: "who", paint: { "circle-radius": ["case", many, 14, ["==", ["get", "p"], ""], 14, 17], "circle-color": ["case", many, "#eef3f6", ["get", "c"]], "circle-stroke-color": ["case", many, "#17212b", "#fff"], "circle-stroke-width": 2.5, "circle-opacity": tone, "circle-stroke-opacity": tone } });
  map.addLayer({ id: "who-text", type: "symbol", source: "who", layout: { "icon-image": ["case", many, "", ["get", "p"]], "icon-allow-overlap": true, "text-field": ["case", many, ["to-string", ["get", "point_count"]], ["get", "l"]], "text-font": ["Noto Sans Bold"], "text-size": 14, "text-allow-overlap": true }, paint: { "icon-opacity": tone, "text-color": ["case", many, "#17212b", "#fff"], "text-halo-color": "rgba(16,22,27,.6)", "text-halo-width": ["case", many, 0, 1] } });
}
async function tapWho(h) { // нажали на метку
  const ids = h.properties.point_count ? (await map.getSource("who").getClusterLeaves(h.properties.cluster_id, 100, 0)).map(f => f.properties.id) : [h.properties.id]; whoSheet(ids, h.geometry.coordinates);
}
function whoSheet(ids, at) {
  const names_ = [...new Set(ids.map(i => spotOf(i).name).filter(Boolean))];
  sheet(el("h2", { textContent: names_.length === 1 ? names_[0] : names_.length ? names_.slice(0, 2).join(", ") + (names_.length > 2 ? " и рядом" : "") : "Персонажи" }), dim(`сейчас здесь: ${ids.length}`), ...ids.map(i => charLine(charBy(i))), el("div", { className: "two" }, bt("Об этом месте", () => place(at)), ids.length > 1 && map.getZoom() < 9 ? bt("Приблизить", () => { close(); map.easeTo({ center: at, zoom: map.getZoom() + 2.5 }); }) : null)); lift(at);
}
function showSpot(id) { const w = spotOf(id); if (!w) return; map.jumpTo({ center: w.at, zoom: Math.max(map.getZoom(), 5) }); const same_ = Object.keys(A.where).map(Number).filter(i => charBy(i) && dist(spotOf(i).at, w.at) < 3); whoSheet(same_, w.at); }
function putMode(id) { putFor = id; tool = { mode: "put" }; hint(`Нажми на карту, где сейчас ${charBy(id).name}. Город можно найти поиском справа`); }
async function putAt(at, id = putFor) { // куда поставить своего персонажа
  const c = charBy(id), run = ++asked; tool = null; hint(""); if (!c) return;
  const [deep, was] = await Promise.all([depthAt(at).catch(() => null), oldPlace(at, false).catch(() => ({}))]); if (run !== asked) return; if (deep > 0) { putMode(id); return hint("Здесь вода. Выбери место на суше"); }
  const n = was.near, name = textInput(n ? n.km < 5 ? n.name : `${n.name}, ${Math.round(n.km)} км` : "", () => {}, "input", 60), list = myChars(); let who = id; hereAt(at);
  sheet(el("h2", { textContent: "Поставить сюда?" }), list.length > 1 ? radio("put", list.map(x => [x.id, withAva(x)]), who, v => { who = v; }) : line(ava(c), c.name, c.f), field("Как назвать место", name), dim("Увидят все участники. Убрать можно на странице персонажа."),
    el("div", { className: "two stick" }, bt("Другое место", () => { close(); putMode(who); }), bt("Поставить", async e => { if (await act({ do: "where", id: who, at, name: name.value.trim() }, e.currentTarget)) { close(); showSpot(who); } }, "on"))); lift(at);
}
function placeMore(at, town) { // добавка к карточке места
  if (!A) return []; const near_ = Object.entries(A.where || {}).map(([i, w]) => [charBy(+i), w, dist(w.at, at)]).filter(([c, , km]) => c && km < 60).sort((p, q) => p[2] - q[2]);
  return [near_.length ? h3(`Кто рядом: ${near_.length}`) : null, ...near_.slice(0, 8).map(([c, w, km]) => charLine(c, [c.f, km < 3 ? "здесь" : `${Math.round(km)} км`].join(", "))), el("div", { className: "two" }, bt("🌦 Погода здесь", () => push(weatherView(at, town))), mine() && myChars().length ? bt("📌 Мой персонаж здесь", () => putAt(at, putFor && A.mine.includes(putFor) ? putFor : myChars()[0].id)) : null)].filter(Boolean);
}

// ---------- запуск ----------
if (tg && tg.BackButton && tg.isVersionAtLeast("6.1")) tg.BackButton.onClick(back);
new MutationObserver(backButton).observe($("sheet"), { attributes: true, attributeFilter: ["hidden"] });
(async () => {
  let seen = null; try { seen = localStorage.getItem(SEEN); } catch { /* нет хранилища */ } isNew = !seen && !helped().news; if (seen) drawNav();
  const ok = await loadApp(); if (!A) { if (ok && seen) { document.body.classList.remove("app"); for (const i of ["nav", "page", "foot", "bWeather", "bHelp"]) $(i).hidden = true; tab = "map"; } return; }
  while (!D) await wait(100); drawNav(); if (tab !== "map") redraw();
  const toArt = +(location.hash.match(/[#&]c=(\d+)/) || [])[1]; if (mine() && A.mine.includes(toArt)) { openTab("me"); editAnketa(toArt); } // сюда ведёт кнопка из личного сообщения бота
  while (!map || !map.getSource || !map.getSource("terr") || !terrs.length) await wait(150); drawWho();
  if (canEdit && !dirty && !editing && readyWhat()) { hint(`На карте ещё нет ${readyWhat()}`); $("hint").append(bt("Добавить для всех", addReady)); }
  if (!mine() && !location.hash.includes("p=")) { let old_ = 1; try { old_ = sessionStorage.getItem("ew-hello"); sessionStorage.setItem("ew-hello", "1"); } catch { /* нет хранилища */ } if (!old_ && tab === "map") openTab("join"); }
  greet(isNew);
})();
