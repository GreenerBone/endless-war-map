"use strict";
// Поиск людей: фильтры, страница фракции, подбор сорола. Кто кому подходит, решает бот (sorol_fits), здесь только показ.

// ---------- фильтры: в каждом можно выбрать несколько ----------
const tog = (list, v) => { const i = list.indexOf(v); i < 0 ? list.push(v) : list.splice(i, 1); return i < 0; };
function picks(options, list, after) { // [[значение, подпись]]
  return el("div", { className: "chips" }, ...options.map(([v, t]) => {
    const b = bt(t, () => { b.setAttribute("aria-pressed", b.classList.toggle("on", tog(list, v))); if (after) after(); }, "chip" + (list.includes(v) ? " on" : "")); b.setAttribute("aria-pressed", list.includes(v)); return b;
  }));
}
const raceName = r => (KINDSTAT[r] || [r ? r[0].toUpperCase() + r.slice(1) : NORACE[0]])[0];
const counted = (list, name = v => v) => { const n = new Map(); for (const v of list) if (v) n.set(v, (n.get(v) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([v, k]) => [v, `${name(v)} ${k}`]); };
const charFlt = { f: [], r: [], p: [] }, reqFlt = { near: [], f: [], r: [], p: [], theme: [], volume: [] };
const fltSize = s => Object.values(s).reduce((n, l) => n + l.length, 0), fltClear = s => Object.values(s).forEach(l => { l.length = 0; });
const inFlt = (s, c, man) => (!s.f.length || s.f.includes(c.f)) && (!s.r.length || s.r.includes(low(c.race))) && (!s.p.length || s.p.includes(man));
const fltName = (k, v) => k === "r" ? raceName(v) : k === "near" ? "Рядом со мной" : v || "Без фракции";
const fltBt = (k, s) => { const n = fltSize(s), b = bt(n ? `Фильтр: ${n}` : "Фильтр", () => { filterOn = k; stack[stack.length - 1].y = $("page").scrollTop; redraw(); }, "chip" + (n ? " on" : "")); b.setAttribute("aria-haspopup", "dialog"); return b; };
const fltChips = s => fltSize(s) ? el("div", { className: "chips" }, ...Object.entries(s).flatMap(([k, l]) => l.map(v => { const b = bt(fltName(k, v) + " ✕", () => { tog(l, v); redraw(); }, "chip on"); b.setAttribute("aria-label", "Убрать: " + fltName(k, v)); return b; }))) : null;
function fltBox(s, count, ...groups) { // окно снизу. groups: [заголовок, ключ, варианты]
  const show = bt("", () => closeFlt(), "wide on"), tell = () => { show.textContent = `Показать: ${count()}`; }; tell();
  const men = () => { // участников много: сначала ник, потом нажать
    const q = textInput("", () => {}), hit = el("div", { className: "chips" }), got = el("div", { className: "chips" }), put = (b, l) => b.replaceChildren(...l);
    const draw = () => { const t = low(q.value.trim()); put(got, s.p.map(n => bt(n + " ✕", () => { tog(s.p, n); draw(); tell(); }, "chip on"))); put(hit, t ? A.people.filter(p => low(p.name).includes(t) && !s.p.includes(p.name)).slice(0, 8).map(p => bt(p.name, () => { s.p.push(p.name); q.value = ""; draw(); tell(); }, "chip")) : []); };
    q.placeholder = "@ник"; q.type = "search"; q.oninput = draw; draw(); return [h3("Участник"), q, hit, got];
  };
  const box = el("div", { className: "drawer" }, el("div", { className: "find" }, el("h2", { textContent: "Фильтр" }), bt("Сбросить", () => { fltClear(s); redraw(); }, "link")), ...groups.filter(g => g && g[2].length).flatMap(([t, k, o]) => [t ? h3(t) : null, picks(o, s[k], tell)]).filter(Boolean), ...A.people ? men() : [], el("div", { className: "stick" }, show));
  box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Фильтр"); return el("div", { className: "shade", onclick: e => { if (e.target === e.currentTarget) closeFlt(); } }, box);
}
function closeFlt() { filterOn = ""; redraw(); }

// ---------- страница фракции ----------
function raceRing(chars, now, pick) { // круг рас и подписи к нему; pick(раса) - нажали на строку
  const race = c => KINDSTAT[low(c.race)] ? low(c.race) : "", all = chars.length, by = [...Object.keys(KINDSTAT), ""].map(r => [r, ...KINDSTAT[r] || NORACE, chars.filter(c => race(c) === r).length]).filter(x => x[3]), on = by.find(x => x[0] === now && x[0]); let at = 0;
  const ring = by.map(([r, , c, n]) => { const p = n / all * 100, s = `<circle cx="60" cy="60" r="48" fill="none" stroke="${c}" stroke-width="17" pathLength="100" stroke-dasharray="${by.length > 1 ? Math.max(p - 1, .5) : 100} 100" stroke-dashoffset="${-at}"${on && r !== now ? " opacity=\".22\"" : ""}/>`; at += p; return s; }).join(""), pic = el("span");
  pic.innerHTML = `<svg viewBox="0 0 120 120" aria-hidden="true"><g transform="rotate(-90 60 60)">${ring}</g><text x="60" y="${on ? 62 : 63}" class="n">${on ? on[3] : all}</text><text x="60" y="79" class="s">${on ? `из ${all}` : plural(all, "персонаж", "персонажа", "персонажей")}</text></svg>`; // чужих слов здесь нет, только числа
  return [by, on, race, el("div", { className: "cast" }, pic.firstChild, el("div", {}, ...by.map(([r, t, c, n]) => { const b = el("button", { onclick: () => pick(on && r === now ? "" : r), disabled: !r }, el("i", { style: "background:" + c }), t, el("b", { textContent: n }), el("em", { textContent: Math.round(n / all * 100) + "%" })); b.setAttribute("aria-pressed", !!on && r === now); return b; })))];
}
const stay = fn => { stack[stack.length - 1].y = $("page").scrollTop; fn(); redraw(); }; // перерисовать, не прыгая наверх
function factionPage(f, r = "") {
  let q = "";
  return () => {
    const who = A.chars.filter(c => c.f === f).sort((a, b) => a.name.localeCompare(b.name)), key_ = facKey(f), title = f || "Без фракции"; if (!who.length) return { title, body: [dim("Здесь пока никого нет.")] };
    const set = v => stay(() => { r = v; }), [by, on, , pic] = raceRing(who, r, set), list = el("div"), find = textInput(q, () => {}); if (!on) r = "";
    const fill = () => { q = find.value; const hit = who.filter(c => (!r || low(c.race) === r) && low(`${c.name} ${c.animal} ${(manOf(c.id) || {}).name || ""}`).includes(low(q.trim()))); list.replaceChildren(...hit.map(c => charLine(c, kindOf(c))), ...hit.length ? [] : [dim("Никого не нашлось")]); };
    find.placeholder = "Имя или @ник"; find.type = "search"; find.oninput = fill; fill();
    const races = by.filter(x => x[0]); return { title, body: [pic, key_ ? bt("О фракции: лор и отношения", () => push(facView(key_)), "wide") : null, find,
      races.length > 1 ? el("div", { className: "chips" }, ...[["", "Все"], ...races].map(([v, t]) => { const b = bt(t, () => set(v), "chip" + (r === v ? " on" : "")); b.setAttribute("aria-pressed", r === v); return b; })) : null, list] };
  };
}

// ---------- подбор сорола ----------
const WANT = [["theme", "Жанры"], ["gender", "Пол персонажа"], ["race", "Раса"], ["f", "Фракция"], ["volume", "Сколько пишет"]], WHAT = { theme: "жанры", gender: "пол", race: "раса", f: "фракция", volume: "объём" };
const SEX = [["ж", "Женский"], ["м", "Мужской"], ["нет", "Без пола"]];
const wantNames = (k, l) => l.map(v => k === "volume" ? (A.volumes.find(x => x[0] === v) || [0, v])[1] : k === "gender" ? (SEX.find(x => x[0] === v) || [0, v])[1] : v).map(t => k === "f" ? t : t.toLowerCase()).join(k === "theme" ? ", " : " или ");
const wantText = w => [["Обязательно", WANT.filter(([k]) => w.must.includes(k))], ["Желательно", WANT.filter(([k]) => w[k].length && !w.must.includes(k))]].filter(x => x[1].length).map(([t, l]) => dim(`${t}: ${l.map(([k]) => wantNames(k, w[k])).join(", ")}`));
async function getFrom(q, b) { // вопрос боту, на который нужен не "готово", а сам ответ
  if (b) { if (b.disabled) return null; b.disabled = true; }
  try { const [code, j] = await ask("", JSON.stringify(q)); if (code === 200) return j; say(j.error || "Не получилось. Попробуй ещё раз", 7000); } catch { say("Бот не отвечает. Проверь интернет и попробуй ещё раз", 7000); } finally { if (b) b.disabled = false; } return null;
}
const findSorol = id => push(A.looks ? lookView(id) : sorolForm({ id })); // прежняя версия бота подбирать не умеет
const openFits = async (id, want, b, asked_) => { const j = await getFrom({ do: "look", id, want }, b); if (!j) return; loadApp(); push(fitView(id, want, j, asked_)); };
function lookView(id) {
  const own = myChars(); id ||= (own.find(c => !seeks(c.id)) || own[0] || {}).id; let choose = false, allF = false, want, n = null, timer, turn = 0;
  const take = () => { const w = ((A.looks || {})[id] || {}).want; want = w ? JSON.parse(JSON.stringify(w)) : { theme: [], gender: [], race: [], f: [], volume: [], must: ["theme"] }; n = null; }; take();
  return () => {
    const c = charBy(id); if (!c) return { title: "Кого ищешь", body: [el("p", { textContent: "Сначала нужен персонаж: сорола ищут для него." }), bt("Создать персонажа", () => newAnketa(), "wide on")] };
    const show = bt(n === null ? "Показать" : `Показать: ${n}`, e => openFits(id, want, e.currentTarget, true), "on");
    const count = () => { clearTimeout(timer); const my = ++turn; timer = setTimeout(async () => { try { const [code, j] = await ask("", JSON.stringify({ do: "look", dry: 1, id, want })); if (my === turn && code === 200) { n = j.n; show.textContent = `Показать: ${n}`; } } catch { /* число необязательно */ } }, 600); }; // не на каждое нажатие
    if (n === null) count();
    const opts = { theme: A.themes.map(t => [t, t]), gender: SEX, race: Object.keys(KINDSTAT).map(r => [r, r[0].toUpperCase() + r.slice(1)]), volume: A.volumes, f: A.factions.map(f => [f, A.chars.filter(x => x.f === f).length, f]).sort((a, b) => b[1] - a[1]).map(x => [x[0], x[2]]) };
    const less = opts.f.filter(([f], i) => allF || i < 3 || want.f.includes(f)), hid = opts.f.length - less.length;
    const group = ([k, t]) => {
      const sw = el("button", { className: "must", onclick: () => { tog(want.must, k); paintSw(); count(); } }, el("span", { textContent: "обязательно" }), el("span", { textContent: "желательно" })), chips = picks(k === "f" ? less : opts[k], want[k], count);
      const paintSw = () => { const on = want.must.includes(k); sw.classList.toggle("on", on); chips.classList.toggle("soft", !on); sw.setAttribute("aria-pressed", on); }; sw.setAttribute("aria-label", t + ": обязательно"); paintSw();
      if (k === "f" && hid > 0) chips.append(bt(`ещё ${hid}`, () => stay(() => { allF = true; }), "chip")); return [el("div", { className: "askh" }, h3(t), sw), chips];
    };
    return { title: "Кого ищешь", body: [h3("Твой персонаж"), choose ? radio("seek", own.map(x => [x.id, withAva(x)]), id, v => { id = v; choose = false; take(); redraw(); }) : line(ava(c), c.name, [kindOf(c), c.f].filter(Boolean).join(", "), own.length > 1 ? el("em", { textContent: "сменить" }) : null, own.length > 1 ? () => { choose = true; redraw(); } : null),
      ...WANT.flatMap(group), dim("Можно выбрать несколько. Ничего не выбрал - значит неважно.")], foot: [bt("Отмена", back), show] };
  };
}
function fitView(id, want, got, asked_) { // asked_ - пришли со страницы вопросов, она под этой
  return () => {
    const c = charBy(id), req = seeks(id), rows = got.list.filter(x => charBy(x.id)), now = rows.filter(x => x.r), free = rows.filter(x => !x.r); if (!c) return { title: "Кто подходит", body: [dim("Этого персонажа уже нет.")] };
    const card = x => {
      const o = charBy(x.id), man = manOf(x.id), r = x.r && A.sorol.find(y => y.id === x.r), same = x.yes.map(k => k === "theme" && r ? r.themes.filter(t => want.theme.includes(t)).join(", ").toLowerCase() || WHAT[k] : WHAT[k]);
      return el("div", { className: "card" }, charLine(o, [kindOf(o), o.f].filter(Boolean).join(", ") + (x.r ? "" : x.idle === null ? ", ещё не писал" : `, молчит ${x.idle} ${plural(x.idle, "день", "дня", "дней")}`), x.r ? tagged("ищет сорола") : more()),
        r && r.note ? el("p", { textContent: r.note }) : null, same.length ? el("p", { className: "yes", textContent: "Совпало: " + same.join(", ") }) : null, x.no.length ? dim("Не совпало: " + x.no.map(k => WHAT[k]).join(", ")) : null, x.dunno.length ? el("p", { className: "dunno", textContent: `Неизвестно: ${x.dunno.map(k => WHAT[k]).join(", ")}` }) : null,
        el("div", { className: "two" }, bt("Не подходит", async e => { if (await act({ do: "nope", id, with: x.id }, e.currentTarget)) stay(() => { got.list = got.list.filter(y => y !== x); got.hid++; }); }), x.did ? Object.assign(bt("Предложено", () => {}), { disabled: true }) : man ? bt("Предложить", () => push(offerView(man.id, x.id, id, () => { x.did = true; })), "on") : null));
    };
    return { title: rows.length ? `Подходят: ${rows.length}` : "Пока никого", body: [dim(`Для кого: ${c.name}`), ...wantText(want), bt("Изменить, кого ищу", () => asked_ ? back() : push(lookView(id)), "wide"),
      now.length ? [h3("Ищут сорола сейчас"), ...now.map(card)] : null, free.length ? [h3("Вероятно свободны"), dim("Давно без постов, и их никто не ждёт. Точно знает только хозяин."), ...free.map(card)] : null,
      rows.length ? null : el("p", { textContent: req ? "Как только появится подходящий, бот напишет в личку." : "Подай заявку, и найдут тебя. А бот ещё неделю поищет сам и напишет, если кто-то появится." }),
      got.hid ? bt(`Вернуть тех, кого убрал: ${got.hid}`, async e => { const j = await getFrom({ do: "look", id, want, back: 1 }, e.currentTarget); if (j) { got = j; redraw(); } }, "wide") : null],
    foot: req ? null : [bt(rows.length ? "Никто не подошёл, подать заявку" : "Подать заявку", () => push(sorolForm({ id, themes: want.theme })), "on")] };
  };
}
function mySearch() { // вкладка "Мои заявки"
  const own = myChars(), reqs = A.sorol.filter(r => r.my), looks = A.looks || {}, quiet = own.filter(c => looks[c.id] && !seeks(c.id)), idle = own.filter(c => c.id in (A.free || {}) && !looks[c.id]);
  return [bt("Новая заявка", () => findSorol(), "wide on"), ...reqs.map(sorolCard), reqs.length ? null : dim("Заявок сейчас нет."),
    quiet.length ? [h3("Ищу без заявки"), dim("Неделю смотрю новые заявки и напишу, если кто-то подойдёт."), ...quiet.map(c => line(ava(c), c.name, c.f, tagged(looks[c.id].n ? `новых: ${looks[c.id].n}` : "открыть"), e => openFits(c.id, looks[c.id].want, e.currentTarget)))] : null,
    idle.length ? [h3("Без сцены больше 2 недель"), ...idle.map(c => line(ava(c), c.name, [c.f, A.free[c.id] === null ? "ещё не писал" : `молчит ${A.free[c.id]} ${plural(A.free[c.id], "день", "дня", "дней")}`].filter(Boolean).join(", "), tagged("найти"), () => findSorol(c.id)))] : null];
}
