'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { createHash, generateKeyPairSync, sign } = require('node:crypto');
const { createAccounts, verifyGoogle } = require('../accounts');

const clock = () => Date.parse('2026-12-12T10:00:00Z');
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-signing-key', use: 'sig' };
const clientId = 'captain-test.apps.googleusercontent.com';

function idToken(nonce, sub = 'captain-a', options = {}) {
  const encode = object => Buffer.from(JSON.stringify(object)).toString('base64url');
  const header = encode({ alg: 'RS256', kid: jwk.kid });
  const payload = encode({
    iss: 'https://accounts.google.com', sub, aud: clientId, nonce, exp: clock() / 1000 + 900,
    iat: clock() / 1000, name: 'Капитан Тест', email: 'captain@example.test', email_verified: true, ...options
  });
  const message = header + '.' + payload;
  return message + '.' + sign('RSA-SHA256', Buffer.from(message), privateKey).toString('base64url');
}

test('Google identity binding verifies signature, audience, nonce and expiration', async () => {
  const ctx = { clientId, nonce: 'expected', now: clock(), keyFor: async id => id === jwk.kid ? publicKey : null };
  assert.equal((await verifyGoogle(idToken('expected'), ctx)).sub, 'captain-a');
  await assert.rejects(verifyGoogle(idToken('different'), ctx), /claims/);
  await assert.rejects(verifyGoogle(idToken('expected', 'captain-b', { aud: 'other-client' }), ctx), /claims/);
  await assert.rejects(verifyGoogle(idToken('expected', 'captain-b', { exp: clock() / 1000 }), ctx), /claims/);
  const parts = idToken('expected').split('.');
  parts[2] = Buffer.alloc(256).toString('base64url');
  await assert.rejects(verifyGoogle(parts.join('.'), ctx), /signature/);
});

test('the real callback protocol, persistent sessions and separate players use the same account across devices', async t => {
  const directory = fs.mkdtempSync(path.join(process.env.CAPTAIN_TEST_TMP_DIR || os.tmpdir(), 'captain-test-account-'));
  let accounts;
  const flows = new Map();
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try { await accounts.handle(req, res, url.pathname, url.searchParams); }
    catch (error) { res.writeHead(500); res.end(error.message); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    for (const name of fs.readdirSync(directory)) fs.unlinkSync(path.join(directory, name));
    fs.rmdirSync(directory);
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const env = { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: 'test-only',
    GOOGLE_REDIRECT_URI: origin + '/auth/google/callback', ACCOUNTS_DIR: directory };
  let exchanges = 0;
  const fetcher = async (url, options) => {
    if (url.endsWith('/certs')) return Response.json({ keys: [jwk] });
    exchanges++;
    const flow = flows.get(options.body.get('code'));
    assert.ok(flow);
    assert.equal(options.body.get('redirect_uri'), env.GOOGLE_REDIRECT_URI);
    assert.equal(createHash('sha256').update(options.body.get('code_verifier')).digest('base64url'), flow.challenge);
    return Response.json({ id_token: idToken(flow.nonce, flow.sub) });
  };
  accounts = createAccounts({ env, fetcher, clock });

  const call = (route, { method = 'GET', cookie, operations, accountId, body, from = origin } = {}) =>
    fetch(origin + route, { method, redirect: 'manual', headers: { ...(cookie ? { Cookie: cookie } : {}),
      ...(method === 'POST' ? { Origin: from, 'Content-Type': 'application/json' } : {}) },
      ...(method === 'POST' ? { body: JSON.stringify(body ?? { operations, accountId }) } : {}) });
  async function signIn(code, sub, guest) {
    const begin = await call('/auth/google', guest ? { method: 'POST', body: guest } : {});
    const authorize = new URL(guest ? (await begin.json()).url : begin.headers.get('location'));
    assert.equal(authorize.hostname, 'accounts.google.com');
    assert.equal(authorize.searchParams.get('scope'), 'openid email profile');
    assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256');
    assert.match(begin.headers.get('set-cookie'), /HttpOnly/);
    const stateCookie = begin.headers.getSetCookie()[0].split(';')[0];
    const state = authorize.searchParams.get('state');
    flows.set(code, { nonce: authorize.searchParams.get('nonce'), challenge: authorize.searchParams.get('code_challenge'), sub });
    const callback = '/auth/google/callback?state=' + state + '&code=' + code;
    const denied = await call(callback);
    assert.match(denied.headers.get('location'), /failed/);
    const response = await call(callback, { cookie: stateCookie });
    assert.match(response.headers.get('location'), /account=ok/);
    assert.match((await call(callback, { cookie: stateCookie })).headers.get('location'), /failed/);
    return response.headers.getSetCookie().find(value => value.startsWith('captain_google_session=')).split(';')[0];
  }

  const first = await signIn('login-a', 'captain-a');
  const second = await signIn('login-b', 'captain-a');
  const another = await signIn('login-c', 'captain-b');
  assert.equal(exchanges, 3);
  const get = async cookie => (await call('/api/account', { cookie })).json();
  const identity = (await get(first)).account.id;
  assert.equal((await get(second)).account.id, identity);
  assert.notEqual((await get(another)).account.id, identity);
  const operations = [
    { id: 'import-identity-1', type: 'import', nickname: 'Старый капитан', profile: '{"xp":17}' },
    { id: 'avatar-operation-1', type: 'avatar', value: 'sailor' },
    { id: 'ship-view-update-1', type: 'preference', key: 'captain_board_view', value: 'scheme' },
    { id: 'legal-bot-battle-1', type: 'bot', rank: 'morskaya_svinka', won: true }
  ];
  assert.equal((await call('/api/account', { method: 'POST', cookie: first, operations, accountId: identity, from: 'http://other.invalid' })).status, 403);
  assert.equal((await call('/api/account', { method: 'POST', cookie: another, operations, accountId: identity })).status, 409);
  assert.equal((await call('/api/account', { method: 'POST', cookie: first, operations, accountId: identity })).status, 200);
  await call('/api/account', { method: 'POST', cookie: first, operations, accountId: identity });
  await accounts.recordOnline(identity, { id: 'server-battle-confirmed', rank: 'morskaya_svinka', won: true, opponent: { name: 'Капитан 2' } });
  let shared = await get(second);
  assert.equal(shared.nickname, 'Старый капитан');
  assert.equal(shared.profile.avatar, 'sailor');
  assert.equal(shared.preferences.captain_board_view, 'scheme');
  assert.equal(shared.profile.bot.morskaya_svinka.wins, 1);
  assert.equal(shared.profile.pvp.morskaya_svinka.wins, 1);
  assert.ok(shared.profile.xp > 17);
  assert.equal((await get(another)).profile.xp, 0);
  // Simulate a short account-store failure without losing the verified network result.
  const accountFile = path.join(directory, 'account-' + identity + '.json');
  const backup = accountFile + '.test-backup';
  fs.renameSync(accountFile, backup);
  fs.mkdirSync(accountFile);
  try {
    await accounts.recordOnline(identity, { id: 'server-battle-delayed', rank: 'morskaya_svinka', won: true, opponent: { name: 'Капитан 3' } });
  } finally {
    fs.rmdirSync(accountFile);
    fs.renameSync(backup, accountFile);
  }
  for (let attempt = 0; attempt < 25; attempt++) {
    shared = await get(second);
    if (shared.profile.pvp.morskaya_svinka.wins === 2) break;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  assert.equal(shared.profile.pvp.morskaya_svinka.wins, 2);
  await accounts.recordOnline(identity, { id: 'server-battle-delayed', rank: 'morskaya_svinka', won: true });
  assert.equal((await get(first)).profile.pvp.morskaya_svinka.wins, 2);

  const migrated = await signIn('login-d', 'captain-d', {
    profile: JSON.stringify({ xp: 73.5, rating: { points: 125, exponent: null },
      avatar: 'sailor', results: ['old-local-battle'], bot: { morskaya_svinka: { wins: 3, losses: 1, streak: 2, history: [-1, 1, 2] } } }),
    nickname: 'Старый профиль', preferences: { captain_board_view: '3d' }
  });
  const imported = await get(migrated);
  assert.equal(imported.initialized, true);
  assert.equal(imported.profile.xp, 73.5);
  assert.equal(imported.profile.rating.points, 125);
  assert.equal(imported.profile.avatar, 'sailor');
  assert.equal(imported.profile.bot.morskaya_svinka.wins, 3);
  assert.equal(imported.nickname, 'Старый профиль');
  assert.equal(imported.preferences.captain_board_view, '3d');
  const nextDevice = await signIn('login-e', 'captain-d', { profile: '{"xp":999}', nickname: 'Другой гость' });
  assert.deepEqual((await get(nextDevice)).profile, imported.profile);
  assert.equal((await get(nextDevice)).nickname, imported.nickname);
  assert.equal((await call('/api/account', { method: 'POST', cookie: nextDevice, accountId: imported.account.id,
    operations: [{ id: 'retry-migration-0001', type: 'import', profile: '{"xp":1}', nickname: 'Гость' }] })).status, 200);
  assert.equal((await get(migrated)).profile.xp, 73.5);
  accounts = createAccounts({ env, fetcher, clock });
  assert.deepEqual((await get(second)).profile, shared.profile);
  assert.deepEqual((await get(nextDevice)).profile, imported.profile);
  assert.equal((await call('/api/account/logout', { method: 'POST', cookie: first, accountId: identity })).status, 200);
  assert.equal((await get(first)).account, null);
  assert.equal((await get(second)).account.id, identity);
});

test('Redis storage preserves simultaneous profile updates and expires sessions', async () => {
  const { redisStore } = require('../accounts-store');
  const data = new Map();
  const expiry = new Map();
  const fetcher = async (url, options) => {
    assert.equal(url.origin, 'https://redis.example');
    assert.equal(options.headers.Authorization, 'Bearer test-key');
    const [verb, ...args] = JSON.parse(options.body);
    let result;
    switch (verb) {
      case 'PING': result = 'PONG'; break;
      case 'GET': result = data.get(args[0]) ?? null; break;
      case 'SET':
        data.set(args[0], args[1]);
        if (args[2] === 'EX') expiry.set(args[0], args[3]);
        result = 'OK';
        break;
      case 'EVAL': {
        const [, keyCount, key, expected, value] = args;
        assert.equal(keyCount, 1);
        assert.notEqual(expected, '', 'The REST compare argument must be nonempty');
        result = (data.get(key) ?? 'null') === expected ? 1 : 0;
        if (result) data.set(key, value);
        break;
      }
      case 'DEL': result = Number(data.delete(args[0])); break;
      default: throw new Error('Unexpected storage command');
    }
    return Response.json({ result });
  };
  const storage = () => redisStore('https://redis.example', 'test-key', fetcher);
  const first = storage();
  const second = storage();
  assert.equal(await first.check(), 'PONG');
  await Promise.all([
    first.update('account-demo', record => ({ ...record, nickname: 'Янтарь' })),
    second.update('account-demo', record => ({ ...record, xp: 15 }))
  ]);
  assert.deepEqual(await storage().get('account-demo'), { nickname: 'Янтарь', xp: 15 });
  await first.put('session-demo', { id: 'demo' }, 90);
  assert.equal([...expiry.values()][0], 90);
  assert.deepEqual(await second.get('session-demo'), { id: 'demo' });
  await second.remove('session-demo');
  assert.equal(await first.get('session-demo'), null);
});
