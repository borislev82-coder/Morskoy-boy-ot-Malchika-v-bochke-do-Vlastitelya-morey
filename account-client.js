'use strict';

(() => {
  const profileKey = 'captain_profile_v1';
  const nicknameKey = 'captain_hub_nickname';
  const cacheKey = 'captain-account-cache-v1';
  const isPreference = key => key === 'captain_board_view' || key.startsWith('captain-sectors:');
  const watched = key => key === profileKey || key === nicknameKey || isPreference(key);
  const guest = {
    getItem(key) { try { return localStorage.getItem(key); } catch { return null; } },
    setItem(key, value) { try { localStorage.setItem(key, value); return true; } catch { return false; } },
    removeItem(key) { try { localStorage.removeItem(key); } catch {} }
  };
  const newId = () => globalThis.crypto?.randomUUID?.() ??
    Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  let data = { enabled: false, account: null };
  let pending = [];
  let inFlight = null;
  let refreshFlight = null;
  let timer;
  let error = '';
  let retry = 1000;
  let interval;
  let sequence = 0;
  let ready = false;
  let lastSync = null;
  const notify = () => window.dispatchEvent(new Event('captain-account-change'));
  const outbox = id => 'captain-account-outbox:' + id + ':';

  function guestSnapshot() {
    const preferences = {};
    try {
      for (const key of Object.keys(localStorage)) {
        if (isPreference(key)) preferences[key] = guest.getItem(key);
      }
    } catch {}
    return { profile: guest.getItem(profileKey), nickname: guest.getItem(nicknameKey), preferences };
  }

  function hasGuest(snapshot) {
    return Boolean(snapshot.profile || snapshot.nickname || Object.keys(snapshot.preferences).length);
  }

  function restoreQueue(id) {
    const prefix = outbox(id);
    try {
      return Object.keys(localStorage).filter(key => key.startsWith(prefix))
        .map(key => { try { return JSON.parse(guest.getItem(key)); } catch { return null; } })
        .filter(op => op && typeof op.id === 'string')
        .sort((a, b) => Number(b.type === 'import') - Number(a.type === 'import') || a.queuedAt - b.queuedAt);
    } catch { return []; }
  }

  function acknowledge(id, operations) {
    for (const operation of operations) guest.removeItem(outbox(id) + operation);
  }

  function addOperation(operation) {
    const op = { id: newId(), queuedAt: Date.now(), ...operation };
    if (pending.some(existing => existing.id === op.id)) return null;
    if (!guest.setItem(outbox(data.account.id) + op.id, JSON.stringify(op))) {
      error = 'Локальное резервное сохранение недоступно. Не закрывайте вкладку до синхронизации.';
    }
    pending.push(op);
    return op;
  }

  function applyOptimistic(op) {
    if (op.type === 'import') {
      if (!data.initialized) {
        const imported = window.captainProfile.read({ getItem: () => op.profile });
        const existingProgress = data.profile.xp > 0 || data.profile.results?.length ||
          ['bot', 'pvp'].some(mode => Object.values(data.profile[mode] ?? {}).some(stat => stat.wins || stat.losses));
        if (!existingProgress) data.profile = { ...imported, id: data.account.id };
        data.nickname ||= op.nickname || '';
        data.preferences = { ...op.preferences, ...data.preferences };
      }
      return;
    }
    const { profile, preferences } = data;
    if (op.type === 'avatar') profile.avatar = op.value;
    if (op.type === 'nickname') {
      data.nickname = op.value;
      profile.nicknameChanged = op.at;
    }
    if (op.type === 'preference') preferences[op.key] = op.value;
    if (op.type === 'bot') window.captainProfile.record(profile, { ...op, mode: 'bot' });
  }

  function accept(next, fromCache = false) {
    sequence++;
    const id = next.account?.id;
    if (id !== data.account?.id) pending = [];
    // Cache only the acknowledged state, then replay pending changes.
    if (!fromCache) {
      lastSync = id ? Date.now() : null;
      if (id) {
        const { account, ...profileData } = next;
        guest.setItem(cacheKey, JSON.stringify({ ...profileData,
          account: { id: account.id, name: account.name }, lastSync }));
      } else guest.removeItem(cacheKey);
    }
    data = next;
    if (id) {
      const saved = new Set(data.synced ?? []);
      acknowledge(id, saved);
      pending = [...new Map([...restoreQueue(id), ...pending].map(op => [op.id, op])).values()]
        .filter(op => !saved.has(op.id))
        .sort((a, b) => Number(b.type === 'import') - Number(a.type === 'import') || a.queuedAt - b.queuedAt);
      // Compatibility with earlier sign-in flows.
      if (!fromCache && !data.initialized && !pending.some(op => op.type === 'import')) {
        const snapshot = guestSnapshot();
        if (hasGuest(snapshot)) addOperation({ type: 'import', ...snapshot });
        pending.sort((a, b) => Number(b.type === 'import') - Number(a.type === 'import') || a.queuedAt - b.queuedAt);
      }
      pending.forEach(applyOptimistic);
    }
    schedule();
    notify();
  }

  function restoreCache() {
    try {
      const saved = JSON.parse(guest.getItem(cacheKey));
      if (!saved?.account || !/^[a-f0-9]{32}$/.test(saved.account.id) ||
          !saved.profile || saved.profile.id !== saved.account.id || !saved.preferences) return;
      lastSync = saved.lastSync ?? null;
      accept(saved, true);
    } catch {}
  }

  function queue(operation, optimistic = false) {
    if (!data.account) return false;
    const op = addOperation(operation);
    if (!op) return false;
    if (optimistic) applyOptimistic(op);
    clearTimeout(timer);
    timer = setTimeout(flush, 140);
    notify();
    return true;
  }

  const storage = {
    getItem(key) {
      if (!data.account || !watched(key)) return guest.getItem(key);
      if (key === profileKey) return JSON.stringify(data.profile);
      if (key === nicknameKey) return data.nickname || null;
      return data.preferences[key] ?? null;
    },
    setItem(key, value) {
      if (!data.account || !watched(key)) { guest.setItem(key, value); return; }
      if (key === profileKey) {
        const update = JSON.parse(value);
        const avatarChanged = update.avatar !== data.profile.avatar;
        data.profile = update;
        if (avatarChanged) queue({ type: 'avatar', value: update.avatar });
      } else if (key === nicknameKey) {
        queue({ type: 'nickname', value, at: Date.now() }, true);
      } else {
        queue({ type: 'preference', key, value }, true);
      }
    }
  };

  async function request(method, path, body) {
    const response = await fetch(path, {
      method, cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(8500),
      ...(method === 'POST' ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) } : {})
    });
    if (!response.ok) {
      const information = await response.json().catch(() => ({}));
      throw Object.assign(new Error(information.error || 'Сохранение временно недоступно.'), { status: response.status });
    }
    return response.json();
  }

  function schedule() {
    clearTimeout(timer);
    if (data.account && pending.length) timer = setTimeout(flush, retry);
  }

  async function flush() {
    if (!data.account || !pending.length) return true;
    if (inFlight) return inFlight;
    const operations = pending.slice(0, 16);
    const sent = new Set(operations.map(op => op.id));
    const id = data.account.id;
    let refreshNeeded = false;
    inFlight = (async () => {
      try {
        const next = await request('POST', './api/account', { accountId: id, operations });
        if (data.account?.id === id && next.account?.id === id) {
          const confirmed = new Set(next.synced ?? []);
          const received = [...sent].filter(op => confirmed.has(op));
          acknowledge(id, received);
          pending = pending.filter(op => !confirmed.has(op.id));
          error = received.length === sent.size ? '' : 'Ожидаем подтверждения сохранения.';
          retry = received.length === sent.size ? 1000 : Math.min(30_000, retry * 2);
          accept(next);
          return received.length === sent.size;
        }
        refreshNeeded = true;
        return false;
      } catch (reason) {
        error = reason.message;
        retry = Math.min(30_000, retry * 2);
        if ([401, 409].includes(reason.status)) refreshNeeded = true;
        notify();
        return false;
      } finally {
        inFlight = null;
        if (refreshNeeded) await refresh();
        schedule();
      }
    })();
    return inFlight;
  }

  async function refresh() {
    if (location.protocol === 'file:') { ready = true; notify(); return; }
    if (inFlight) return;
    if (refreshFlight) return refreshFlight;
    const requested = sequence;
    refreshFlight = (async () => {
      try {
        const next = await request('GET', './api/account');
        if (inFlight || requested !== sequence) return;
        const unsent = data.account && !next.account && pending.length;
        error = unsent ? 'Войдите в тот же аккаунт, чтобы отправить несохранённые изменения.' : '';
        retry = 1000;
        ready = true;
        accept(next);
      } catch {
        ready = true;
        const durable = data.account && pending.every(op => guest.getItem(outbox(data.account.id) + op.id) !== null);
        error = data.account
          ? (durable ? 'Нет связи с аккаунтом. Изменения сохранены на устройстве, синхронизация возобновится автоматически.'
            : 'Нет связи с аккаунтом и локальное сохранение недоступно. Не закрывайте вкладку.')
          : 'Сервер аккаунтов недоступен. Гостевой прогресс остаётся на устройстве.';
        notify();
        schedule();
      } finally {
        refreshFlight = null;
        ready = true;
      }
    })();
    return refreshFlight;
  }

  function resumeSync() {
    if (pending.length) flush();
    else refresh();
  }

  window.captainAccount = {
    storage,
    get info() { return { account: data.account, enabled: data.enabled, pending: pending.length, error, ready, lastSync }; },
    async start() {
      if (location.protocol !== 'file:' && new URLSearchParams(location.search).get('account') !== 'ok') restoreCache();
      await refresh();
      if (data.account && pending.length) await flush();
      interval ??= setInterval(() => { if (!document.hidden) resumeSync(); }, 10_000);
      addEventListener('online', resumeSync);
      addEventListener('focus', resumeSync);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) resumeSync(); });
      addEventListener('storage', event => {
        if (data.account && event.key?.startsWith(outbox(data.account.id))) {
          if (!inFlight) refresh();
        }
      });
    },
    async login() {
      if (!data.enabled || data.account) return false;
      try {
        const response = await request('POST', './auth/google', guestSnapshot());
        const url = new URL(response.url);
        if (url.origin !== 'https://accounts.google.com') throw new Error('Неверный адрес входа.');
        location.assign(url.href);
        return true;
      } catch (reason) {
        error = reason.message;
        notify();
        return false;
      }
    },
    record(result) {
      if (!data.account) return false;
      if (result.mode === 'bot') {
        if (result.id && data.profile.results.includes(result.id)) return false;
        return queue({ type: 'bot', id: result.id || newId(), rank: result.rank, won: result.won, reward: result.reward }, true);
      }
      if (result.mode === 'pvp') {
        const recorded = window.captainProfile.record(data.profile, result);
        refresh();
        return Boolean(recorded);
      }
      return false;
    },
    async logout() {
      while (pending.length) {
        if (!await flush()) return false;
      }
      const id = data.account?.id;
      if (!id) return false;
      try {
        await request('POST', './api/account/logout', { accountId: id });
        error = '';
        accept({ enabled: data.enabled, account: null });
        return true;
      } catch (reason) {
        error = reason.message;
        notify();
        if ([401, 409].includes(reason.status)) refresh();
        return false;
      }
    }
  };
})();
