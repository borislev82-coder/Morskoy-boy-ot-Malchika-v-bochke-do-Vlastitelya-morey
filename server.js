'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomBytes, timingSafeEqual } = require('node:crypto');
const algebra = require('./algebra');
const { createAccounts } = require('./accounts');
const special = require('./special');
const { execFile } = require('node:child_process');
const { version } = require('./package.json');
const { tracks } = require('./music-library');
const { avatarAtlases, normalizeDisplayProfile, defaultRewards, validRewardConfig, rewardFor } = require('./profile');
const { networkInterfaces } = require('node:os');
const { RANKS, SHAPE_TEMPLATES, getFleetSpecForSize, rotateOffsets, revealSunkShip } = require('./rules');

const rooms = new Map();
let roundSequence = 0;
const onlineMs = 12_000;
const retainMs = 120_000;
const roomLimit = 500;
const maxRequestBytes = 32 * 1024;
const accessDigest = key => createHash('sha256').update(key).digest();
const algebraKeyDigest = process.env.ALGEBRA_ACCESS_CODE
  ? accessDigest(process.env.ALGEBRA_ACCESS_CODE)
  : Buffer.from('14adf68c7b24f63c1dc56f9281f4c605854255f3128a32b9a10852d26f67428a', 'hex');
const validAlgebraKey = key => typeof key === 'string' && key.length <= 64 &&
  timingSafeEqual(accessDigest(key), algebraKeyDigest);
const publicUrl = process.env.PUBLIC_URL ? new URL(process.env.PUBLIC_URL) : null;
if (publicUrl && (!["http:", "https:"].includes(publicUrl.protocol) ||
  publicUrl.username || publicUrl.password || publicUrl.search || publicUrl.hash)) {
  throw new Error("PUBLIC_URL must be a complete HTTP(S) address without credentials, query or fragment.");
}
const basePath = (process.env.BASE_PATH ?? publicUrl?.pathname ?? "").replace(/\/+$/, "");
if (basePath && !/^(?:\/[A-Za-z0-9_-]+)+$/.test(basePath)) throw new Error("Invalid BASE_PATH.");
if (publicUrl && !publicUrl.pathname.endsWith("/")) publicUrl.pathname += "/";
const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
const rewardsFile = path.join(__dirname, 'reward-settings.json');
const editRewards = process.argv.includes('--desktop-launch') || process.env.CAPTAIN_EDIT_REWARDS === '1';
let rewardSettings = defaultRewards;
try {
  const saved = JSON.parse(fs.readFileSync(rewardsFile, 'utf8').replace(/^\uFEFF/, ''));
  if (!validRewardConfig(saved)) throw new Error('Неверная таблица наград');
  rewardSettings = saved;
} catch (error) {
  if (error.code !== 'ENOENT') console.warn('Используются стандартные награды:', error.message);
}
const accounts = createAccounts({ basePath, botRewards: () => rewardSettings });
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const codePattern = /^[A-Z0-9]{4,10}$/;
const tokenPattern = /^[a-f0-9]{48}$/;
const online = (player, now) => Boolean(player && now - player.seen < onlineMs);
const retiredModes = new Set(['triton', 'convoy', special.MODE]);
const variantOf = value => ['algebra', special.MODE].includes(value) ? value : 'classic';
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/privacy.html', ['privacy.html', 'text/html; charset=utf-8']],
  ['/terms.html', ['terms.html', 'text/html; charset=utf-8']],
  ['/rules.js', ['rules.js', 'text/javascript; charset=utf-8']],
  ['/music-library.js', ['music-library.js', 'text/javascript; charset=utf-8']],
  ['/room.js', ['room.js', 'text/javascript; charset=utf-8']],
  ['/algebra-bank.js', ['algebra-bank.js', 'text/javascript; charset=utf-8']],
  ['/algebra.js', ['algebra.js', 'text/javascript; charset=utf-8']],
  ['/algebra-visual.js', ['algebra-visual.js', 'text/javascript; charset=utf-8']],
  ['/profile.js', ['profile.js', 'text/javascript; charset=utf-8']],
  ['/account-client.js', ['account-client.js', 'text/javascript; charset=utf-8']],
  ['/special.js', ['special.js', 'text/javascript; charset=utf-8']],
  ['/special-view.js', ['special-view.js', 'text/javascript; charset=utf-8']],
  ['/special-boar.js', ['special-boar.js', 'text/javascript; charset=utf-8']],
  ['/special-boar-animation.js', ['special-boar-animation.js', 'text/javascript; charset=utf-8']],
  ['/sector-editor.js', ['sector-editor.js', 'text/javascript; charset=utf-8']],
  ['/assets/special/morskoy-khryak.glb', ['assets/special/morskoy-khryak.glb', 'model/gltf-binary']],
  ['/special.css', ['special.css', 'text/css; charset=utf-8']],
  ['/assets/special/boar-mesh.js', ['assets/special/boar-mesh.js', 'text/javascript; charset=utf-8']],
  ['/assets/cabin.webp', ['assets/cabin.webp', 'image/webp']],
  ['/fleet-materials.js', ['fleet-materials.js', 'text/javascript; charset=utf-8']],
  ['/scene3d.js', ['scene3d.js', 'text/javascript; charset=utf-8']],
  ['/board-view.js', ['board-view.js', 'text/javascript; charset=utf-8']],
  ['/aquatoria-effects.js', ['aquatoria-effects.js', 'text/javascript; charset=utf-8']],
  ['/fleet-view.js', ['fleet-view.js', 'text/javascript; charset=utf-8']],
  ['/assets/fleet3d/albedo.png', ['assets/fleet3d/albedo.png', 'image/png']],
  ['/assets/fleet3d/surface.png', ['assets/fleet3d/surface.png', 'image/png']],
  ['/assets/fleet3d/reference.webp', ['assets/fleet3d/reference.webp', 'image/webp']],
  ['/assets/fleet3d/reference-v8.png', ['assets/fleet3d/reference-v8.png', 'image/png']],
  ['/assets/fleet3d/fog.webp', ['assets/fleet3d/fog.webp', 'image/webp']],
  ['/assets/fleet3d/ocean.jpg', ['assets/fleet3d/ocean.jpg', 'image/jpeg']],
  ['/sw.js', ['sw.js', 'text/javascript; charset=utf-8']],
  ['/manifest.json', ['manifest.json', 'application/manifest+json']],
  ['/assets/icons/sea-boar-32.png', ['assets/icons/sea-boar-32.png', 'image/png']],
  ['/assets/icons/sea-boar-192.png', ['assets/icons/sea-boar-192.png', 'image/png']],
  ['/assets/icons/sea-boar-512.png', ['assets/icons/sea-boar-512.png', 'image/png']],
  ['/assets/tracks/day.mp3', ['assets/tracks/day.mp3', 'audio/mpeg']],
  ['/assets/tracks/night.mp3', ['assets/tracks/night.mp3', 'audio/mpeg']]
]);

for (const atlas of Object.values(avatarAtlases)) files.set('/' + atlas, [atlas, 'image/webp']);

for (const { model } of Object.values(SHAPE_TEMPLATES)) {
  if (!model) continue;
  const asset = 'assets/fleet3d/previews/' + model + '.webp';
  files.set('/' + asset, [asset, 'image/webp']);
}

for(const {file} of tracks) {
  const asset = "assets/tracks/" + file;
  files.set("/" + asset,[asset,"audio/mpeg"]);
}

async function serveAudio(req,res,file) {
  const {size}=await fs.promises.stat(file);
  const headers={"Content-Type":"audio/mpeg","Accept-Ranges":"bytes","Cache-Control":"no-cache"};
  let start=0,end=size-1;
  const range=req.headers.range;
  if (range) {
    const parts=/^bytes=(\d*)-(\d*)$/.exec(range);
    if(parts && parts[1] === "" && parts[2] !== "") start=Math.max(0,size-Number(parts[2]));
    if(parts && parts[1] !== "") {
      start=Number(parts[1]);
      if(parts[2] !== "") end=Math.min(end,Number(parts[2]));
    }
    if(!parts || (!parts[1]&&!parts[2]) || !Number.isSafeInteger(start) || start>end) {
      res.writeHead(416,{...headers,"Content-Range":"bytes */"+size});
      res.end(); return;
    }
    headers["Content-Range"]="bytes "+start+"-"+end+"/"+size;
  }
  headers["Content-Length"]=end-start+1;
  res.writeHead(range?206:200,headers);
  if(req.method==="HEAD") {res.end();return;}
  const stream=fs.createReadStream(file,{start,end});
  stream.on("error",error=>res.destroy(error));
  res.on("close",()=>stream.destroy());
  stream.pipe(res);
}

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function reset(room) {
  room.round = ++roundSequence;
  room.phase = 'setup';
  if (!room.players[room.host]) room.host = room.players.findIndex(Boolean);
  room.turn = room.host;
  room.winner = null;
  room.shots = [];
  if (room.variant === special.MODE) {
    room.special = null;
    room.specialNames = null;
  }
  if (room.variant === 'algebra') room.wrongAnswers = [0, 0];
  for (const player of room.players) {
    if (!player) continue;
    player.fleet = null;
    player.challenge = null;
    player.challengeStep = 0;
    player.challengeDeck = null;
  }
}

function afterDeparture(room, departed) {
  if (!room.players.some(Boolean)) {
    rooms.delete(room.code);
  } else if (room.variant === special.MODE && room.phase !== 'setup') {
    special.withdraw(room.special, departed);
    if (room.special.over) room.phase = 'gameover';
  } else {
    reset(room);
  }
}

function prune(code, room, now) {
  const departed = [];
  for (const [slot, player] of room.players.entries()) {
    if (!player || now - player.seen < retainMs) continue;
    room.players[slot] = null;
    departed.push(slot);
  }
  if (departed.length || !room.players.some(Boolean)) afterDeparture(room, departed);
}

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) prune(code, room, now);
}, 15_000).unref();

function grid(size, height) {
  return Array.from({ length: height }, () => Array(size).fill(0));
}

function validateFleet(size, height, placements) {
  const spec = getFleetSpecForSize(size);
  const fail = () => new RequestError(422, 'Расстановка флота не соответствует правилам комнаты.');
  if (!Array.isArray(placements) || placements.length !== spec.length) throw fail();
  const own = grid(size, height);
  const shipIndices = grid(size, height);
  const ships = spec.map((shape, index) => {
    const cells = placements[index];
    const template = SHAPE_TEMPLATES[shape].cells;
    if (!Array.isArray(cells) || cells.length !== template.length ||
        cells.some(cell => !Array.isArray(cell) || cell.length !== 2 ||
          !Number.isInteger(cell[0]) || !Number.isInteger(cell[1]) ||
          cell[0] < 0 || cell[0] >= height || cell[1] < 0 || cell[1] >= size)) throw fail();

    const minR = Math.min(...cells.map(([r]) => r));
    const minC = Math.min(...cells.map(([, c]) => c));
    const signature = points => points.map(([r, c]) => r + ',' + c).sort().join(';');
    const normalized = signature(cells.map(([r, c]) => [r - minR, c - minC]));
    if (![0, 1, 2, 3].some(rotation => signature(rotateOffsets(template, rotation)) === normalized)) throw fail();

    for (const [r, c] of cells) {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (own[r + dr]?.[c + dc]) throw fail();
        }
      }
    }
    for (const [r, c] of cells) {
      own[r][c] = 1;
      shipIndices[r][c] = index;
    }
    return { cells, remaining: cells.length };
  });
  return { ships, own, shipIndices, afloat: ships.length, revealed: grid(size, height) };
}

function fire(room, slot, r, c, writes) {
  const opponent = room.players[1 - slot];
  const { own, revealed, ships, shipIndices } = opponent.fleet;
  if (!Number.isInteger(r) || !Number.isInteger(c) || own[r]?.[c] === undefined || revealed[r][c]) {
    throw new RequestError(422, 'Выберите клетку, в которую ещё не стреляли.');
  }

  let outcome;
  let water;
  if (own[r][c] === 0) {
    own[r][c] = revealed[r][c] = 2;
    room.turn = 1 - slot;
    outcome = 'miss';
  } else {
    const ship = ships[shipIndices[r][c]];
    ship.remaining--;
    own[r][c] = revealed[r][c] = 3;
    outcome = 'hit';
    if (!ship.remaining) {
      outcome = 'sunk';
      water = revealSunkShip(own, ship.cells, revealed);
      if (--opponent.fleet.afloat === 0) {
        room.phase = 'gameover';
        room.winner = slot;
        const id = randomBytes(12).toString('hex');
        for (const [index, player] of room.players.entries()) {
          const rival = room.players[1 - index];
          const won = index === slot;
          const reward = rewardFor(room.rewardSettings, 'pvp', room.rank.id, won);
          const result = { id, rank: room.rank.id, won, reward, opponent: { id: rival.profileId, name: rival.name } };
          player.results.push(result);
          if (player.accountId) writes.push(accounts.recordOnline(player.accountId, result).catch(error => {
            console.error('Account progress write failed', error.code ?? error.name);
          }));
          if (player.results.length > 8) player.results.shift();
        }
      }
    }
  }
  room.shots.push({ slot, r, c, outcome, ...(water?.length ? { water } : {}) });
}

function specialSnapshot(room, slot, now, cursor) {
  const game = room.special;
  const shotCount = game?.revision ?? 0;
  const includeGrid = cursor?.round !== room.round || cursor?.phase !== room.phase || cursor?.shots !== shotCount;
  return {
    slot, code: room.code, rankId: room.rank.id, round: room.round, phase: room.phase, shotCount,
    ...(cursor?.round !== room.round && room.chart.sectors ? { sectors: room.chart.sectors } : {}),
    ready: Boolean(room.players[slot].fleet),
    myTurn: room.phase === 'battle' && game.turn === slot,
    battle: game && special.view(game, slot, includeGrid),
    players: room.players.map((player, id) => ({
      name: player?.name ?? room.specialNames?.[id] ?? null,
      profile: player?.profile ?? null,
      ready: Boolean(player?.fleet),
      online: online(player, now)
    }))
  };
}

function specialAction(room, slot, input, now) {
  const self = room.players[slot];
  switch (input.action) {
    case 'state':
      if (input.playerProfile !== undefined) self.profile = normalizeDisplayProfile(input.playerProfile);
      break;
    case 'ready':
      if (room.phase !== 'setup' || self.fleet) throw new RequestError(409, 'Флот уже принят.');
      try {
        self.fleet = special.validate(room.chart, slot, input.placements);
      } catch (error) {
        throw new RequestError(422, error.message);
      }
      if (room.players.every(player => player?.fleet)) {
        room.special = special.create(room.chart, room.players.map(player => player.fleet), room.host);
        room.specialNames = room.players.map(player => player.name);
        room.phase = 'battle';
      }
      break;
    case 'specialFire':
      if (room.phase !== 'battle' || room.special.turn !== slot || input.turn !== room.special.revision) {
        throw new RequestError(409, 'Дождитесь своего хода и обновления поля.');
      }
      try {
        special.fire(room.special, slot, input.r, input.c);
      } catch (error) {
        throw new RequestError(422, error.message);
      }
      if (room.special.over) room.phase = 'gameover';
      break;
    case 'rematch':
      if (room.phase !== 'gameover') throw new RequestError(409, 'Реванш доступен после партии.');
      reset(room);
      break;
    default:
      throw new RequestError(400, 'Неизвестное действие.');
  }
  return { state: specialSnapshot(room, slot, now, input.cursor) };
}

function snapshot(room, slot, now, cursor) {
  if (room.variant === special.MODE) return specialSnapshot(room, slot, now, cursor);
  const self = room.players[slot];
  const peer = room.players[1 - slot];
  const offset = cursor?.round === room.round && Number.isSafeInteger(cursor.shots)
    ? Math.max(0, Math.min(cursor.shots, room.shots.length)) : 0;
  const includeBoards = room.phase !== 'setup' &&
    (cursor?.round !== room.round || cursor?.phase !== room.phase || cursor?.shots !== room.shots.length);
  return {
    slot,
    code: room.code,
    rankId: room.rank.id,
    round: room.round,
    phase: room.phase,
    myTurn: room.phase === 'battle' && room.turn === slot && online(peer, now),
    winner: room.winner,
    results: self.results,
    ready: Boolean(self.fleet),
    own: includeBoards ? self.fleet.own : null,
    enemy: includeBoards ? peer.fleet.revealed : null,
    peer: peer && { id: peer.profileId, name: peer.name, profile: peer.profile, joined: peer.joined, ready: Boolean(peer.fleet), online: online(peer, now) },
    shotCount: room.shots.length,
    ...(room.variant === 'algebra' ? { wrongAnswers: room.wrongAnswers } : {}),
    shots: room.shots.slice(offset)
  };
}

async function roomRequest(input, account) {
  const { action, token, round } = input;
  let code = input.code;
  if (action === "create") {
    do {
      code = Array.from(randomBytes(8), byte => alphabet[byte & 31]).join("");
    } while (rooms.has(code));
  }
  if (typeof code !== 'string' || !codePattern.test(code)) throw new RequestError(400, 'Неверный код комнаты.');
  const now = Date.now();
  let room = rooms.get(code);
  if (room) prune(code, room, now);
  room = rooms.get(code);

  if (action === 'create' || action === 'join') {
    if (retiredModes.has(input.variant)) throw new RequestError(410, 'Эта игра закрыта. Выберите доступный режим.');
    const variant = variantOf(input.variant);
    if (variant === 'algebra' && !algebra.isOpen(now)) {
      throw new RequestError(403, algebra.UNAVAILABLE_MESSAGE);
    }
    if (variant === 'algebra' && !validAlgebraKey(input.accessCode)) {
      throw new RequestError(403, 'Введите шифр алгебраического режима.');
    }
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name || name.length > 40 || /[\x00-\x1f\x7f]/.test(name)) {
      throw new RequestError(400, 'Введите имя капитана длиной до 40 символов.');
    }
    if (!room) {
      if (action === 'join') throw new RequestError(410, 'Комната закрыта или код неверный. Попросите хозяина создать комнату и прислать новую ссылку.');
      if (rooms.size >= roomLimit) throw new RequestError(503, 'Сервер заполнен. Попробуйте позже.');
      const rankId = variant === 'algebra' ? algebra.RANK_ID : input.rankId;
      const rank = variant === special.MODE ? special.scenario(rankId) : RANKS.find(item => item.id === rankId);
      if (!rank) throw new RequestError(400, 'Выберите звание.');
      room = { code, rank, variant, players: Array(rank.players ?? 2).fill(null), host: 0, public: input.publicRoom === true };
      if (variant === special.MODE) {
        try {
          room.chart = special.verifySectors(rank, input.sectors ?? null);
        } catch (error) {
          throw new RequestError(422, error.message);
        }
      }
      reset(room);
      rooms.set(code, room);
    }
    if (room.variant !== variant) throw new RequestError(409, 'Эта комната открыта в другом режиме. Откройте приглашение или выберите нужный режим в меню.');
    const slot = room.players.indexOf(null);
    if (slot === -1 || (room.variant === special.MODE && room.phase !== 'setup')) {
      throw new RequestError(409, 'В комнате нет свободных мест. Проверьте код или создайте другую комнату.');
    }
    const sessionToken = randomBytes(24).toString('hex');
    const profileId = typeof input.profileId === 'string' &&
      /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(input.profileId) ? input.profileId : null;
    room.players[slot] = { name: account?.data.nickname || name, profileId: account?.id || profileId, accountId: account?.id,
      profile: normalizeDisplayProfile(input.playerProfile),
      token: sessionToken, joined: now, seen: now, fleet: null, results: [], challengeStep: 0 };
    if (room.host < 0) room.host = slot;
    return { token: sessionToken, state: snapshot(room, slot, now) };
  }

  const slot = typeof token === 'string' && tokenPattern.test(token) && room
    ? room.players.findIndex(player => player?.token === token) : -1;
  if (slot < 0) throw new RequestError(401, 'Сессия комнаты завершилась. Войдите из лобби снова.');
  const self = room.players[slot];
  const peer = room.players[1 - slot];

  if (action === 'leave') {
    room.players[slot] = null;
    afterDeparture(room, [slot]);
    return {};
  }

  if (room.variant === 'algebra' && !algebra.isOpen(now)) {
    throw new RequestError(403, algebra.UNAVAILABLE_MESSAGE);
  }
  self.seen = now;

  if (action !== 'state' && round !== room.round) {
    throw new RequestError(409, 'Партия уже изменилась. Состояние комнаты обновляется.');
  }
  if (room.variant === special.MODE) return specialAction(room, slot, input, now);
  switch (action) {
    case 'state':
      if (input.playerProfile !== undefined) self.profile = normalizeDisplayProfile(input.playerProfile);
      break;
    case 'ready':
      if (room.phase !== 'setup' || self.fleet) throw new RequestError(409, 'Флот уже принят.');
      self.fleet = validateFleet(room.rank.size, room.rank.height ?? room.rank.size, input.placements);
      if (peer?.fleet) {
        room.rewardSettings = rewardSettings;
        room.phase = 'battle';
        room.turn = room.host;
      }
      break;
    case 'question':
    case 'fire': {
      if (room.phase !== 'battle' || room.turn !== slot || !online(peer, now)) {
        throw new RequestError(409, 'Сейчас выстрел недоступен.');
      }
      if (action === 'question') {
        if (room.variant !== 'algebra') throw new RequestError(400, 'В этой комнате играют по обычным правилам.');
        self.challengeDeck ??= algebra.createDeck();
        self.challenge ??= {
          id: randomBytes(12).toString('hex'),
          task: algebra.question(self.challengeDeck, self.challengeStep)
        };
        return {
          state: snapshot(room, slot, now, input.cursor),
          task: { id: self.challenge.id, ...algebra.publicTask(self.challenge.task) }
        };
      }
      if (room.variant === 'algebra') {
        const challenge = self.challenge;
        if (!challenge || challenge.id !== input.challengeId) {
          throw new RequestError(409, 'Откройте задачу перед выстрелом.');
        }
        if (!algebra.check(challenge.task, input.answer)) {
          const answer = input.answer;
          const hasAnswer = challenge.task.options
            ? Number.isInteger(answer) && answer >= 0 && answer < challenge.task.options.length
            : typeof answer === 'string' && answer.trim().length > 0 && answer.length <= 40;
          if (!hasAnswer) throw new RequestError(422, 'Укажите ответ на задачу.');
          challenge.id = randomBytes(12).toString('hex');
          room.wrongAnswers[slot]++;
          room.turn = 1 - slot;
          return { state: snapshot(room, slot, now, input.cursor), correct: false };
        }
      }
      const writes = [];
      fire(room, slot, input.r, input.c, writes);
      if (room.variant === 'algebra') {
        self.challengeStep++;
        self.challenge = null;
      }
      if (writes.length) await Promise.all(writes);
      break;
    }
    case 'rematch':
      if (room.phase === 'setup') throw new RequestError(409, 'Расстановка уже началась.');
      reset(room);
      break;
    default:
      throw new RequestError(400, 'Неизвестное действие.');
  }
  return { state: snapshot(room, slot, now, input.cursor) };
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= maxRequestBytes) chunks.push(chunk);
  }
  if (size > maxRequestBytes) throw new RequestError(413, 'Запрос слишком большой.');
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw new RequestError(400, 'Некорректный запрос.');
  }
}

function json(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(payload));
}

function lanUrls(port) {
  if (host !== "0.0.0.0" && host !== "::") {
    if (loopback.has(host) || host === "::1") return [];
    const hostname = host.includes(":") ? "[" + host + "]" : host;
    return ["http://" + hostname + ":" + port + basePath + "/"];
  }
  return Object.entries(networkInterfaces()).flatMap(([name, addresses]) =>
    addresses.filter(item => item.family === "IPv4" && !item.internal && !item.address.startsWith("169.254."))
      .map(item => ({ name, address: item.address })))
    .sort((a, b) => Number(/virtual|vmware|hyper-v|docker|veth|vpn|wsl|loopback/i.test(a.name)) -
      Number(/virtual|vmware|hyper-v|docker|veth|vpn|wsl|loopback/i.test(b.name)))
    .map(item => "http://" + item.address + ":" + port + basePath + "/");
}

function invitationBase(req) {
  if (publicUrl) return publicUrl.href;
  let hostname;
  try { hostname = new URL("http://" + req.headers.host).hostname; } catch { return null; }
  return loopback.has(hostname) ? lanUrls(server.address().port)[0] ?? null : null;
}

function rewardEditorOrigin(req) {
  const address = req.socket.remoteAddress?.replace(/^::ffff:/, '');
  if (!editRewards || publicUrl || (address !== '::1' && address !== '127.0.0.1')) return null;
  try {
    const requestUrl = new URL('http://' + req.headers.host);
    return loopback.has(requestUrl.hostname) ? requestUrl.origin : null;
  } catch {
    return null;
  }
}

const server = http.createServer({ requestTimeout: 15_000, headersTimeout: 10_000, connectionsCheckingInterval: 1000 }, async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Captain-Version',version);
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  const queryIndex = req.url.indexOf("?");
  const rawPath = queryIndex === -1 ? req.url : req.url.slice(0, queryIndex);
  if (basePath && rawPath === basePath && ["GET","HEAD"].includes(req.method)) {
    res.writeHead(308, { Location: basePath + "/" + (queryIndex < 0 ? "" : req.url.slice(queryIndex)) });
    res.end();
    return;
  }
  const pathname = rawPath.startsWith(basePath + "/") ? rawPath.slice(basePath.length) : rawPath;
  try {
    const query = new URLSearchParams(queryIndex < 0 ? '' : req.url.slice(queryIndex + 1));
    if (await accounts.handle(req, res, pathname, query)) return;
    if (pathname === '/api/rewards' && req.method === 'GET') {
      json(res, 200, { settings: rewardSettings, editable: Boolean(rewardEditorOrigin(req)) });
      return;
    }
    if (pathname === '/api/rewards' && req.method === 'POST') {
      const origin = rewardEditorOrigin(req);
      if (!origin || origin !== req.headers.origin) throw new RequestError(403, 'Настройки доступны на компьютере с запущенной игрой.');
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new RequestError(415, 'Требуется запрос JSON.');
      const settings = await readJson(req);
      if (!validRewardConfig(settings)) throw new RequestError(422, 'Проверьте значения во всех строках таблицы.');
      const temporary = rewardsFile + '.tmp';
      fs.writeFileSync(temporary, JSON.stringify(settings, null, 2) + '\n');
      fs.renameSync(temporary, rewardsFile);
      rewardSettings = settings;
      json(res, 200, { settings });
      return;
    }
    if (pathname === '/api/algebra/access' && req.method === 'POST') {
      if (req.headers['sec-fetch-site'] === 'cross-site' ||
          req.headers['content-type']?.split(';')[0] !== 'application/json') {
        throw new RequestError(415, 'Требуется запрос JSON с сайта игры.');
      }
      const { code } = await readJson(req);
      if (!validAlgebraKey(code)) throw new RequestError(403, 'Неверный шифр доступа. Попробуйте ещё раз.');
      if (!algebra.isOpen()) throw new RequestError(403, algebra.UNAVAILABLE_MESSAGE);
      json(res, 200, { ok: true });
      return;
    }
    if (pathname === '/api/rooms' && req.method === 'GET') {
      const query = queryIndex < 0 ? '' : req.url.slice(queryIndex + 1);
      const requestedMode = new URLSearchParams(query).get('mode');
      if (retiredModes.has(requestedMode)) throw new RequestError(410, 'Эта игра закрыта. Выберите доступный режим.');
      const variant = variantOf(requestedMode);
      const now = Date.now();
      if (variant === 'algebra' && (!algebra.isOpen(now) || !validAlgebraKey(req.headers['x-algebra-key']))) {
        json(res, 200, { rooms: [] });
        return;
      }
      const available = [];
      for (const [code, room] of rooms) {
        if (!room.public || room.variant !== variant) continue;
        prune(code, room, now);
        const host = room.players[room.host];
        const seats = room.players.length;
        const occupied = room.players.filter(Boolean).length;
        if (room.phase === 'setup' && online(host, now) && occupied < seats) {
          available.push({ code, variant: room.variant, rankId: room.rank.id, host: host.name, seats, occupied });
        }
      }
      json(res, 200, { rooms: available });
      return;
    }
    if (pathname === '/api/room' && req.method === 'POST') {
      if (req.headers['sec-fetch-site'] === 'cross-site' ||
          req.headers['content-type']?.split(';')[0] !== 'application/json') {
        throw new RequestError(415, 'Требуется запрос JSON с сайта игры.');
      }
      const input = await readJson(req);
      const account = ['create', 'join'].includes(input.action) ? (await accounts.session(req))?.user : null;
      const result = await roomRequest(input, account);
      if (result.token) result.inviteBase = invitationBase(req);
      json(res, 200, result);
      return;
    }
    if (pathname === '/healthz' && req.method === 'GET') {
      json(res, 200, { ok: true, version });
      return;
    }
    const file = files.get(pathname);
    if (file && ['GET', 'HEAD'].includes(req.method)) {
      const [name, type] = file;
      if(type==='audio/mpeg') {
        await serveAudio(req,res,path.join(__dirname,name));
        return;
      }
      const data = await fs.promises.readFile(path.join(__dirname, name));
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': data.length, 'Cache-Control': 'no-cache' });
      res.end(req.method === 'HEAD' ? undefined : data);
      return;
    }
    json(res, 404, { error: 'Страница не найдена.' });
  } catch (error) {
    if (!(error instanceof RequestError)) console.error(error);
    json(res, error.status || 500, { error: error.status ? error.message : 'Ошибка сервера.' });
  }
});

const port = Number(process.env.PORT || 8080);
const host = process.env.HOST || '0.0.0.0';
const desktop = process.argv.includes('--desktop-launch');
let triedAlternative=false;
server.on('error',error=>{
  if(desktop && !process.env.PORT && error.code==='EADDRINUSE' && !triedAlternative) {
    triedAlternative=true;
    server.listen(0,host);
    return;
  }
  console.error(error.message);
  process.exitCode=1;
});
server.once('listening',()=>{
  const actualPort=server.address().port;
  const url='http://localhost:'+actualPort+basePath+'/';
  console.log('Captain Battleship v'+version);
  console.log('Local: '+url);
  for(const address of lanUrls(actualPort)) console.log('LAN:   '+address);
  if(publicUrl) console.log('Public: '+publicUrl.href);
  if(desktop && process.platform==='win32') {
    const showAddress = () => console.log('Open this address in your browser: ' + url);
    try {
      execFile('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true},error=>{
        if(error) showAddress();
      });
    } catch {
      showAddress();
    }
  }
});
server.listen(port,host);
