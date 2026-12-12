'use strict';

class RoomNetwork {
  constructor({ roomCode, playerName, rankId, create, publicRoom, profileId, playerProfile, variant, accessCode, sectors, onState, onStatus }) {
    Object.assign(this, { roomCode, playerName, rankId, create, publicRoom, profileId, playerProfile, variant, accessCode, sectors, onState, onStatus });
    this.shots = 0;
    this.connected = false;
  }

  async request(action, data = {}, keepalive = false) {
    const response = await fetch('./api/room', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: this.roomCode, token: this.token, round: this.round,
        cursor: { round: this.round, phase: this.phase, shots: this.shots },
        playerProfile: this.playerProfile, action, ...data
      }),
      signal: AbortSignal.timeout(8000),
      keepalive
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
      const error = new Error(response.status === 404
        ? 'Сервер комнат по этому адресу недоступен. Откройте игру по адресу из окна запущенного сервера.'
        : result?.error || 'По этому адресу игра не получила ответ сервера комнат.');
      error.status = response.status;
      throw error;
    }
    return result;
  }

  async connect() {
    if (this.busy || this.closed) return;
    this.busy = true;
    try {
      const { token, state, inviteBase } = await this.request(this.create ? 'create' : 'join', {
        name: this.playerName, rankId: this.rankId, publicRoom: this.publicRoom, profileId: this.profileId,
        variant: this.variant, accessCode: this.accessCode,
        sectors: this.create ? this.sectors : undefined
      });
      this.roomCode = state.code;
      this.inviteBase = inviteBase;
      this.token = token;
      if (this.closed) {
        this.request('leave', {}, true).catch(() => {});
        return;
      }
      this.accept(state);
      this.timer = setInterval(() => this.update(), 950);
    } catch (error) {
      if (!this.closed) this.report(error.status ? error.message : 'Сервер недоступен. Откройте адрес запущенного сервера.', true);
    } finally {
      this.busy = false;
    }
  }

  invitationUrl() {
    if (!this.connected) return null;
    const page = new URL(location.href);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(page.hostname);
    if (local && !this.inviteBase) return null;
    const url = new URL(this.inviteBase || ".", page);
    url.searchParams.set("room", this.roomCode);
    if (['algebra', 'special'].includes(this.variant)) url.searchParams.set('mode', this.variant);
    if (this.variant === 'special') url.searchParams.set('scenario', this.rankId);
    return url.href;
  }

  accept(state) {
    this.connected = true;
    this.statusText = null;
    this.round = state.round;
    if (this.variant === 'special') this.rankId = state.rankId;
    this.phase = state.phase;
    this.shots = state.shotCount;
    this.onState(state);
  }

  report(message, disconnected) {
    if (disconnected) this.connected = false;
    if (this.statusText === message) return;
    this.statusText = message;
    this.onStatus(message, disconnected);
  }

  async update(action = 'state', data = {}) {
    if (this.closed || !this.token || this.actionPending) return;
    if (action !== 'state' && this.poll) {
      const round = this.round;
      this.actionPending = true;
      try {
        await this.poll;
      } finally {
        this.actionPending = false;
      }
      if (this.closed || !this.token || round !== this.round) return;
    }
    if (this.busy) return;
    const request = this.performUpdate(action, data);
    if (action === 'state') this.poll = request;
    return request;
  }

  async performUpdate(action, data) {
    this.busy = true;
    try {
      const result = await this.request(action, data);
      if (this.closed) return;
      this.accept(result.state);
      return result;
    } catch (error) {
      if (this.closed) return;
      if (error.status === 401) {
        clearInterval(this.timer);
        this.token = null;
      }
      this.report(error.status ? error.message : 'Связь потеряна. Восстанавливаем подключение…', !error.status || error.status === 401);
    } finally {
      this.poll = null;
      this.busy = false;
    }
  }

  manualResync() {
    if (this.token) this.update();
    else this.connect();
  }

  disconnect() {
    this.closed = true;
    this.connected = false;
    clearInterval(this.timer);
    if (this.token) this.request('leave', {}, true).catch(() => {});
  }

  getChannelSummary() {
    return this.connected ? 'Сервер' : 'Ожидание связи';
  }
}
