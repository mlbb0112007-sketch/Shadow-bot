const TelegramBot = require("node-telegram-bot-api");

const TOKEN = "7908507869:AAF_KCUFKcJOHwCupefnGV95c6tPCm66dk4";

const bot = new TelegramBot(TOKEN, { polling: true });

const ROLES = {
  observer: { name: "👁️ Наблюдатель", team: "shadow", desc: "Каждую ночь выбираешь кого устранить. Ты лидер Теней.", night: true },
  fog: { name: "🌫️ Туман", team: "shadow", desc: "Каждую ночь блокируешь голос одного игрока.", night: true },
  mirror: { name: "🪞 Зеркало", team: "shadow", desc: "Один раз копируешь способность горожанина. Действуешь один.", night: true, once: true },
  whisperer: { name: "🐍 Шептун", team: "shadow", desc: "Каждую ночь выбираешь игрока — завтра он обязан защищать того кого ты назначишь.", night: true },
  chronist: { name: "⏳ Хронист", team: "shadow", desc: "Один раз отменяешь дневное голосование.", night: false, once: true },
  clown: { name: "🎪 Клоун", team: "shadow", desc: "Твоя цель — чтобы тебя устранили голосованием. Тогда ты победишь один!", night: false, special: true },
  tracker: { name: "🔍 Следопыт", team: "city", desc: "Каждую ночь проверяешь одного игрока — Тень или нет.", night: true },
  guard: { name: "🛡️ Страж", team: "city", desc: "Каждую ночь защищаешь одного игрока от устранения.", night: true },
  herald: { name: "📣 Глашатай", team: "city", desc: "Один раз объявляешь экстренное голосование по любому игроку.", night: false, once: true },
  sleeper: { name: "💤 Сонник", team: "city", desc: "Если тебя убивают ночью — ты засыпаешь вместо смерти. Один раз.", night: false, once: true },
  spark: { name: "⚡ Искра", team: "city", desc: "Если тебя убивают ночью — поджигаешь случайного игрока, он пропускает раунд.", night: false },
  hunter: { name: "🎯 Охотник", team: "city", desc: "Один раз указываешь на игрока. Тень — он выбывает. Горожанин — выбываешь сам.", night: false, once: true },
  wanderer: { name: "🌙 Лунатик", team: "city", desc: "Ночью идёшь к случайному игроку. Если Тени атаковали его — гибнешь вместо него.", night: false, passive: true },
  memkeeper: { name: "🔒 Хранитель", team: "city", desc: "Узнаёшь роль каждого погибшего. Один раз можешь раскрыть роль мёртвого.", night: false, once: true },
  confuser: { name: "🌀 Путаник", team: "city", desc: "Каждую ночь меняешь роли двух игроков. Они не знают!", night: true },
};

const COMPOSITIONS = {
  6:  { shadows: ["observer","fog"],                              city: ["tracker","guard","sleeper","spark"] },
  7:  { shadows: ["observer","fog"],                              city: ["tracker","guard","sleeper","spark","hunter"] },
  8:  { shadows: ["observer","fog","mirror"],                     city: ["tracker","guard","sleeper","spark","hunter","wanderer"] },
  9:  { shadows: ["observer","fog","mirror"],                     city: ["tracker","guard","sleeper","spark","hunter","wanderer","herald"] },
  10: { shadows: ["observer","fog","mirror","whisperer"],         city: ["tracker","guard","sleeper","spark","hunter","wanderer","herald","confuser"] },
  11: { shadows: ["observer","fog","mirror","whisperer"],         city: ["tracker","guard","sleeper","spark","hunter","wanderer","herald","confuser","memkeeper"] },
  12: { shadows: ["observer","fog","mirror","whisperer","chronist","clown"], city: ["tracker","guard","sleeper","spark","hunter","wanderer","herald","confuser","memkeeper","actor"] },
};

const games = {};

function newGame(chatId) {
  return { chatId, phase: "lobby", players: {}, round: 0, nightActions: {}, nightTarget: null, guardTarget: null, lastGuard: null, blocked: [], deadRoles: [], memkeeper: null, voteMsg: null, nightTimeout: null, dayTimeout: null, pendingNight: new Set(), votes: {}, voteCount: {} };
}

function getGame(chatId) { return games[chatId]; }
function alivePlayers(game) { return Object.entries(game.players).filter(([,p]) => p.alive); }
function aliveList(game) { return alivePlayers(game).map(([,p], i) => `${i+1}. ${p.name}`).join("\n"); }
function shadowsAlive(game) { return alivePlayers(game).filter(([,p]) => ROLES[p.role]?.team === "shadow" && p.role !== "clown"); }
function cityAlive(game) { return alivePlayers(game).filter(([,p]) => ROLES[p.role]?.team === "city"); }

function checkWin(game) {
  const shadows = shadowsAlive(game).length;
  const city = cityAlive(game).length;
  if (shadows === 0) return "city";
  if (shadows >= city) return "shadow";
  return null;
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function playerButtons(game, excludeId = null) {
  return alivePlayers(game).filter(([id]) => id != excludeId).map(([id, p]) => [{ text: p.name, callback_data: `target_${id}` }]);
}

async function send(chatId, text, opts = {}) {
  try { return await bot.sendMessage(chatId, text, { parse_mode: "Markdown", ...opts }); } catch(e) { console.error("send:", e.message); }
}
async function dm(userId, text, opts = {}) {
  try { return await bot.sendMessage(userId, text, { parse_mode: "Markdown", ...opts }); } catch(e) { console.error("dm:", e.message); }
}

bot.onText(/\/start/, (msg) => {
  if (msg.chat.type === "private") send(msg.chat.id, `👋 Привет! Я бот для игры *Город Теней* 🌆\n\nИди в группу и используй /newgame чтобы начать!`);
});

bot.onText(/\/help/, (msg) => {
  send(msg.chat.id, `🌆 *ГОРОД ТЕНЕЙ*\n\n/newgame — новая игра\n/endgame — завершить\n/players — список игроков\n/roles — все роли\n/vote — начать голосование`);
});

bot.onText(/\/roles/, (msg) => {
  let text = `🃏 *Роли:*\n\n🕳️ *ТЕНИ:*\n`;
  for (const r of Object.values(ROLES)) { if (r.team === "shadow") text += `${r.name} — ${r.desc}\n\n`; }
  text += `☀️ *ГОРОД:*\n`;
  for (const r of Object.values(ROLES)) { if (r.team === "city") text += `${r.name} — ${r.desc}\n\n`; }
  send(msg.chat.id, text);
});

bot.onText(/\/players/, (msg) => {
  const game = getGame(msg.chat.id);
  if (!game) return send(msg.chat.id, "Нет игры.");
  const list = Object.values(game.players).map((p,i) => `${i+1}. ${p.name}`).join("\n");
  send(msg.chat.id, `👥 *Игроки (${Object.keys(game.players).length}):*\n${list}`);
});

bot.onText(/\/newgame/, async (msg) => {
  const chatId = msg.chat.id;
  if (msg.chat.type === "private") return send(chatId, "⚠️ Только в группе!");
  if (games[chatId]?.phase !== "ended" && games[chatId]) return send(chatId, "⚠️ Игра уже идёт! /endgame чтобы завершить.");
  games[chatId] = newGame(chatId);
  send(chatId, `🌆 *ГОРОД ТЕНЕЙ* — новая игра!\n\n⚠️ Сначала напишите боту /start в личку!\nПотом нажмите *Войти в игру*.\n\nНужно минимум *6 игроков*.`,
    { reply_markup: { inline_keyboard: [[{ text: "✋ Войти в игру", callback_data: "join" }],[{ text: "🚀 Начать игру", callback_data: "startgame" }]] }});
});

bot.onText(/\/endgame/, (msg) => {
  if (games[msg.chat.id]) { delete games[msg.chat.id]; send(msg.chat.id, "🛑 Игра завершена."); }
  else send(msg.chat.id, "Нет активной игры.");
});

bot.onText(/\/vote/, (msg) => {
  const game = getGame(msg.chat.id);
  if (!game || game.phase !== "day") return send(msg.chat.id, "Сейчас не день!");
  clearTimeout(game.dayTimeout);
  startVote(game);
});

bot.on("callback_query", async (query) => {
  const userId = String(query.from.id);
  const chatId = query.message.chat.id;
  const data = query.data;

  if (data === "join") {
    const game = getGame(chatId);
    if (!game || game.phase !== "lobby") return bot.answerCallbackQuery(query.id, { text: "Лобби закрыто!" });
    if (game.players[userId]) return bot.answerCallbackQuery(query.id, { text: "Ты уже в игре!" });
    const name = query.from.first_name + (query.from.last_name ? " " + query.from.last_name : "");
    game.players[userId] = { name, role: null, alive: true, blocked: false, skipped: false, usedOnce: false, skipRounds: 0 };
    bot.answerCallbackQuery(query.id, { text: "✅ Ты в игре!" });
    send(chatId, `✋ *${name}* вошёл! Игроков: *${Object.keys(game.players).length}*`);
    return;
  }

  if (data === "startgame") {
    const game = getGame(chatId);
    if (!game || game.phase !== "lobby") return bot.answerCallbackQuery(query.id, { text: "Нет лобби!" });
    const count = Object.keys(game.players).length;
    if (count < 6) return bot.answerCallbackQuery(query.id, { text: `Нужно 6+ игроков! Сейчас: ${count}` });
    bot.answerCallbackQuery(query.id, { text: "Запускаю!" });
    startGame(game);
    return;
  }

  if (data.startsWith("target_")) { handleNightAction(query, userId, data.replace("target_", "")); return; }
  if (data.startsWith("vote_")) { handleVote(query, userId, data.replace("vote_", "")); return; }
  if (data.startsWith("hunt_")) { handleHunter(query, userId, data.replace("hunt_", "")); return; }
  if (data.startsWith("herald_")) { handleHerald(query, userId, chatId, data.replace("herald_", "")); return; }

  bot.answerCallbackQuery(query.id);
});

async function startGame(game) {
  const count = Object.keys(game.players).length;
  const compKey = Math.min(count, 12);
  const comp = COMPOSITIONS[compKey] || COMPOSITIONS[10];
  const rolePool = [...comp.shadows, ...comp.city];
  while (rolePool.length < count) rolePool.push("tracker");
  shuffle(rolePool);
  const playerIds = shuffle(Object.keys(game.players));
  playerIds.forEach((id, i) => { game.players[id].role = rolePool[i]; });
  for (const [id, p] of Object.entries(game.players)) { if (p.role === "memkeeper") game.memkeeper = id; }
  const shadowIds = playerIds.filter(id => ROLES[game.players[id].role]?.team === "shadow" && game.players[id].role !== "clown");
  for (const [id, p] of Object.entries(game.players)) {
    const role = ROLES[p.role];
    if (!role) continue;
    let text = `🌆 *Город Теней начинается!*\n\nТвоя роль: *${role.name}*\nКоманда: ${role.team === "shadow" ? "🕳️ Тени" : "☀️ Город"}\n\n📋 *Способность:*\n${role.desc}`;
    if (role.team === "shadow" && p.role !== "clown" && p.role !== "mirror") {
      const tm = shadowIds.filter(s => s !== id).map(s => game.players[s].name).join(", ");
      if (tm) text += `\n\n👥 *Напарники-Тени:* ${tm}`;
    }
    await dm(id, text);
  }
  await send(game.chatId, `🌆 *Игра началась!*\n👥 Игроков: *${count}*\n🕳️ Теней: *${comp.shadows.length}*\n☀️ Горожан: *${comp.city.length}*\n\nРоли отправлены в личку! Первая ночь...`);
  setTimeout(() => startNight(game), 3000);
}

async function startNight(game) {
  game.phase = "night";
  game.round++;
  game.nightActions = {};
  game.nightTarget = null;
  game.pendingNight = new Set();
  await send(game.chatId, `🌙 *Ночь ${game.round}* — город засыпает...\nПроверьте личку с ботом!`);
  for (const [id, p] of Object.entries(game.players)) {
    if (!p.alive || p.skipped) continue;
    if (p.role === "observer") {
      game.pendingNight.add(id);
      await dm(id, `🌙 *Ночь ${game.round}*\n\n👁️ Кого устранить?`, { reply_markup: { inline_keyboard: playerButtons(game, id) }});
    } else if (p.role === "fog") {
      game.pendingNight.add(id);
      await dm(id, `🌙 *Ночь ${game.round}*\n\n🌫️ Чей голос заблокировать?`, { reply_markup: { inline_keyboard: playerButtons(game, id) }});
    } else if (p.role === "tracker") {
      game.pendingNight.add(id);
      await dm(id, `🌙 *Ночь ${game.round}*\n\n🔍 Кого проверить?`, { reply_markup: { inline_keyboard: playerButtons(game, id) }});
    } else if (p.role === "guard") {
      game.pendingNight.add(id);
      await dm(id, `🌙 *Ночь ${game.round}*\n\n🛡️ Кого защитить?`, { reply_markup: { inline_keyboard: playerButtons(game, id) }});
    } else if (p.role === "confuser") {
      game.pendingNight.add(id);
      await dm(id, `🌙 *Ночь ${game.round}*\n\n🌀 Выбери игрока для обмена ролями:`, { reply_markup: { inline_keyboard: playerButtons(game, id) }});
    }
  }
  if (game.pendingNight.size === 0) setTimeout(() => resolveNight(game), 3000);
  else game.nightTimeout = setTimeout(() => resolveNight(game), 90000);
}

function findGameByUser(userId) {
  for (const g of Object.values(games)) { if (g.players[userId]) return g; }
  return null;
}

async function handleNightAction(query, userId, targetId) {
  const game = findGameByUser(userId);
  if (!game || game.phase !== "night") return bot.answerCallbackQuery(query.id, { text: "Сейчас не ночь!" });
  if (!game.pendingNight.has(userId)) return bot.answerCallbackQuery(query.id, { text: "Ты уже выбрал!" });
  const player = game.players[userId];
  const target = game.players[targetId];
  if (!target) return bot.answerCallbackQuery(query.id, { text: "Игрок не найден!" });
  game.nightActions[userId] = { role: player.role, targetId };
  game.pendingNight.delete(userId);
  bot.answerCallbackQuery(query.id, { text: "✅ Выбор сделан!" });
  await dm(userId, `✅ Ты выбрал: *${target.name}*`);
  if (game.pendingNight.size === 0) { clearTimeout(game.nightTimeout); setTimeout(() => resolveNight(game), 2000); }
}

async function resolveNight(game) {
  if (game.phase !== "night") return;
  let killed = null;
  let guardedId = null;
  const newBlocked = [];
  const results = [];
  for (const [uid, action] of Object.entries(game.nightActions)) {
    const target = game.players[action.targetId];
    if (!target) continue;
    if (action.role === "observer") game.nightTarget = action.targetId;
    else if (action.role === "guard") { guardedId = action.targetId; game.lastGuard = action.targetId; }
    else if (action.role === "fog") newBlocked.push(action.targetId);
    else if (action.role === "tracker") {
      const isShad = ROLES[target.role]?.team === "shadow" ? "🕳️ ТЕНЬ" : "☀️ Горожанин";
      await dm(uid, `🔍 *${target.name}*: *${isShad}*`);
    } else if (action.role === "confuser") {
      const aliveIds = alivePlayers(game).map(([id]) => id).filter(id => id !== uid);
      const other = aliveIds.find(id => id !== action.targetId);
      if (other) {
        const r1 = game.players[action.targetId].role;
        game.players[action.targetId].role = game.players[other].role;
        game.players[other].role = r1;
        await dm(uid, `🌀 Поменял роли *${game.players[action.targetId].name}* и *${game.players[other].name}*!`);
      }
    }
  }
  game.blocked = newBlocked;
  if (game.nightTarget) {
    if (game.nightTarget === guardedId) {
      results.push(`🛡️ Страж защитил кого-то — нападение отражено!`);
    } else {
      const victim = game.players[game.nightTarget];
      if (victim?.alive) {
        if (victim.role === "sleeper" && !victim.usedOnce) {
          victim.usedOnce = true; victim.skipped = true; victim.skipRounds = 2;
          results.push(`💤 Кто-то должен был погибнуть... но исчез! Засыпает на раунд.`);
          await dm(game.nightTarget, `💤 Тебя атаковали, но *Сонник* спас тебя! Пропускаешь день и ночь.`);
        } else if (victim.role === "spark") {
          victim.alive = false; killed = game.nightTarget;
          results.push(`⚡ *${victim.name}* погиб, но успел поджечь кого-то!`);
          const others = alivePlayers(game).map(([id]) => id).filter(id => id !== game.nightTarget);
          if (others.length > 0) {
            const t = others[Math.floor(Math.random() * others.length)];
            game.players[t].skipped = true; game.players[t].skipRounds = 2;
            results.push(`🔥 *${game.players[t].name}* пропустит следующий раунд!`);
          }
        } else {
          victim.alive = false; killed = game.nightTarget;
          results.push(`💀 *${victim.name}* был устранён этой ночью!`);
        }
      }
    }
  } else {
    results.push(`🌙 Тихая ночь... никто не пострадал.`);
  }
  if (killed && game.memkeeper && game.players[game.memkeeper]?.alive) {
    const dp = game.players[killed];
    game.deadRoles.push({ name: dp.name, role: ROLES[dp.role]?.name || "?" });
    await dm(game.memkeeper, `🔒 *${dp.name}* был *${ROLES[dp.role]?.name || "?"}*`);
  }
  await send(game.chatId, `🌅 *Рассвет!*\n\n${results.join("\n")}`);
  const win = checkWin(game);
  if (win) return endGame(game, win);
  for (const [id, p] of Object.entries(game.players)) {
    if (p.skipRounds > 0) { p.skipRounds--; if (p.skipRounds === 0) p.skipped = false; }
  }
  setTimeout(() => startDay(game), 3000);
}

async function startDay(game) {
  game.phase = "day";
  game.votes = {};
  game.voteCount = {};
  const blockedNames = game.blocked.map(id => game.players[id]?.name).filter(Boolean);
  let msg = `☀️ *День ${game.round}*\n\n👥 Живые:\n${aliveList(game)}\n\n`;
  if (blockedNames.length > 0) msg += `🌫️ *Заблокированы:* ${blockedNames.join(", ")}\n\n`;
  msg += `Обсуждайте! Через 2 минуты — голосование.\n/vote — начать раньше.`;
  await send(game.chatId, msg);
  for (const [id, p] of Object.entries(game.players)) {
    if (p.role === "hunter" && p.alive && !p.usedOnce) {
      const btns = [...playerButtons(game, id), [{ text: "❌ Не использовать", callback_data: "hunt_skip" }]];
      await dm(id, `🎯 *День ${game.round}*\nХочешь использовать способность Охотника?`, { reply_markup: { inline_keyboard: btns }});
    }
    if (p.role === "herald" && p.alive && !p.usedOnce) {
      const btns = [...playerButtons(game, id), [{ text: "❌ Не использовать", callback_data: "herald_skip" }]];
      await dm(id, `📣 *День ${game.round}*\nХочешь объявить экстренное голосование?`, { reply_markup: { inline_keyboard: btns }});
    }
  }
  game.dayTimeout = setTimeout(() => startVote(game), 120000);
}

async function startVote(game) {
  game.phase = "vote";
  game.votes = {};
  game.voteCount = {};
  const btns = [...playerButtons(game), [{ text: "🙊 Воздержаться", callback_data: "vote_skip" }]];
  const blockedNames = game.blocked.map(id => game.players[id]?.name).filter(Boolean);
  let txt = `🗳️ *ГОЛОСОВАНИЕ!*\nКого устранить?\n`;
  if (blockedNames.length > 0) txt += `_(${blockedNames.join(", ")} не голосуют)_\n`;
  await send(game.chatId, txt, { reply_markup: { inline_keyboard: btns }});
  game.voteTimeout = setTimeout(() => resolveVote(game), 60000);
}

async function handleVote(query, userId, targetId) {
  const game = findGameByUser(userId);
  if (!game || game.phase !== "vote") return bot.answerCallbackQuery(query.id, { text: "Голосование закончилось!" });
  if (game.votes[userId]) return bot.answerCallbackQuery(query.id, { text: "Ты уже проголосовал!" });
  if (game.blocked.includes(userId)) return bot.answerCallbackQuery(query.id, { text: "🌫️ Твой голос заблокирован!" });
  if (!game.players[userId]?.alive) return bot.answerCallbackQuery(query.id, { text: "Мёртвые не голосуют!" });
  game.votes[userId] = targetId;
  if (targetId !== "skip") game.voteCount[targetId] = (game.voteCount[targetId] || 0) + 1;
  bot.answerCallbackQuery(query.id, { text: "✅ Голос принят!" });
  const eligible = alivePlayers(game).filter(([id]) => !game.blocked.includes(id)).length;
  if (Object.keys(game.votes).length >= eligible) { clearTimeout(game.voteTimeout); resolveVote(game); }
}

async function resolveVote(game, forcedTarget = null) {
  if (game.phase !== "vote" && !forcedTarget) return;
  game.phase = "resolving";
  let eliminated = forcedTarget;
  if (!eliminated && game.voteCount) {
    let max = 0;
    for (const [id, count] of Object.entries(game.voteCount)) { if (count > max) { max = count; eliminated = id; } }
  }
  if (!eliminated) {
    await send(game.chatId, `🤷 Никто не набрал большинства. Никто не устранён.`);
  } else {
    const p = game.players[eliminated];
    if (!p) return startNight(game);
    p.alive = false;
    if (p.role === "clown") {
      await send(game.chatId, `🎪 *${p.name}* устранён...\n\n🎭 *ОН БЫЛ КЛОУН!*\nКлоун победил один! 🎉\n\nИгра продолжается.`);
    } else {
      const role = ROLES[p.role];
      await send(game.chatId, `⚰️ *${p.name}* устранён.\nРоль: *${role?.name}* — ${role?.team === "shadow" ? "🕳️ Тень" : "☀️ Горожанин"}`);
      if (game.memkeeper && game.players[game.memkeeper]?.alive) {
        game.deadRoles.push({ name: p.name, role: role?.name || "?" });
        await dm(game.memkeeper, `🔒 *${p.name}* был *${role?.name}*. Всего: ${game.deadRoles.length}`);
      }
  
