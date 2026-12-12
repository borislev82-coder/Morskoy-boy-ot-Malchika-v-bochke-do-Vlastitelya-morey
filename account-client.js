'use strict';

(() => {
  const profileKey = 'captain_profile_v1';
  const nicknameKey = 'captain_hub_nickname';
  const isPreference = key => key === 'captain_board_view' || key.startsWith('captain-sectors:');
  const watched = key => key === profileKey || key === nicknameKey || isPreference(key);
  const guest = {
    getItem(key) { try { return localStorage.getItem(key); } catch { return null; } },
    setItem(key, value) { try { localStorage.setItem(key, value); } catch {} },
    removeItem(key) { try { localStorage.removeItem(key); } catch {} }
  };
  const newId = () => globalThis.crypto?.randomUUID?.() ??
    Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  let data = { enabled: false, account: null };
  let pending = [];
  let inFlight = null;
  let timer;
  let error = '';
  let retry = 1000;
  let interval;
  let sequence = 0;
  const notify = () => window.dispatchEvent(new Event('captain-account-change'));
  const outbox = id => 'captain-account-outbox:' + id + ':';

  function restoreQueue(id) {
    const prefix = outbox(id);
    try {
      return Object.keys(localStorage).filter(key => key.startsWith(prefix))
        .map(key => JSON.parse(guest.getItem(key))).filter(Boolean).sort((a, b) => a.queuedAt - b.queuedAt);
    } catch { return []; }
  }

  function acknowledge(id, operations) {
    for (const operation of operations) guest.removeItem(outbox(id) + operation);
  }

  function applyOptimistic(op) {
    const { profile, preferences } = data;
    if (op.type === 'avatar') profile.avatar = op.value;
    if (op.type === 'nickname') {
      data.nickname = op.value;
      profile.nicknameChanged = op.at;
    }
    if (op.type === 'preference') preferences[op.key] = op.value;
    if (op.type === 'bot') window.captainProfile.record(profile, { ...op, mode: 'bot' });
  }

  function accept(next) {
    sequence++;
    if (data.account?.id !== next.account?.id) pending = next.account ? restoreQueue(next.account.id) : [];
    data = next;
    if (data.account) {
      const saved = new Set(data.synced ?? []);
      acknowledge(data.account.id, saved);
      pending = pending.filter(op => !saved.has(op.id));
      pending.forEach(applyOptimistic);
    }
    notify();
  }

  function queue(operation, optimistic = false) {
    if (!data.account) return;
    const op = { id: newId(), queuedAt: Date.now(), ...operation };
    pending.push(op);
    guest.setItem(outbox(data.account.id) + op.id, JSON.stringify(op));
    if (optimistic) applyOptimistic(op);
    clearTimeout(timer);
    timer = setTimeout(flush, 140);
    notify();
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

  async function request(method, route = '', body) {
    const response = await fetch('./api/account' + route, {
      method, cache: 'no-store', signal: AbortSignal.timeout(8500),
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
    inFlight = (async () => {
      try {
        const next = await request('POST', '', { operations });
        if (data.account?.id === id && next.account?.id === id) {
          acknowledge(id, sent);
          pending = pending.filter(op => !sent.has(op.id));
          error = '';
          retry = 1000;
          accept(next);
        }
        return true;
      } catch (reason) {
        error = reason.message;
        retry = Math.min(30_000, retry * 2);
        if (reason.status === 401 && data.account?.id === id) accept({ enabled: true, account: null });
        else notify();
        return false;
      } finally {
        inFlight = null;
        schedule();
      }
    })();
    return inFlight;
  }

  async function refresh() {
    if (location.protocol === 'file:' || inFlight) return;
    const requested = sequence;
    try {
      const next = await request('GET');
      if (inFlight || requested !== sequence) return;
      error = '';
      accept(next);
      if (next.account && !next.initialized && !pending.some(op => op.type === 'import')) {
        const preferences = {};
        try {
          for (const key of Object.keys(localStorage)) {
            if (isPreference(key)) preferences[key] = guest.getItem(key);
          }
        } catch {}
        queue({ type: 'import', profile: guest.getItem(profileKey), nickname: guest.getItem(nicknameKey), preferences });
      }
    } catch {
      if (!data.account) {
        error = 'Сервер аккаунтов недоступен.';
        notify();
      }
    }
  }

  window.captainAccount = {
    storage,
    get info() { return { account: data.account, enabled: data.enabled, pending: pending.length, error }; },
    async start() {
      await refresh();
      if (data.account && pending.length) await flush();
      interval ??= setInterval(() => { if (!document.hidden) refresh(); }, 15_000);
      addEventListener('online', () => { if (pending.length) flush(); else refresh(); });
    },
    record(result) {
      if (!data.account) return;
      if (result.mode === 'bot') queue({ type: 'bot', id: result.id || newId(), rank: result.rank, won: result.won });
      else refresh();
    },
    async logout() {
      while (pending.length) {
        if (!await flush()) return false;
      }
      try {
        await request('POST', '/logout');
        accept({ enabled: data.enabled, account: null });
        return true;
      } catch (reason) {
        error = reason.message;
        notify();
        return false;
      }
    }
  };
})();
