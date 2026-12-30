"use strict";
// Помощник: первый вход, "Что нового", кнопка "?". Что человек уже видел, помнит только его устройство.
const HELPED = "ew-help", NEWS_ID = "2026-12-30-3"; // вышло новое - поменять номер и список news()
const helped = () => { try { return JSON.parse(localStorage.getItem(HELPED)) || {}; } catch { return {}; } };
function markHelp(v) { try { localStorage.setItem(HELPED, JSON.stringify({ ...helped(), ...v })); return true; } catch { return false; } } // нет хранилища - сами не лезем: надоест каждый раз
let helpTab = ""; // на какой вкладке открыта подсказка

const news = () => [
  A.looks && ["Подбор сорола", "ответь, кого ищешь, и бот покажет, кто подходит", () => { sorTab = "f"; openTab("sorol"); }],
  A.people && ["Фильтры", "можно выбрать сразу несколько фракций, рас и участников", () => { folkTab = "c"; openTab("people"); }],
  A.people && ["Страница фракции", "\"Люди\", \"Статистика\", нажми на фракцию", () => { folkTab = "s"; openTab("people"); }],
  A.people && ["\"Я\" стало проще", "аватарка, карточка и оформление теперь в \"Настройках\"", () => openTab("me")],
  D.items.some(plantOf) && ["Станции, поля и заводы", "нажми на значок: чьё это и работает ли", () => { close(); map.easeTo({ center: [10, 50], zoom: 4 }); hint("Нажми на любой значок. Нефть, руда и заводы включаются в ☰"); }],
].filter(Boolean);
const helpLine = ([t, sub, fn]) => line(null, t, sub, more(), fn);
const newsSheet = () => sheet(el("h2", { textContent: "Что нового" }), ...news().map(helpLine), el("div", { className: "two" }, bt("Понятно", close, "on")), dim("Остальное - по кнопке \"?\" справа."));
function greet(fresh) { // зовём один раз, когда человек видит карту и ничего на ней не открыл
  if (!A || editing || tab !== "map" || !$("sheet").hidden || location.hash.includes("p=")) return; const h = helped();
  if (fresh && !h.tour) { if (!markHelp({ tour: 1, news: NEWS_ID })) return; hint(""); sheet(el("h2", { textContent: "Ты здесь впервые?" }), el("p", { textContent: "Покажу за минуту, что это за мир и как он устроен." }), el("div", { className: "two" }, bt("Закрыть", close), bt("Показать", () => tour(0), "on")), dim("Потом найдёшь это по кнопке \"?\" справа.")); }
  else if (mine() && A.looks && h.news !== NEWS_ID && news().length && markHelp({ news: NEWS_ID })) newsSheet();
}

const tipCard = (t, text, b, fn) => el("div", { className: "card edge", style: "--c:var(--hot)" }, el("b", { textContent: t }), el("p", { textContent: text }), b ? el("div", { className: "two" }, bt(b, fn, "on")) : null);
const TOPICS = { // название, коротко, шаги
  char: ["Создать персонажа", "анкета, проверка, канал", () => [
    tipCard("1. Выбери фракцию", "Кто они, где их земли и с кем они враждуют.", "Открыть фракции", () => { worldSeg = "f"; openTab("world"); }),
    tipCard("2. Заполни анкету", "Пять коротких страниц. Не успеешь - черновик останется на этом устройстве. Арты можно добавить сразу.", "Создать персонажа", () => newAnketa()),
    tipCard("3. Дождись проверки", "Ответ придёт в личку от бота. Потом анкета появится в канале и в списке персонажей.")]],
  post: ["Написать первый пост", "#имя, текст, @кому", () => [
    tipCard("Как выглядит пост", "В начале #имя персонажа, потом текст, в конце @ник того, кому пишешь."),
    tipCard("Просто показать", "Поставь ник в скобки, (@ник): человек увидит пост, но отвечать не обязан."),
    tipCard("Не по роли", "Начни с // или возьми всё сообщение в скобки. Постом это не считается."),
    tipCard("Кто ждёт твоего ответа", "Это видно на вкладке \"Я\".", "Открыть \"Я\"", () => openTab("me"))]],
  sorol: ["Найти сорола", "ответить на заявку или предложить самому", () => [
    el("p", { textContent: "Сорол - тот, с кем ты пишешь сцену." }),
    A.looks ? tipCard("Подобрать", "Выбери жанры, пол, расу, фракцию. Бот покажет тех, кто ищет, и тех, кто вероятно свободен. Никто не подошёл - подай заявку, а бот напишет, когда кто-то появится.", "Подобрать сорола", () => findSorol()) : null,
    tipCard("Ответить на заявку", "Во вкладке \"Соролы\" висят заявки тех, кто ищет. Нажми \"Откликнуться\", и автор узнает о тебе.", "Открыть соролы", () => { sorTab = "f"; openTab("sorol"); }),
    A.people ? tipCard("Предложить самому", "Во вкладке \"Люди\" выбери участника или персонажа и нажми \"Предложить сорол\".", "Открыть людей", () => openTab("people")) : null,
    tipCard("Подать свою заявку", "Она появится на доске, и найдут тебя.", "Мои заявки", () => { sorTab = "m"; openTab("sorol"); })]],
  place: ["Поставить себя на карту", "чтобы видели, где ты", () => [
    tipCard("Из своего персонажа", "Открой его, нажми \"Поставить на карту\" и выбери место.", "Открыть \"Я\"", () => openTab("me")),
    tipCard("Прямо с карты", "Нажми на место, а потом \"📌 Мой персонаж здесь\".", "Открыть карту", () => openTab("map")),
    dim("Метку видят только участники ролки.")]],
  way: ["Проложить путь", "две точки, и карта посчитает", () => [
    tipCard("1. Откуда", "Нажми на место и выбери \"🧭 Отсюда\"."), tipCard("2. Куда", "Нажми на второе место, и путь построится сам."),
    tipCard("3. На чём", "Выбери, как добираться. Сверху будет написано, что опасно в пути.", "Открыть карту", () => openTab("map"))]],
};
const topicView = k => () => ({ title: TOPICS[k][0], body: TOPICS[k][2]() });
const topicLines = () => (mine() ? Object.keys(TOPICS) : ["way"]).map(k => helpLine([TOPICS[k][0], TOPICS[k][1], () => push(topicView(k))]));
function helpSheet() {
  close(); sheet(el("h2", { textContent: "Помощник" }), helpLine(["Экскурсия по миру", `${STEPS.length} шагов, около минуты`, () => tour(0)]), mine() && news().length ? helpLine(["Что нового", news().map(n => n[0]).join(", "), newsSheet]) : null,
    el("h3", { textContent: "Как сделать" }), ...topicLines(), mine() ? null : helpLine(["Вступить в ролку", "где правила и с чего начать", () => openTab("join")]));
}
$("bHelp").onclick = helpSheet;

const TABHELP = { // зачем вкладка и куда ведёт "Подробнее"
  sorol: ["Здесь ищут, с кем писать. Подбери сорола, откликнись на заявку или подай свою.", () => push(topicView("sorol"))],
  people: ["Все персонажи, участники и статистика ролки. Открой любого: анкета, арты, чей это персонаж. Отсюда же можно предложить сорол.", () => push(topicView("sorol"))],
  chars: ["Все персонажи ролки. Нажми на любого, чтобы прочитать анкету."],
  world: ["Кто с кем враждует, что случилось с миром и какие были ивенты.", () => toMap(() => tour(0))],
  me: ["Твой кабинет: персонажи, посты, рест и кто ждёт твоего ответа.", () => push(topicView("char"))],
};
function tabHelp() { // [кнопка "?" в заголовок, подсказка под ним]
  if (stack.length !== 1 || fromMap || !TABHELP[tab]) return [];
  const [text, more_] = TABHELP[tab], b = bt("?", () => { helpTab = helpTab === tab ? "" : tab; stack[0].y = 0; redraw(); }, "ask"); b.setAttribute("aria-label", "Зачем эта вкладка"); b.setAttribute("aria-expanded", helpTab === tab);
  return [b, helpTab === tab ? el("div", { className: "card edge", style: "--c:var(--hot)" }, el("b", { textContent: "Зачем эта вкладка" }), el("p", { textContent: text }), el("div", { className: "two" }, more_ ? bt("Подробнее", more_) : null, bt("Понятно", () => { helpTab = ""; redraw(); }, "on"))) : null];
}
function firstVisit(k) { const seen = helped().tabs || []; helpTab = TABHELP[k] && !seen.includes(k) && markHelp({ tabs: [...seen, k] }) ? k : ""; }
