"use strict";
// Анкета: новый персонаж и правка. Поля и их порядок даёт бот, проверяет тоже он. Черновик лежит в телефоне
const FORM = [["Фото"], ["Главное", "Имя", "Фамилия", "Фракция", "Раса", "Вид", "Пол"], ["Тело", "Возраст", "Рост", "Вес", "Аллергии", "Заболевания", "Мутации"], ["Вещи", "Одежда", "Снаряжение", "Роль во фракции", "Звание", "Вооружение"],
  ["Характер", "Внешний вид", "Характер", "Увлечения", "Отличия и опознавательные данные", "Краткая предыстория"], ["Проверка"]];
const TIPS = { "Вид": "кто: волк, лиса, кот", "Возраст": "сколько лет", "Рост": "в сантиметрах", "Вес": "в килограммах", "Аллергии": "если нет, напиши: нет", "Заболевания": "если нет, напиши: нет", "Мутации": "если нет, напиши: нет", "Одежда": "что носит каждый день", "Снаряжение": "что с собой", "Роль во фракции": "чем занимается",
  "Звание": "если служит, иначе оставь пустым", "Вооружение": "чем вооружён", "Внешний вид": "можно просто указать арт", "Характер": "какой он", "Увлечения": "чем занят, когда не воюет", "Отличия и опознавательные данные": "шрамы, татуировки, жетон", "Краткая предыстория": "что было до этого дня", "Имя": "как зовут", "Фамилия": "если нет, напиши: нет" };
const NEW = "ew-ank-new", MOST = 20, MB = 20; // MB - предел одного файла
let F = null; // {key, id, name, was, wasPics, fields, pics, step, rid, word, to}
const readDraft = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const saveDraft = () => { if (F) try { localStorage.setItem(F.key, JSON.stringify({ ...F, pics: F.pics.map(({ url, ...x }) => x) })); } catch { /* нет места */ } };
const dropDraft = () => { try { localStorage.removeItem(F.key); } catch { /* нет хранилища */ } F = null; };
const draftName = () => { const d = readDraft(NEW); return d ? d.fields["Имя"] || "без имени" : ""; };
function newAnketa({ f, rid, word, to } = {}) {
  if (!A.me.nick) return say("Сначала поставь себе @ник в настройках Telegram: по нему бот узнаёт, чей это персонаж", 8000);
  F = readDraft(NEW) || { key: NEW, id: 0, name: "", was: {}, wasPics: [], fields: {}, pics: [], step: 0 };
  if (f) { const n = A.factions.find(x => facKey(x) === f); if (n) F.fields["Фракция"] = n; const race = { beast: "зверолюд", mut: "мутант" }[f]; if (race) { F.fields["Раса"] = race; if (!n) F.fields["Фракция"] = A.factions.find(x => /^нейтрал/i.test(x)) || ""; } } if (rid) Object.assign(F, { rid, word, to }); saveDraft(); push(formView);
}
async function editAnketa(id) {
  if (A.wait.includes(id)) return say("Прошлая правка этой анкеты ещё ждёт админов");
  let p; say("Открываю анкету..."); try { p = await loadChar(id, true); if (p.more) { const [code, j] = await ask(`/char?id=${id}&more=1`); if (code === 200) pages.set(id, p = j); } } catch { return say("Анкета не загрузилась. Проверь интернет"); }
  if (!Object.keys(p.fields).length) return say(p.text ? "Бот не узнал поля этой анкеты. Поправь её прямо в канале" : "Бот не нашёл пост этой анкеты в канале", 7000); if (p.more) return say("Не нашёл фото этой анкеты в канале. Попробуй чуть позже", 7000);
  const key = "ew-ank-" + id, d = readDraft(key); say(""); F = d && same(d.was, p.fields) && same(d.wasPics, p.pics) ? d : { key, id, name: charBy(id).name, was: p.fields, wasPics: p.pics, fields: { ...p.fields }, pics: [...p.pics], step: 0 }; push(formView);
}
const needs = k => !(A.fields.find(x => x[0] === k) || [, true])[1] || k === "Вид" && isBeast(), isBeast = () => /^зверол/.test(low(F.fields["Раса"])), isMut = () => /^мутант/.test(low(F.fields["Раса"])); // "Вид" нужен только зверолюду
const lacks = () => A.fields.map(x => x[0]).filter(k => k !== "Юз" && needs(k) && !(F.fields[k] || "").trim());
const step = n => { F.step = Math.max(0, Math.min(FORM.length - 1, n)); saveDraft(); stack[stack.length - 1].y = 0; redraw(); };
function formView() {
  if (!F) return { title: "Анкета", body: [dim("Анкета отправлена.")] };
  const [name, ...keys] = FORM[F.step], last = F.step === FORM.length - 1, lack = lacks();
  const tabs = el("div", { className: "ftabs" }, ...FORM.map(([t, ...ks], i) => { const b = bt(t, () => step(i)); if (i === F.step) b.setAttribute("aria-current", "step"); if (i && !last && i < F.step && ks.some(k => lack.includes(k)) || last && ks.some(k => lack.includes(k))) b.classList.add("lack"); return b; }));
  const body = el("div", { className: "form" }, ...(F.step === 0 ? photoStep() : last ? checkStep(lack) : [...keys.filter(k => k !== "Вид" || isBeast()).map(formField), F.step === 4 ? el("div", { className: "field off" }, el("em", { textContent: "Юз" }), el("p", { textContent: "бот поставит сам" })) : null, dim(F.step === 1 ? "Черновик сохраняется сам. Можно закрыть и дописать потом." : "Пустое необязательное поле в анкету не попадёт.")]).filter(Boolean));
  let a = null; body.ontouchstart = e => { a = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }; // листаем пальцем
  body.ontouchend = e => { if (!a) return; const dx = e.changedTouches[0].clientX - a[0], dy = Math.abs(e.changedTouches[0].clientY - a[1]); if (Math.abs(dx) > 90 && dy < 45 && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) step(F.step + (dx < 0 ? 1 : -1)); };
  const send = last && bt(!F.id ? "Отправить на проверку" : A.can ? "Сохранить" : "Отправить админам", sendForm, "on"); if (send) send.disabled = !F.id && lack.length > 0 || !!F.id && !changes().length;
  return { title: F.id ? "Изменить: " + F.name : "Новый персонаж", body: [F.to ? dim(`Отклик на заявку "${F.to}" уйдёт сам, когда анкету примут.`) : null, tabs, body], foot: [bt(F.step ? "Назад" : "Отмена", () => F.step ? step(F.step - 1) : back()), send || bt("Дальше", () => step(F.step + 1), "on")] };
}
function formField(k) {
  const v = F.fields[k] || "", must = needs(k), set = x => { F.fields[k] = x; saveDraft(); }, list = { "Фракция": A.factions, "Пол": ["мужской", "женский", ...isMut() ? ["без пола"] : []], "Раса": ["человек", "зверолюд", "мутант"] }[k]; let i;
  if (list) { const all = v && !list.includes(v) ? [v, ...list] : list; i = el("select", { onchange: () => { set(i.value); if (k === "Раса") { if (!isMut() && F.fields["Пол"] === "без пола") F.fields["Пол"] = "", saveDraft(); stack[stack.length - 1].y = $("page").scrollTop; redraw(); } } }, el("option", { value: "", textContent: "выбрать" }), ...all.map(x => el("option", { value: x, textContent: x }))); i.value = v; }
  else { i = el("textarea", { rows: k === "Краткая предыстория" ? 3 : 1, maxLength: 4000, value: v, placeholder: TIPS[k] || "" }); const grow = () => { i.style.height = "auto"; i.style.height = i.scrollHeight + "px"; }; i.oninput = () => { set(i.value); grow(); }; requestAnimationFrame(grow); }
  return el("label", { className: "field" }, el("em", { textContent: k }), must ? null : el("span", { className: "opt", textContent: "необязательно" }), i);
}

// ---------- фото ----------
let picked = -1;
function photoStep() {
  const at = F.pics.findIndex(x => x.t === "photo"), c = F.id && charBy(F.id), face = c && c.ava ? F.pics.findIndex(x => x.v === c.ava.v) : at;
  const tiles = F.pics.map((x, i) => { const b = thumb(x, () => { picked = picked === i ? -1 : i; keepY(); }); b.classList.toggle("on", i === picked); if (i === (face < 0 ? at : face)) b.append(el("span", { className: "play", textContent: "аватар" })); b.setAttribute("aria-label", `Фото ${i + 1}, что с ним сделать`); return b; });
  const add = el("button", { className: "art add", onclick: () => choose(-1) }, svg("M12 5v14M5 12h14", 26), el("span", { textContent: `до ${MB} МБ` })); add.setAttribute("aria-label", `Добавить фото или видео, до ${MB} МБ`);
  const x = F.pics[picked], move = d => { const [y] = F.pics.splice(picked, 1); F.pics.splice(picked += d, 0, y); saveDraft(); keepY(); };
  return [h3(`Фото и видео: ${F.pics.length}`), el("div", { className: "arts wrap" }, ...tiles, F.pics.length < MOST ? add : null), dim(F.pics.length ? "Нажми на фото или видео, чтобы заменить, передвинуть или убрать." : "Добавь арты персонажа, фото или видео. Можно и без них."),
    x ? el("div", { className: "card acts" }, dim(`${x.t === "photo" ? "Фото" : "Видео"} ${picked + 1}`), bt("Посмотреть целиком", () => viewPics(F.pics, picked)), bt("Заменить на другое", () => choose(picked)), F.id && x.t === "photo" && F.wasPics.some(y => y.v === x.v) && A.mine.includes(F.id) ? bt(picked === face ? "Подвинуть аватар" : "Сделать аватаром", () => push(avaView(F.id, x.v))) : null,
      picked ? bt("Передвинуть левее", () => move(-1)) : null, picked < F.pics.length - 1 ? bt("Передвинуть правее", () => move(1)) : null, bt("Убрать", () => { F.pics.splice(picked, 1); picked = -1; saveDraft(); keepY(); }, "bad")) : null];
}
const keepY = () => { stack[stack.length - 1].y = $("page").scrollTop; redraw(); };
async function shrink(file) { // телефон ужимает сам: быстрее уйдёт и не займёт память бота
  const url = URL.createObjectURL(file), im = new Image(); im.src = url; try { await im.decode(); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  const k = Math.min(1, 1920 / Math.max(im.naturalWidth, im.naturalHeight)), c = el("canvas", { width: Math.max(1, Math.round(im.naturalWidth * k)), height: Math.max(1, Math.round(im.naturalHeight * k)) }), g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); const b = await new Promise(r => c.toBlob(r, "image/jpeg", .88)); if (!b) throw Error("картинка"); c.width = c.height = 0; return b;
}
function choose(at) { // at - какое заменить, -1 - добавить
  const f = el("input", { type: "file", accept: "image/*,video/mp4,video/quicktime", multiple: at < 0 }), form = F;
  f.onchange = async () => {
    const files = [...f.files].slice(0, at < 0 ? MOST - form.pics.length : 1); let n = 0, bad = ""; if (!files.length) return;
    if (!await letWrite()) return say("Файл идёт через личку с ботом. Нажми ещё раз и разреши ему писать", 7000);
    for (const file of files) { // по одному: так и связи, и памяти телефона легче
      const film = /^video/.test(file.type) || /\.(mp4|m4v|mov)$/i.test(file.name), what = film ? "видео" : "фото"; n++;
      if (file.size > MB * 1048576) { bad = `${film ? "Видео" : "Фото"} больше ${MB} МБ не взял. Выбери поменьше`; continue; }
      say(`Загружаю ${what}${files.length > 1 ? `, ${n} из ${files.length}` : ""}...${film ? " Это может занять пару минут" : ""}`, 300000);
      try { const b = film ? file : await shrink(file), [code, j] = await ask("/photo", b, film ? "video/mp4" : "image/jpeg"); if (code !== 200) { bad = j.error || `Не загрузилось ${what}`; break; } const x = { ...j, url: URL.createObjectURL(b) }; at < 0 ? form.pics.push(x) : form.pics.splice(at, 1, x); if (F === form) saveDraft(); } catch { bad = `Не загрузилось ${what}. Проверь интернет или выбери другое`; }
    }
    say(bad || "Готово", bad ? 7000 : 1500); if (F === form && tab !== "map" && F.step === 0) keepY();
  };
  f.click();
}

// ---------- проверка ----------
const picsKey = l => l.map(x => x.v).join();
function changes() { // [[поле, было, стало]]
  const out = A.fields.map(x => x[0]).filter(k => k !== "Юз" && (k !== "Вид" || isBeast() || F.was[k])).map(k => [k, (F.was[k] || "").trim(), (F.fields[k] || "").trim()]).filter(([, a, b]) => a !== b); if (picsKey(F.pics) !== picsKey(F.wasPics)) out.push(["Фото", "", ""]); return out;
}
function checkStep(lack) {
  const l = changes(), out = [];
  if (lack.length) out.push(el("div", { className: "note" }, (F.id ? "В анкете пусто, но отправить можно: " : "Осталось заполнить: ") + lack.join(", ")), ...F.id ? [] : [bt("Заполнить", () => step(FORM.findIndex(([, ...ks]) => ks.includes(lack[0]))), "wide")]);
  out.push(h3(F.id ? `Что поменялось: ${l.length}` : "Так выглядит анкета")); if (F.id && !l.length) out.push(dim("Пока ничего."));
  for (const [k, a, b] of l) out.push(el("div", { className: "field" }, el("em", { textContent: k }), k === "Фото" ? el("div", { className: "arts" }, ...F.pics.map((x, i) => thumb(x, () => viewPics(F.pics, i))), F.pics.length ? null : dim("без фото")) : null, F.id && a ? el("p", { className: "del", textContent: a }) : null, b ? el("p", { className: F.id ? "ins" : "", textContent: b }) : k !== "Фото" && a ? dim("убрано") : null));
  if (l.length) out.push(note(F.id ? A.can ? "Анкета в канале поменяется сразу." : "Изменения проверит админ, бот пришлёт ответ. Пока ждёшь, видна старая анкета." : "Анкету проверят, и бот пришлёт ответ в личку. Потом она появится в канале.")); return out;
}
async function sendForm(e) {
  const b = e.currentTarget, form = F, q = { do: "anketa", fields: { ...form.fields } }; if (!isBeast() && !form.was["Вид"]) q.fields["Вид"] = "";
  const pics = form.pics.map(({ t, i, v, m }) => ({ t, i, v, ...m && { m } })); if (form.id) { q.id = form.id; if (picsKey(form.pics) !== picsKey(form.wasPics)) q.pics = pics; } else { q.pics = pics; if (form.rid) Object.assign(q, { rid: form.rid, word: form.word }); }
  b.textContent = "Отправляю..."; const ok = await act(q, b, "Ответ не дошёл. Загляни в личку с ботом, прежде чем отправлять ещё раз"); if (!ok) { b.textContent = "Попробовать ещё раз"; return; }
  if (form.id) pages.delete(form.id); if (F === form) dropDraft(); if (stack[stack.length - 1].view === formView) { stack.pop(); if (!stack.length) return openTab("me"); redraw(); }
}
