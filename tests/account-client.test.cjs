'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { randomUUID, webcrypto } = require('node:crypto');
const profiles = require('../profile');

const source = fs.readFileSync(path.join(__dirname, '..', 'account-client.js'), 'utf8');
const id = 'a'.repeat(32);
const cacheKey = 'captain-account-cache-v1';
const profileKey = 'captain_profile_v1';

function storage(initial = {}) {
  const data = { ...initial };
  Object.defineProperties(data, {
    getItem: { value: key => Object.hasOwn(data, key) ? data[key] : null },
    setItem: { value: (key, value) => { data[key] = String(value); } },
    removeItem: { value: key => { delete data[key]; } }
  });
  return data;
}
function cloudProfile() {
  const profile = profiles.read({ getItem: () => null });
  profile.id = id;
  profile.xp = 42;
  return { enabled: true, account: { id, name: 'Капитан' }, initialized: true,
    profile, nickname: 'Борис', preferences: { captain_board_view: '3d' }, synced: [] };
}

function runBrowser(localStorage, fetch, search = '') {
  const location = { protocol: 'https:', search, assign(url) { this.assigned = url; } };
  const window = { captainProfile: profiles, dispatchEvent() {} };
  vm.runInNewContext(source, {
    window, localStorage, fetch, location, URLSearchParams, URL, AbortSignal, Event,
    crypto: { randomUUID, getRandomValues: value => webcrypto.getRandomValues(value) },
    Date, document: { hidden: false, addEventListener() {} }, addEventListener() {},
    setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1
  });
  return { account: window.captainAccount, location };
}

test('Google login sends the local guest snapshot before leaving the page', async () => {
  const raw = JSON.stringify({ xp: 18.25, avatar: 'sailor' });
  const local = storage({ [profileKey]: raw, captain_hub_nickname: 'Гость', captain_board_view: 'scheme' });
  const { account, location } = runBrowser(local, async (route, opts) => {
    if (route === './api/account') return Response.json({ enabled: true, account: null });
    assert.equal(route, './auth/google');
    assert.equal(opts.method, 'POST');
    assert.deepEqual(JSON.parse(opts.body), { profile: raw, nickname: 'Гость', preferences: { captain_board_view: 'scheme' } });
    return Response.json({ url: 'https://accounts.google.com/o/oauth2/v2/auth?state=demo' });
  });
  await account.start();
  assert.equal(await account.login(), true);
  assert.match(location.assigned, /^https:\/\/accounts\.google\.com\//);
  assert.equal(local.getItem(profileKey), raw);
});

test('cached account and durable outbox survive offline reload, then sync without counting the battle twice', async () => {
  const local = storage({ [cacheKey]: JSON.stringify({ ...cloudProfile(), lastSync: 1234 }) });
  const offline = runBrowser(local, async () => { throw new Error('Offline'); });
  await offline.account.start();
  assert.equal(offline.account.info.account.id, id);
  assert.equal(profiles.read(offline.account.storage).xp, 42);
  assert.match(offline.account.info.error, /Нет связи/);
  const result = { id: 'offline-bot-battle-001', mode: 'bot', rank: 'morskaya_svinka', won: true };
  assert.equal(offline.account.record(result), true);
  assert.equal(offline.account.record(result), false);
  assert.ok(profiles.read(offline.account.storage).xp > 42);
  assert.equal(Object.keys(local).filter(key => key.includes('outbox:')).length, 1);
  const canonical = cloudProfile();
  const connect = async (route, opts) => {
    assert.equal(route, './api/account');
    if (opts.method === 'POST') {
      const body = JSON.parse(opts.body);
      assert.equal(body.accountId, id);
      for (const op of body.operations) {
        if (canonical.synced.includes(op.id)) continue;
        profiles.record(canonical.profile, { ...op, mode: 'bot' });
        canonical.synced.push(op.id);
      }
    }
    return Response.json(canonical);
  };
  const resumed = runBrowser(local, connect);
  await resumed.account.start();
  const saved = profiles.read(resumed.account.storage);
  assert.equal(saved.bot.morskaya_svinka.wins, 1);
  assert.equal(resumed.account.info.pending, 0);
  assert.equal(Object.keys(local).filter(key => key.includes('outbox:')).length, 0);
  const reloaded = runBrowser(local, connect);
  await reloaded.account.start();
  assert.equal(profiles.read(reloaded.account.storage).xp, saved.xp);
  assert.equal(profiles.read(reloaded.account.storage).bot.morskaya_svinka.wins, 1);
});

test('a different account does not consume the previous account outbox', async () => {
  const op = { id: 'previous-account-op-01', type: 'bot', rank: 'morskaya_svinka', won: true, queuedAt: 1 };
  const key = 'captain-account-outbox:' + id + ':' + op.id;
  const local = storage({ [cacheKey]: JSON.stringify({ ...cloudProfile(), lastSync: 1234 }), [key]: JSON.stringify(op) });
  const next = cloudProfile();
  next.account.id = 'b'.repeat(32);
  next.profile.id = next.account.id;
  next.profile.xp = 11;
  const { account } = runBrowser(local, async (route, opts) => {
    assert.equal(opts.method, 'GET');
    return Response.json(next);
  }, '?account=ok');
  await account.start();
  assert.equal(account.info.account.id, next.account.id);
  assert.equal(profiles.read(account.storage).xp, 11);
  assert.equal(account.info.pending, 0);
  assert.ok(local.getItem(key));
});
