'use strict';

const path = require('node:path');
const { createHash, createPublicKey, randomBytes, verify } = require('node:crypto');
const profile = require('./profile');
const { diskStore, redisStore } = require('./accounts-store');

const endpoints = {
  authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  keys: 'https://www.googleapis.com/oauth2/v3/certs'
};
const sessionAge = 30 * 86400_000;
const flowAge = 10 * 60_000;
const profileKey = 'captain_profile_v1';
const nicknameKey = 'captain_hub_nickname';
const sessionCookie = 'captain_google_session';
const flowCookie = 'captain_google_flow';
const hash = value => createHash('sha256').update(value).digest('hex');
const random = () => randomBytes(32).toString('base64url');
const clean = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const nickname = value => {
  const text = clean(value, 40);
  return text && !/[\x00-\x1f\x7f]/.test(text) ? text : '';
};
const integer = (value, max = 1_000_000) => Number.isSafeInteger(value) && value >= 0 && value <= max ? value : 0;
const amount = (value, max = 1_000_000_000) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max ? value : 0;

function preference(key, value) {
  if (typeof key !== 'string' || typeof value !== 'string') return false;
  if (key === 'captain_board_view') return ['scheme', '3d', 'aquatoria'].includes(value);
  if (!/^captain-sectors:(3-free|3-team|4-free|4-team)-(10|20|40|50|100)$/.test(key) || value.length > 21_000) return false;
  try {
    const data = JSON.parse(value);
    const n = Number(key.split('-').at(-1));
    return ['draft', 'applied'].every(name => data[name] === undefined ||
      (typeof data[name] === 'string' && data[name].length === n*n && /^[n0-3]+$/.test(data[name])));
  } catch { return false; }
}

function initialProfile(raw, id, now) {
  const data = profile.read({ getItem: () => typeof raw === 'string' ? raw : null });
  data.id = id;
  data.avatar = profile.normalizeDisplayProfile(data).avatar;
  data.nicknameChanged = integer(data.nicknameChanged, now) || null;
  data.xp = amount(data.xp);
  const rating = value => ({
    points: amount(value?.points),
    exponent: Number.isSafeInteger(value?.exponent) && value.exponent < 0 ? value.exponent : null
  });
  data.rating = data.rating && typeof data.rating === 'object' ? rating(data.rating) : { points: 100, exponent: null };
  data.botRating = data.botRating ? rating(data.botRating) : null;
  data.results = Array.isArray(data.results) ? data.results.filter(id => typeof id === 'string' && id.length <= 90).slice(-128) : [];
  for (const mode of ['bot', 'pvp']) {
    const previous = data[mode];
    data[mode] = {};
    for (const rank of Object.keys(profile.defaultRewards[mode])) {
      const stat = previous?.[rank];
      if (!stat || typeof stat !== 'object') continue;
      const opponents = {};
      for (const [key, item] of Object.entries(stat.opponents ?? {}).slice(0, 400)) {
        if (key.startsWith('opponent:') && key.length < 110) opponents[key] = {
          name: nickname(item?.name), wins: integer(item?.wins), losses: integer(item?.losses)
        };
      }
      data[mode][rank] = { wins: integer(stat.wins), losses: integer(stat.losses),
        streak: Number.isSafeInteger(stat.streak) && Math.abs(stat.streak) <= 1_000_000 ? stat.streak : 0,
        history: Array.isArray(stat.history) ? stat.history.filter(value => Number.isSafeInteger(value) && Math.abs(value) <= 1_000_000).slice(-24) : [],
        opponents };
    }
  }
  const { avatar, nicknameChanged, xp, rating: currentRating, botRating, results, bot, pvp } = data;
  return { id, avatar, nicknameChanged, xp, rating: currentRating, botRating, results, bot, pvp };
}

function tokenPart(text) {
  return JSON.parse(Buffer.from(text, 'base64url').toString('utf8'));
}

async function verifyGoogle(token, { clientId, nonce, keyFor, now }) {
  if (typeof token !== 'string' || token.length > 9000) throw new Error('Invalid Google ID token');
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some(p => !/^[A-Za-z0-9_-]+$/.test(p))) throw new Error('Invalid Google ID token');
  const head = tokenPart(parts[0]);
  if (head.alg !== 'RS256' || typeof head.kid !== 'string') throw new Error('Invalid Google token algorithm');
  const key = await keyFor(head.kid);
  if (!key || !verify('RSA-SHA256', Buffer.from(parts.slice(0, 2).join('.')), key, Buffer.from(parts[2], 'base64url'))) {
    throw new Error('Invalid Google token signature');
  }
  const claims = tokenPart(parts[1]);
  const seconds = Math.floor(now / 1000);
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss) ||
      claims.aud !== clientId || (claims.azp && claims.azp !== clientId) || claims.nonce !== nonce ||
      !Number.isInteger(claims.exp) || claims.exp <= seconds ||
      !Number.isInteger(claims.iat) || claims.iat > seconds + 120 ||
      typeof claims.sub !== 'string' || !/^[A-Za-z0-9_-]{1,255}$/.test(claims.sub)) {
    throw new Error('Invalid Google token claims');
  }
  return claims;
}

function createAccounts({ env = process.env, basePath = '', fetcher = fetch, clock = Date.now,
  botRewards = () => profile.defaultRewards } = {}) {
  const clientId = env.GOOGLE_CLIENT_ID;
  const secret = env.GOOGLE_CLIENT_SECRET;
  const redirect = env.GOOGLE_REDIRECT_URI ? new URL(env.GOOGLE_REDIRECT_URI) : null;
  const live = Boolean(redirect && !['localhost', '127.0.0.1', '[::1]'].includes(redirect.hostname));
  const directory = path.resolve(env.ACCOUNTS_DIR ?? path.join(__dirname, 'account-data'));
  const remote = Boolean(env.ACCOUNTS_REDIS_URL && env.ACCOUNTS_REDIS_TOKEN);
  const enabled = Boolean(clientId && secret && redirect && (!live || env.ACCOUNTS_DIR || remote));
  if (redirect && (redirect.username || redirect.password || redirect.search || redirect.hash ||
      redirect.pathname !== basePath + '/auth/google/callback' ||
      !['http:', 'https:'].includes(redirect.protocol) || (live && redirect.protocol !== 'https:'))) {
    throw new Error('GOOGLE_REDIRECT_URI must be the game URL followed by /auth/google/callback');
  }
  const store = enabled && (remote ? redisStore(env.ACCOUNTS_REDIS_URL, env.ACCOUNTS_REDIS_TOKEN, fetcher)
    : diskStore(directory));

  const root = basePath + '/';
  const flows = new Map();
  const onlineWrites = new Map();
  let onlineRetry;
  let retryDelay = 1000;
  let keys = new Map();
  let keysUntil = 0;
  let keysPending;
  const cookie = (name, value, ms) => name + '=' + value + '; Path=' + root + '; HttpOnly; SameSite=Lax; Max-Age=' +
    Math.floor(ms / 1000) + (redirect?.protocol === 'https:' ? '; Secure' : '');
  const value = (req, name) => (req.headers.cookie ?? '').split(';').map(part => part.trim())
    .find(part => part.startsWith(name + '='))?.slice(name.length + 1);
  const accountKey = id => 'account-' + id;
  const sessionKey = id => 'session-' + id;
  async function session(req) {
    if (!enabled) return null;
    const token = value(req, sessionCookie);
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const sid = hash(token);
    const record = await store.get(sessionKey(sid));
    if (!record || record.expires <= clock()) return null;
    const user = await store.get(accountKey(record.id));
    return user && { sid, user };
  }

  function cleanFlows(now) {
    for (const [key, flow] of flows) if (flow.expires <= now) flows.delete(key);
  }

  function reply(res, status, data, cookies) {
    res.setHeader('Cache-Control', 'no-store');
    if (cookies) res.setHeader('Set-Cookie', cookies);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
  }

  function go(res, location, cookies) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (cookies) res.setHeader('Set-Cookie', cookies);
    res.writeHead(303, { Location: location });
    res.end();
  }

  async function keyFor(id) {
    if (keysUntil > clock()) return keys.get(id);
    keysPending ??= fetcher(endpoints.keys, { signal: AbortSignal.timeout(8000), redirect: 'error' }).then(async response => {
      if (!response.ok) throw new Error('Google keys unavailable');
      const data = await response.json();
      keys = new Map(data.keys.filter(key => key.kty === 'RSA' && key.kid && key.use === 'sig')
        .map(key => [key.kid, createPublicKey({ key, format: 'jwk' })]));
      keysUntil = clock() + 5 * 60_000;
    }).finally(() => { keysPending = null; });
    await keysPending;
    return keys.get(id);
  }

  function payload(user) {
    return {
      enabled, account: user ? { id: user.id, name: user.name, email: user.email } : null,
      initialized: Boolean(user?.data.initialized),
      profile: user?.data.profile, nickname: user?.data.nickname, preferences: user?.data.preferences,
      synced: user?.data.synced.slice(-512)
    };
  }

  async function persistOnline(id, result) {
    await store.update(accountKey(id), user => {
      if (user && profile.record(user.data.profile, { ...result, mode: 'pvp' })) {
        user.data.initialized = true;
        return user;
      }
    });
  }

  function retryOnlineWrites() {
    if (onlineRetry || !onlineWrites.size) return;
    onlineRetry = setTimeout(async () => {
      onlineRetry = null;
      for (const [key, entry] of onlineWrites) {
        try {
          await persistOnline(entry.id, entry.result);
          onlineWrites.delete(key);
        } catch { /* keep the verified result for a later retry */ }
      }
      retryDelay = onlineWrites.size ? Math.min(30_000, retryDelay * 2) : 1000;
      retryOnlineWrites();
    }, retryDelay);
    onlineRetry.unref?.();
  }

  async function recordOnline(id, result) {
    if (!enabled || !id || !/^[a-f0-9]{32}$/.test(id) || !result?.id) return;
    const key = id + ':' + result.id;
    try {
      await persistOnline(id, result);
      onlineWrites.delete(key);
    } catch (error) {
      onlineWrites.set(key, { id, result });
      retryOnlineWrites();
      console.warn('Account battle save deferred:', error.name);
    }
  }

  function hasProgress(value) {
    return value.xp > 0 || value.results?.length > 0 ||
      ['bot', 'pvp'].some(mode => Object.values(value[mode] ?? {}).some(stat => stat.wins || stat.losses));
  }

  function adoptGuest(user, input) {
    const { data } = user;
    if (data.initialized) return;
    if (!hasProgress(data.profile)) {
      const imported = initialProfile(input.profile, user.id, clock());
      if (data.profile.avatar !== 'captain') imported.avatar = data.profile.avatar;
      imported.nicknameChanged = Math.max(imported.nicknameChanged ?? 0, data.profile.nicknameChanged ?? 0) || null;
      data.profile = imported;
    }
    data.nickname ||= nickname(input.nickname);
    for (const [key, value] of Object.entries(input.preferences ?? {})) {
      if (preference(key, value) && !Object.hasOwn(data.preferences, key)) data.preferences[key] = value;
    }
    data.initialized = true;
  }

  function hasGuestSnapshot(input) {
    return Boolean(input && (typeof input.profile === 'string' || nickname(input.nickname) ||
      Object.entries(input.preferences ?? {}).some(([key, value]) => preference(key, value))));
  }

  async function readBody(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size <= 750_000) chunks.push(chunk);
    }
    if (size > 750_000) return { status: 413, error: 'Профиль слишком большой.' };
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      return body && typeof body === 'object' && !Array.isArray(body) ? { body } : { status: 400 };
    } catch { return { status: 400 }; }
  }

  const sameOrigin = req => Boolean(redirect && req.headers.origin === redirect.origin &&
    req.headers['sec-fetch-site'] !== 'cross-site' &&
    req.headers['content-type']?.split(';')[0] === 'application/json');

  function apply(user, input) {
    const { data } = user;
    if (!Array.isArray(input.operations) || input.operations.length > 16) return false;
    const synced = new Set(data.synced);
    for (const op of input.operations) {
      if (!op || typeof op.id !== 'string' || !/^[a-zA-Z0-9_-]{16,90}$/.test(op.id)) continue;
      if (synced.has(op.id)) continue;
      if (op.type === 'import') {
        if (!data.initialized && hasGuestSnapshot(op)) adoptGuest(user, op);
      } else if (op.type === 'nickname') {
        const name = nickname(op.value);
        if (name && name !== data.nickname && (!data.nickname || clock() >= profile.nextNicknameChange(data.profile))) {
          data.nickname = name;
          data.profile.nicknameChanged = clock();
          data.initialized = true;
        }
      } else if (op.type === 'avatar' && typeof op.value === 'string' && Object.hasOwn(profile.avatars, op.value)) {
        data.profile.avatar = op.value;
        data.initialized = true;
      } else if (op.type === 'preference' && preference(op.key, op.value)) {
        data.preferences[op.key] = op.value;
        data.initialized = true;
      } else if (op.type === 'bot' && typeof op.won === 'boolean' && typeof op.rank === 'string') {
        if (Object.hasOwn(profile.defaultRewards.bot, op.rank)) {
          if (profile.record(data.profile, { id: op.id, mode: 'bot', rank: op.rank, won: op.won,
            reward: profile.rewardFor(botRewards(), 'bot', op.rank, op.won) })) data.initialized = true;
        }
      }
      data.synced.push(op.id);
      synced.add(op.id);
    }
    return true;
  }

  async function handle(req, res, route, query) {
    if (!['/api/account', '/api/account/logout', '/auth/google', '/auth/google/callback'].includes(route)) return false;
    if (route === '/auth/google' && ['GET', 'POST'].includes(req.method)) {
      const prepare = req.method === 'POST';
      if (!enabled) {
        if (prepare) reply(res, 503, { error: 'Вход через Google не настроен.' });
        else go(res, root + '?account=unavailable');
        return true;
      }
      if (req.headers.host?.toLowerCase() !== redirect.host.toLowerCase()) {
        if (prepare) reply(res, 409, { error: 'Откройте игру на основном адресе сервера.' });
        else go(res, redirect.origin + root + 'auth/google');
        return true;
      }
      let guest;
      if (prepare) {
        if (!sameOrigin(req)) { reply(res, 403, { error: 'Откройте профиль на адресе игрового сервера.' }); return true; }
        const parsed = await readBody(req);
        if (!parsed.body) { reply(res, parsed.status, { error: parsed.error }); return true; }
        if (hasGuestSnapshot(parsed.body)) guest = parsed.body;
      }
      try { await store.check?.(); }
      catch {
        if (prepare) reply(res, 503, { error: 'Хранилище аккаунтов временно недоступно. Гостевой прогресс сохранён.' });
        else go(res, root + '?account=failed');
        return true;
      }
      const now = clock();
      cleanFlows(now);
      if (flows.size >= 500) { reply(res, 503, { error: 'Попробуйте войти через минуту.' }); return true; }
      const state = random();
      const verifier = random();
      const nonce = random();
      flows.set(state, { verifier, nonce, guest, expires: now + flowAge });
      const url = new URL(endpoints.authorize);
      url.search = new URLSearchParams({
        client_id: clientId, redirect_uri: redirect.href, response_type: 'code', scope: 'openid email profile',
        state, nonce, code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256', prompt: 'select_account'
      }).toString();
      const flowHeader = cookie(flowCookie, state, flowAge);
      if (prepare) reply(res, 200, { url: url.href }, flowHeader);
      else go(res, url.href, flowHeader);
      return true;
    }
    if (route === '/auth/google/callback' && req.method === 'GET') {
      const gone = cookie(flowCookie, '', 0);
      const state = query.get('state');
      const flow = enabled && state === value(req, flowCookie) ? flows.get(state) : null;
      const code = query.get('code');
      if (!flow || flow.expires <= clock() || !code || code.length > 2000 || query.has('error')) {
        if (flow) flows.delete(state);
        go(res, root + '?account=failed', gone);
        return true;
      }
      flows.delete(state);
      let step = 'token exchange';
      try {
        const response = await fetcher(endpoints.token, {
          method: 'POST', signal: AbortSignal.timeout(10_000), redirect: 'error',
          body: new URLSearchParams({ code, client_id: clientId, client_secret: secret,
            redirect_uri: redirect.href, grant_type: 'authorization_code', code_verifier: flow.verifier })
        });
        if (!response.ok) throw new Error('Google authorization exchange failed');
        const { id_token } = await response.json();
        step = 'identity verification';
        const claims = await verifyGoogle(id_token, { clientId, nonce: flow.nonce, keyFor, now: clock() });
        const id = hash('google:' + claims.sub).slice(0, 32);
        step = 'profile storage';
        await store.update(accountKey(id), current => {
          const user = {
            id, name: clean(claims.name, 100), email: claims.email_verified === true ? clean(claims.email, 254) : '',
            data: current?.data ?? { profile: initialProfile(null, id, clock()), nickname: '', preferences: {}, synced: [], initialized: false }
          };
          // Save the initial guest snapshot before issuing the Google session.
          if (flow.guest && !user.data.initialized) adoptGuest(user, flow.guest);
          return user;
        });
        step = 'session storage';
        const old = await session(req);
        if (old) await store.remove(sessionKey(old.sid));
        const token = random();
        await store.put(sessionKey(hash(token)), { id, expires: clock() + sessionAge }, sessionAge / 1000);
        go(res, root + '?account=ok', [gone, cookie(sessionCookie, token, sessionAge)]);
      } catch {
        console.warn('Google sign-in failed during ' + step);
        go(res, root + '?account=failed', gone);
      }
      return true;
    }
    if (route === '/api/account' && req.method === 'GET') {
      reply(res, 200, payload((await session(req))?.user));
      return true;
    }
    if (req.method !== 'POST' || !route.startsWith('/api/account')) { reply(res, 405, {}); return true; }
    if (!sameOrigin(req)) {
      reply(res, 403, { error: 'Откройте профиль на адресе игрового сервера.' });
      return true;
    }
    const current = await session(req);
    if (!current) { reply(res, 401, { error: 'Войдите в аккаунт заново.' }); return true; }
    const parsed = await readBody(req);
    if (!parsed.body) { reply(res, parsed.status, { error: parsed.error }); return true; }
    const body = parsed.body;
    if (body.accountId !== current.user.id) {
      reply(res, 409, { error: 'Аккаунт в браузере изменился. Обновляем профиль.' });
      return true;
    }
    if (route === '/api/account/logout') {
      await store.remove(sessionKey(current.sid));
      reply(res, 200, { ok: true }, cookie(sessionCookie, '', 0));
      return true;
    }
    const user = await store.update(accountKey(current.user.id), saved => {
      if (saved && apply(saved, body)) return saved;
    });
    if (!user) { reply(res, 422, { error: 'Некорректное обновление профиля.' }); return true; }
    reply(res, 200, payload(user));
    return true;
  }
  return { handle, session, recordOnline };
}

module.exports = { createAccounts, verifyGoogle };
