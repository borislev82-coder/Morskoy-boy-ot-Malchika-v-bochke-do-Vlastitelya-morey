'use strict';

(() => {
  const rules = window.captainSpecial;
  const names = window.battleshipRules.SHAPE_TEMPLATES;
  const sea = ['#193f50', '#41383e', '#413d30', '#343c55'];
  const pennants = ['#65c3bc', '#df9a83', '#e0c378', '#aab2ef'];
  const cellName = (r, c) => String.fromCharCode(65 + c % 26) + (c >= 26 ? Math.floor(c / 26) + 1 : '') + '–' + (r + 1);

  class ChartView {
    constructor(canvas, choose) {
      this.canvas = canvas;
      this.choose = choose;
      this.layer = document.createElement('canvas');
      this.ctx = canvas.getContext('2d');
      this.effects = [];
      this.pointers = new Map();
      this.zoom = 1;
      this.x = this.y = 0;
      this.motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.dirty = true;
      this.bind();
      this.observer = new ResizeObserver(() => this.redraw(true));
      this.observer.observe(canvas);
      this.timer = setInterval(() => {
        if (!this.chart || document.hidden) return;
        if (this.effects.length || (this.boar && this.motion && this.boarVisible())) this.redraw();
      }, 90);
    }

    destroy() {
      clearInterval(this.timer);
      cancelAnimationFrame(this.frame);
      this.observer.disconnect();
      this.boar?.destroy();
    }

    configure(chart) {
      this.chart = chart;
      this.effects = [];
      this.boarStart = performance.now();
      if (chart.boar && !this.boar) this.boar = window.createSpecialBoar?.(() => this.restartBoar());
      this.canvas.dataset.model = chart.boar ? (this.boar ? chart.boar.carrier : 'marker') : 'none';
      this.reset();
    }

    restartBoar() {
      this.boarStart = performance.now();
      this.redraw();
    }

    setGrid(grid, slot) {
      if (this.grid === grid && this.slot === slot) return;
      this.grid = grid;
      this.slot = slot;
      this.redraw(true);
    }

    aim(at) {
      if (this.target === at) return;
      this.target = at;
      this.redraw();
    }

    shot(event) {
      if (event?.kind !== 'shot') return;
      this.effects.push({ ...event, since: performance.now() });
      this.redraw();
    }

    reset() {
      this.zoom = 1;
      this.x = this.y = 0;
      this.redraw(true);
    }

    focus(r, c, zoom = 5) {
      const n = this.chart.size;
      const fit = Math.max(1, Math.min(this.canvas.clientWidth, this.canvas.clientHeight) - 16) / n;
      this.zoom = zoom;
      this.x = (n / 2 - c - .5) * fit * zoom;
      this.y = (n / 2 - r - .5) * fit * zoom;
      this.clampPan();
      this.redraw(true);
    }

    zoomAt(factor, x, y) {
      if (!this.chart) return;
      const next = Math.max(1, Math.min(18, this.zoom * factor));
      const f = next / this.zoom;
      this.x += (x - this.width / 2 - this.x) * (1 - f);
      this.y += (y - this.height / 2 - this.y) * (1 - f);
      this.zoom = next;
      this.clampPan();
      this.redraw(true);
    }

    clampPan() {
      const edge = Math.max(0, (Math.min(this.width, this.height) - 16) * (this.zoom - 1) / 2 + 8);
      this.x = Math.max(-edge, Math.min(edge, this.x));
      this.y = Math.max(-edge, Math.min(edge, this.y));
    }

    bind() {
      const canvas = this.canvas;
      const point = event => {
        const box = canvas.getBoundingClientRect();
        return { x: event.clientX - box.left, y: event.clientY - box.top };
      };
      canvas.oncontextmenu = event => event.preventDefault();
      canvas.onwheel = event => {
        event.preventDefault();
        const { x, y } = point(event);
        this.zoomAt(Math.exp(-Math.max(-240, Math.min(240, event.deltaY)) * .0021), x, y);
      };
      canvas.onpointerdown = event => {
        if (![0, 2].includes(event.button)) return;
        const position = point(event);
        if (!this.pointers.size) this.dragged = false;
        this.pointers.set(event.pointerId, { ...position, original: position, pan: event.button === 2 });
        this.dragged ||= this.pointers.size > 1 || event.button === 2;
        canvas.setPointerCapture(event.pointerId);
      };
      canvas.onpointermove = event => {
        const known = this.pointers.get(event.pointerId);
        if (!known) return;
        const current = point(event);
        const dx = current.x - known.x;
        const dy = current.y - known.y;
        const other = [...this.pointers].find(([id]) => id !== event.pointerId)?.[1];
        if (other) {
          const before = Math.hypot(known.x - other.x, known.y - other.y);
          const after = Math.hypot(current.x - other.x, current.y - other.y);
          if (before > 4 && after > 4) this.zoomAt(after / before, (known.x + other.x) / 2, (known.y + other.y) / 2);
          this.x += dx / 2;
          this.y += dy / 2;
        } else if (known.pan) {
          this.x += dx;
          this.y += dy;
        }
        if (known.pan || other) {
          this.clampPan();
          this.redraw(true);
        }
        if (Math.hypot(current.x - known.original.x, current.y - known.original.y) > 7) this.dragged = true;
        Object.assign(known, current);
      };
      canvas.onpointerup = event => {
        if (!this.pointers.delete(event.pointerId) || this.dragged || !this.chart || !this.unit) return;
        const { x, y } = point(event);
        const r = Math.floor((y - this.top) / this.unit);
        const c = Math.floor((x - this.left) / this.unit);
        if (rules.index(this.chart, r, c) >= 0) this.choose(r, c);
      };
      canvas.onpointercancel = event => this.pointers.delete(event.pointerId);
      canvas.onlostpointercapture = event => this.pointers.delete(event.pointerId);
      canvas.onkeydown = event => {
        const delta = { ArrowUp: [0, 45], ArrowDown: [0, -45], ArrowLeft: [45, 0], ArrowRight: [-45, 0],
          w: [0, 45], s: [0, -45], a: [45, 0], d: [-45, 0] }[event.key];
        if (delta) {
          event.preventDefault();
          this.x += delta[0];
          this.y += delta[1];
          this.clampPan();
          this.redraw(true);
        } else if (event.key === '+' || event.key === '-') {
          event.preventDefault();
          this.zoomAt(event.key === '+' ? 1.3 : 1 / 1.3, this.width / 2, this.height / 2);
        }
      };
    }

    redraw(dirty = false) {
      this.dirty ||= dirty;
      if (this.frame) return;
      this.frame = requestAnimationFrame(now => {
        this.frame = null;
        this.draw(now);
      });
    }

    boarVisible() {
      const spot = this.chart.boar;
      if (!spot || !this.unit) return false;
      const x = this.left + (spot.c + spot.width / 2) * this.unit;
      const y = this.top + (spot.r + .5) * this.unit;
      return x + this.unit > 0 && x - this.unit < this.width && y + this.unit > 0 && y - this.unit < this.height;
    }

    drawBase(ratio) {
      const ctx = this.layer.getContext('2d');
      const { size, owner } = this.chart;
      const { unit, left, top, width, height } = this;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = '#101e27';
      ctx.fillRect(0, 0, width, height);
      const minC = Math.max(0, Math.floor(-left / unit));
      const minR = Math.max(0, Math.floor(-top / unit));
      const maxC = Math.min(size, Math.ceil((width - left) / unit));
      const maxR = Math.min(size, Math.ceil((height - top) / unit));
      for (let r = minR; r < maxR; r++) {
        let c = minC;
        while (c < maxC) {
          const slot = owner[r * size + c];
          let end = c + 1;
          while (end < maxC && owner[r * size + end] === slot) end++;
          ctx.fillStyle = slot < 0 ? '#315657' : sea[slot];
          ctx.fillRect(left + c * unit, top + r * unit, (end - c) * unit + .2, unit + .2);
          c = end;
        }
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, unit * size, unit * size);
      ctx.clip();
      const gleam = ctx.createLinearGradient(left, top, left + unit * size, top + unit * size);
      gleam.addColorStop(0, '#9fdad42e');
      gleam.addColorStop(.65, '#00000000');
      gleam.addColorStop(1, '#060e2747');
      ctx.fillStyle = gleam;
      ctx.fillRect(0, 0, width, height);
      if (unit >= 4) {
        ctx.beginPath();
        for (let c = minC; c <= maxC; c++) {
          ctx.moveTo(left + c * unit, top);
          ctx.lineTo(left + c * unit, top + size * unit);
        }
        for (let r = minR; r <= maxR; r++) {
          ctx.moveTo(left, top + r * unit);
          ctx.lineTo(left + size * unit, top + r * unit);
        }
        ctx.strokeStyle = '#e7e9df27';
        ctx.lineWidth = .7;
        ctx.stroke();
      }
      for (let r = minR; r < maxR; r++) {
        for (let c = minC; c < maxC; c++) {
          const at = r * size + c;
          const mark = Number(this.grid?.[at] ?? 0);
          if (!mark || mark === 6) continue;
          const x = left + c * unit;
          const y = top + r * unit;
          if (mark === 1 || mark === 4) {
            ctx.fillStyle = mark === 4 ? '#342423' : pennants[owner[at]];
            ctx.fillRect(x + unit * .2, y + unit * .2, unit * .6, unit * .6);
          } else if (mark === 3) {
            ctx.fillStyle = '#ffb06d';
            ctx.fillRect(x + unit * .24, y + unit * .24, unit * .52, unit * .52);
          } else {
            ctx.beginPath();
            ctx.arc(x + unit / 2, y + unit / 2, Math.max(.8, unit * (mark === 5 ? .095 : .19)), 0, Math.PI * 2);
            ctx.fillStyle = mark === 5 ? '#91bec4aa' : '#d1e8ee';
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }

    draw(now) {
      if (!this.chart || !this.canvas.clientWidth || !this.canvas.clientHeight) return;
      const ctx = this.ctx;
      const width = this.canvas.clientWidth;
      const height = this.canvas.clientHeight;
      const ratio = Math.min(2, devicePixelRatio || 1);
      if (width !== this.width || height !== this.height || ratio !== this.ratio) {
        this.width = width;
        this.height = height;
        this.ratio = ratio;
        this.canvas.width = this.layer.width = Math.round(width * ratio);
        this.canvas.height = this.layer.height = Math.round(height * ratio);
        this.clampPan();
        this.dirty = true;
      }
      if (this.dirty) {
        const n = this.chart.size;
        this.unit = Math.max(1, Math.min(width, height) - 16) / n * this.zoom;
        this.left = (width - this.unit * n) / 2 + this.x;
        this.top = (height - this.unit * n) / 2 + this.y;
        this.drawBase(ratio);
        this.dirty = false;
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.drawImage(this.layer, 0, 0, width, height);
      const { unit, left, top } = this;
      if (this.boarVisible()) {
        const spot = this.chart.boar;
        const x = left + (spot.c + spot.width / 2) * unit;
        const y = top + (spot.r + .5) * unit;
        const factor = spot.width === 2 ? 2.18 : 1.9;
        const frame = this.boar?.draw(spot.carrier, this.motion ? Math.max(0, now - this.boarStart) : 0, !this.motion);
        if (this.boar?.clip) this.canvas.dataset.animation = this.boar.clip;
        if (frame) ctx.drawImage(frame, x - unit * factor / 2, y - unit * factor / 2, unit * factor, unit * factor);
        else {
          ctx.fillStyle = '#e3ca8e';
          ctx.beginPath();
          ctx.arc(x, y, Math.max(2, unit * .26), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (Number.isInteger(this.target) && this.target >= 0) {
        const r = Math.floor(this.target / this.chart.size);
        const c = this.target % this.chart.size;
        ctx.strokeStyle = '#fff1b7';
        ctx.lineWidth = 2;
        ctx.strokeRect(left + c * unit + 1, top + r * unit + 1, Math.max(1, unit - 2), Math.max(1, unit - 2));
      }
      this.effects = this.effects.filter(effect => this.motion && now - effect.since < 620);
      for (const event of this.effects) {
        const part = Math.max(0, (now - event.since) / 620);
        const x = left + (event.c + .5) * unit;
        const y = top + (event.r + .5) * unit;
        ctx.globalAlpha = 1 - part;
        ctx.fillStyle = event.outcome === 'miss' ? '#d3f5f8' : '#ffd28c';
        const spread = unit * (.17 + part * .52);
        ctx.beginPath();
        ctx.arc(x, y, Math.max(1, spread), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  class SpecialGame {
    constructor({ network, rankId, sectors, playerName, onExit }) {
      this.root = document.getElementById('battleship-root');
      this.network = network;
      this.onExit = onExit;
      this.playerName = playerName;
      this.variant = 'special';
      this.mount();
      const config = rules.scenario(rankId);
      if (!network) this.practice(config, 0, sectors);
      else this.configure(config, 0, sectors);
      this.render();
    }

    mount() {
      this.root.innerHTML = '<div class="special-shell">' +
        '<header class="special-head"><div><h2 data-sp="heading">Специальная партия</h2><p data-sp="room"></p></div>' +
        '<div class="special-actions"><button class="btn btn-secondary" type="button" data-sp="invite" hidden>Пригласить</button>' +
        '<button class="btn btn-secondary" type="button" data-sp="exit">В лобби</button></div></header>' +
        '<p class="special-notice" data-sp="notice" role="status"></p>' +
        '<div class="special-content"><section class="special-water"><div class="special-map-actions">' +
        '<button type="button" data-sp="overview">Вся карта</button><button type="button" data-sp="home">Мой участок</button>' +
        '<button type="button" data-sp="boar" hidden>К Морскому Хряку</button></div>' +
        '<canvas data-sp="chart" aria-label="Общая акватория. Колесо меняет масштаб, правая кнопка перемещает карту" tabindex="0"></canvas>' +
        '<div class="special-target"><label>Цель <input data-sp="coordinates" placeholder="Строка, столбец" maxlength="9"></label>' +
        '<button type="button" class="btn btn-primary" data-sp="fire" disabled>Огонь</button></div></section>' +
        '<aside class="special-sidebar"><ul class="special-players" data-sp="players"></ul>' +
        '<section data-sp="setup"><label data-sp="practice-side" hidden>Место <select data-sp="seat"></select></label>' +
        '<p data-sp="remaining"></p><label>Корабль <select data-sp="ship"></select></label>' +
        '<div class="special-actions"><button type="button" class="btn btn-secondary" data-sp="rotate">Повернуть</button>' +
        '<button type="button" class="btn btn-secondary" data-sp="random">Расставить случайно</button>' +
        '<button type="button" class="btn btn-secondary" data-sp="clear">Очистить</button></div>' +
        '<p class="special-instruction">Выберите корабль и клетку. Нажмите на поставленный корабль, чтобы снять его.</p>' +
        '<button type="button" class="btn btn-primary" data-sp="ready">Готов к бою</button></section>' +
        '<p data-sp="event" class="special-instruction"></p>' +
        '<button class="btn btn-primary" type="button" data-sp="rematch" hidden>Реванш</button>' +
        '<button class="btn btn-secondary" type="button" data-sp="retry" hidden>Переподключиться</button></aside></div></div>';
      this.nodes = Object.fromEntries([...this.root.querySelectorAll('[data-sp]')].map(node => [node.dataset.sp, node]));
      this.map = new ChartView(this.nodes.chart, (r, c) => this.pick(r, c));
      this.nodes.exit.onclick = this.onExit;
      this.nodes.invite.onclick = () => this.invite();
      this.nodes.overview.onclick = () => this.map.reset();
      this.nodes.home.onclick = () => this.focusOwn();
      this.nodes.boar.onclick = () => {
        const { r, c, width } = this.chart.boar;
        this.map.focus(r, c + (width - 1) / 2, Math.max(3, this.chart.size / 7));
        this.map.restartBoar();
      };
      this.nodes.rotate.onclick = () => {
        this.rotation = (this.rotation + 1) % 4;
        this.render();
      };
      this.nodes.random.onclick = () => this.random();
      this.nodes.clear.onclick = () => {
        this.draft.fill(null);
        this.errors = null;
        this.refreshDraft();
      };
      this.nodes.ship.onchange = event => { this.shape = event.target.value; this.rotation = 0; };
      this.nodes.seat.onchange = event => this.practice(this.chart, Number(event.target.value));
      this.nodes.ready.onclick = () => this.ready();
      this.nodes.rematch.onclick = () => this.network ? this.send('rematch') : this.practice(this.chart, this.slot);
      this.nodes.retry.onclick = () => this.network?.manualResync();
      this.nodes.fire.onclick = () => this.fire();
      this.nodes.coordinates.onchange = () => this.setCoordinates();
      this.nodes.coordinates.onkeydown = event => {
        if (event.key === 'Enter') {
          this.setCoordinates();
          if (this.aim !== null && this.aim !== undefined) this.fire();
        }
      };
    }

    focusOwn() {
      const cells = this.chart.cells[this.slot];
      const r = cells.reduce((sum, at) => sum + Math.floor(at / this.chart.size), 0) / cells.length;
      const c = cells.reduce((sum, at) => sum + at % this.chart.size, 0) / cells.length;
      this.map.focus(r, c, this.chart.formatId === '3-free' ? 2.6 : 1.9);
    }

    configure(config, slot, sectors = null) {
      this.chart = rules.layout(config, sectors);
      this.slot = slot;
      this.draft = Array(this.chart.fleets[slot].length).fill(null);
      this.aim = null;
      this.rotation = 0;
      this.grid = null;
      this.errors = null;
      this.shown = 0;
      this.shape = this.chart.fleets[slot][0];
      this.map.configure(this.chart);
      this.map.aim(null);
      this.refreshDraft();
    }

    roomStatus(message, disconnected) {
      this.errors = message;
      this.disconnected = disconnected;
      this.render();
    }

    applyRoomState(state) {
      if (this.state?.round !== state.round || state.rankId !== this.chart.id || state.slot !== this.slot) {
        this.state = null;
        this.configure(rules.scenario(state.rankId), state.slot, state.sectors ?? null);
      }
      if (state.shotCount !== this.state?.shotCount) {
        this.aim = null;
        this.nodes.coordinates.value = '';
        if (state.battle?.last && state.shotCount > this.shown) {
          this.map.shot(state.battle.last);
          this.shown = state.shotCount;
          if (state.battle.last.kind === 'shot' && typeof captainAudio !== 'undefined') {
            captainAudio.playCue(state.battle.last.outcome === 'miss' ? 'miss' : 'hit');
          }
        }
      }
      this.state = state;
      if (state.battle?.grid) this.grid = state.battle.grid;
      this.errors = null;
      this.disconnected = false;
      this.render();
    }

    practice(config, slot = 0, sectors = this.chart?.sectors ?? null) {
      clearTimeout(this.botTimer);
      this.local = null;
      this.state = null;
      this.localRound = (this.localRound ?? 0) + 1;
      this.configure(config, slot, sectors);
      this.players = Array.from({ length: this.chart.players }, (_, id) => ({
        name: slot === id ? this.playerName : 'Бот ' + (id + 1), online: true, ready: id !== slot
      }));
      this.render();
    }

    syncLocal() {
      const game = this.local;
      this.applyRoomState({
        slot: this.slot, code: 'Практика', phase: game.over ? 'gameover' : 'battle', ready: true,
        rankId: this.chart.id, round: this.localRound, shotCount: game.revision, myTurn: game.turn === this.slot,
        battle: rules.view(game, this.slot), players: this.players
      });
      clearTimeout(this.botTimer);
      if (game.over || game.turn === this.slot) return;
      this.botTimer = setTimeout(() => {
        const slot = game.turn;
        const aim = rules.botCell(game, slot);
        if (!aim) return;
        rules.fire(game, slot, aim.r, aim.c);
        this.syncLocal();
      }, 540);
    }

    refreshDraft() {
      this.occupied = rules.occupiedGrid(this.chart, this.draft);
      this.draftGrid = this.occupied.map(at => Number(at > 0)).join('');
      this.render();
    }

    random() {
      const candidate = rules.autoPlace(this.chart, this.slot, this.draft);
      if (!candidate) {
        this.errors = 'Для оставшихся кораблей не хватило места. Снимите один из кораблей и попробуйте снова.';
        this.render();
        return;
      }
      this.errors = null;
      this.draft = candidate;
      this.refreshDraft();
    }

    pick(r, c) {
      const at = rules.index(this.chart, r, c);
      const owner = this.chart.owner[at];
      if (this.state?.battle && this.state.myTurn) this.aim = null;
      if (owner === -1) {
        this.errors = 'Морской Хряк и нейтральная зона защищены.';
        this.render();
        return;
      }
      const setup = !this.state?.battle;
      if (setup) {
        if (this.state?.ready || this.pending || owner !== this.slot) return;
        this.errors = null;
        const old = this.occupied[at];
        if (old) this.draft[old - 1] = null;
        else {
          const i = this.chart.fleets[this.slot].findIndex((shape, j) => shape === this.shape && !this.draft[j]);
          if (i === -1) return;
          const cells = rules.footprint(this.chart, this.shape, this.rotation, at);
          if (!rules.available(this.chart, this.slot, this.occupied, cells)) {
            this.errors = 'Корпус должен целиком поместиться в вашем участке и не касаться соседнего корабля.';
            this.render();
            return;
          }
          this.draft[i] = cells;
        }
        this.refreshDraft();
        return;
      }
      if (!this.state.myTurn || this.pending || this.disconnected || rules.allied(this.chart, this.slot, owner) ||
          !this.state.battle.afloat[owner] || this.grid[at] !== '0') {
        this.render();
        return;
      }
      this.errors = null;
      this.aim = at;
      this.nodes.coordinates.value = (r + 1) + ', ' + (c + 1);
      this.render();
    }

    setCoordinates() {
      this.aim = null;
      const value = /^\s*(\d{1,3})[ ,]+(\d{1,3})\s*$/.exec(this.nodes.coordinates.value);
      if (!value) { this.render(); return; }
      const r = Number(value[1]) - 1;
      const c = Number(value[2]) - 1;
      if (rules.index(this.chart, r, c) >= 0) this.pick(r, c);
      else this.render();
    }

    fire() {
      if (!Number.isInteger(this.aim) || !this.state?.myTurn || this.pending || this.disconnected) return;
      const r = Math.floor(this.aim / this.chart.size);
      const c = this.aim % this.chart.size;
      if (this.network) this.send('specialFire', { r, c, turn: this.state.shotCount });
      else {
        rules.fire(this.local, this.slot, r, c);
        this.syncLocal();
      }
    }

    ready() {
      if (!this.draft.every(Boolean)) return;
      if (this.network) {
        this.send('ready', { placements: this.draft });
        return;
      }
      try {
        const fleets = this.chart.fleets.map((_, slot) => {
          const draft = slot === this.slot ? this.draft : rules.autoPlace(this.chart, slot);
          return rules.validate(this.chart, slot, draft);
        });
        this.players[this.slot].ready = true;
        const game = rules.create(this.chart, fleets);
        this.state = { round: this.localRound, slot: this.slot, shotCount: 0 };
        this.local = game;
        this.syncLocal();
      } catch (error) {
        this.errors = error.message;
        this.render();
      }
    }

    async send(action, data) {
      if (this.pending) return;
      this.pending = true;
      this.render();
      try {
        await this.network.update(action, data);
      } finally {
        this.pending = false;
        this.render();
      }
    }

    async invite() {
      if (!this.state?.code) return;
      const link = this.network.invitationUrl();
      try {
        await navigator.clipboard.writeText(link || this.state.code);
        this.share = link ? 'Ссылка скопирована.' : 'Код комнаты скопирован.';
      } catch {
        this.share = link || this.state.code;
      }
      this.render();
      clearTimeout(this.messageTimer);
      this.messageTimer = setTimeout(() => { this.share = null; this.render(); }, 5500);
    }

    render() {
      if (!this.chart || !this.root.contains(this.nodes.chart)) return;
      const chart = this.chart;
      const state = this.state;
      const players = state?.players ?? this.players ?? [];
      const battle = state?.battle;
      const finished = state?.phase === 'gameover';
      const canEdit = !battle && !state?.ready && !this.pending;
      this.nodes.heading.textContent = chart.label + ' · ' + chart.size + '×' + chart.size;
      const joined = players.filter(player => player.online).length;
      this.nodes.room.textContent = this.network ? 'Комната ' + (state?.code ?? '…') + ' · ' + joined + '/' + chart.players :
        'Практика с ботами';
      this.nodes.invite.hidden = !this.network?.connected;
      this.nodes.retry.hidden = !this.disconnected || Boolean(this.network?.token);
      this.nodes.boar.hidden = !chart.boar;
      this.nodes.setup.hidden = Boolean(battle);
      this.nodes.rematch.hidden = !finished;
      this.nodes.rematch.disabled = this.pending || this.disconnected;
      this.nodes['practice-side'].hidden = Boolean(this.network);
      this.nodes.fire.disabled = !state?.myTurn || !Number.isInteger(this.aim) || this.pending || this.disconnected;
      this.nodes.coordinates.disabled = !state?.myTurn || this.pending || this.disconnected;
      this.nodes.coordinates.parentElement.parentElement.hidden = !battle || finished;

      const count = this.draft.filter(Boolean).length;
      this.nodes.ready.disabled = !canEdit || count !== this.draft.length || Boolean(this.network && !state);
      this.nodes.ready.textContent = state?.ready ? 'Вы готовы' : 'Готов к бою';
      this.nodes.random.disabled = !canEdit || count === this.draft.length;
      this.nodes.random.textContent = count ? 'Дорасставить случайно' : 'Расставить случайно';
      this.nodes.clear.disabled = !canEdit || !count;
      this.nodes.rotate.disabled = !canEdit || count === this.draft.length;
      this.nodes.rotate.textContent = 'Поворот ' + this.rotation * 90 + '°';
      this.nodes.ship.disabled = !canEdit || count === this.draft.length;
      this.nodes.seat.value = String(this.slot);
      if (this.nodes.seat.options.length !== chart.players) {
        this.nodes.seat.replaceChildren(...chart.cells.map((_, id) =>
          new Option(chart.formatId === '3-team' && id === 0 ? 'Одиночка' : 'Капитан ' + (id + 1), id)));
        this.nodes.seat.value = String(this.slot);
      }
      this.nodes.remaining.textContent = 'Расставлено ' + count + ' / ' + this.draft.length;
      const remaining = new Map();
      chart.fleets[this.slot].forEach((shape, id) => {
        if (!this.draft[id]) remaining.set(shape, (remaining.get(shape) ?? 0) + 1);
      });
      if (!remaining.has(this.shape)) {
        this.shape = remaining.keys().next().value;
        this.rotation = 0;
      }
      const optionsKey = [...remaining].join();
      if (this.optionsKey !== optionsKey) {
        this.nodes.ship.replaceChildren(...[...remaining].map(([shape, count]) =>
          new Option(names[shape].label + ' × ' + count, shape)));
        this.optionsKey = optionsKey;
      }
      if (this.shape) this.nodes.ship.value = this.shape;

      const playerText = chart.cells.map((_, id) => {
        const player = players[id];
        const relation = id === this.slot ? 'Вы' : rules.allied(chart, this.slot, id) ? 'Союзник' : 'Соперник';
        const status = battle ? battle.afloat[id] + ' на плаву' :
          player?.ready ? 'Готов' : player?.online ? 'Расстановка' : 'Свободное место';
        return [player?.name ?? 'Капитан ' + (id + 1), relation, status];
      });
      const key = JSON.stringify(playerText);
      if (key !== this.playerKey) {
        this.playerKey = key;
        this.nodes.players.replaceChildren(...playerText.map(([title, relation, status], id) => {
          const item = document.createElement('li');
          item.style.setProperty('--pennant', pennants[id]);
          const name = document.createElement('strong');
          name.textContent = title;
          const detail = document.createElement('small');
          detail.textContent = relation + ' · ' + status;
          item.append(name, detail);
          return item;
        }));
      }

      let notice = !state && this.network ? 'Подключение к комнате…' :
        state?.ready ? 'Ждём готовности остальных капитанов.' : 'Расставьте флот на своём участке.';
      if (finished) {
        notice = battle.winner === null ? 'Партия завершилась.' :
          battle.winner === chart.teams[this.slot] ? 'Победа!' : 'Поражение.';
      } else if (battle) {
        const captain = players[battle.turn];
        notice = state.myTurn ? 'Ваш ход. Выберите клетку соперника.' : captain?.online
          ? 'Ходит ' + captain.name + '.'
          : 'Ждём возвращения игрока ' + (captain?.name ?? (battle.turn + 1)) + '.';
      }
      const rendered = this.share || this.errors || notice;
      if (this.nodes.notice.textContent !== rendered) this.nodes.notice.textContent = rendered;
      const event = battle?.last;
      if (event?.kind === 'shot') {
        const outcome = { miss: 'мимо', hit: 'попадание', sunk: 'потоплен' }[event.outcome];
        this.nodes.event.textContent = (players[event.slot]?.name ?? 'Капитан') + ' · ' + cellName(event.r, event.c) + ' · ' + outcome;
      } else if (event?.kind === 'departure') {
        this.nodes.event.textContent = event.slots.map(id => players[id]?.name ?? 'Капитан ' + (id + 1)).join(', ') + ' покинули бой.';
      } else {
        this.nodes.event.textContent = '';
      }
      this.map.setGrid(battle ? this.grid : this.draftGrid, this.slot);
      this.map.aim(this.aim);
    }

    destroy() {
      clearTimeout(this.botTimer);
      clearTimeout(this.messageTimer);
      this.map.destroy();
      this.root.replaceChildren();
    }
  }

  window.SpecialGame = SpecialGame;
})();
