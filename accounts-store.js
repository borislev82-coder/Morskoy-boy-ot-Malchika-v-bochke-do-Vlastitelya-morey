'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');

function diskStore(directory) {
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = key => path.join(directory, key + '.json');
  function get(key) {
    try { return JSON.parse(fs.readFileSync(file(key), 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; return null; }
  }
  function put(key, data) {
    const dest = file(key);
    const temp = dest + '.' + randomBytes(6).toString('hex') + '.tmp';
    try {
      fs.writeFileSync(temp, JSON.stringify(data), { mode: 0o600 });
      fs.renameSync(temp, dest);
    } finally { fs.rmSync(temp, { force: true }); }
  }
  return {
    get, put,
    remove: key => fs.rmSync(file(key), { force: true }),
    update(key, change) {
      const next = change(get(key));
      if (next !== undefined) put(key, next);
      return next;
    }
  };
}

const compareAndSet = [
  "local old = redis.call('GET', KEYS[1])",
  "if (old or 'null') == ARGV[1] then",
  "  redis.call('SET', KEYS[1], ARGV[2])",
  "  return 1",
  "end",
  "return 0"
].join('\n');

function redisStore(url, token, fetcher) {
  const endpoint = new URL(url);
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password ||
      endpoint.pathname !== '/' || endpoint.search || endpoint.hash) {
    throw new Error('ACCOUNTS_REDIS_URL must be an HTTPS origin');
  }
  const keyOf = key => 'captain-battleship:v1:' + key;
  async function command(...args) {
    const response = await fetcher(endpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(7500),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(args)
    });
    if (!response.ok) throw new Error('Account storage unavailable');
    const payload = await response.json();
    if (!Object.hasOwn(payload, 'result') || payload.error) throw new Error('Account storage rejected the request');
    return payload.result;
  }
  return {
    check: () => command('PING'),
    get: async key => JSON.parse(await command('GET', keyOf(key))),
    put: (key, data, ttl) => command('SET', keyOf(key), JSON.stringify(data), ...(ttl ? ['EX', ttl] : [])),
    remove: key => command('DEL', keyOf(key)),
    async update(key, change) {
      const remoteKey = keyOf(key);
      for (let attempt = 0; attempt < 5; attempt++) {
        const raw = await command('GET', remoteKey);
        const next = change(JSON.parse(raw));
        if (next === undefined) return undefined;
        if (await command('EVAL', compareAndSet, 1, remoteKey, raw ?? 'null', JSON.stringify(next))) return next;
      }
      throw new Error('Account update conflicted');
    }
  };
}

module.exports = { diskStore, redisStore };
