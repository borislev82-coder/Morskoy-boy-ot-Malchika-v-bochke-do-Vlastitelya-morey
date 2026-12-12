'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rules'));
  else root.captainSpecial = factory(root.battleshipRules);
})(globalThis, function (rules) {
  const MODE = 'special';
  const SIZES = [10, 20, 40, 50, 100];
  const FORMATS = {
    '3-free': { label: '3×3 · каждый сам за себя', players: 3, teams: [0, 1, 2], cycle: [0, 1, 2] },
    '3-team': { label: '3×3 · два против одного', players: 3, teams: [0, 1, 1], cycle: [0, 1, 0, 2] },
    '4-free': { label: '4×4 · каждый сам за себя', players: 4, teams: [0, 1, 2, 3], cycle: [0, 1, 2, 3] },
    '4-team': { label: '4×4 · два на два', players: 4, teams: [0, 1, 0, 1], cycle: [0, 1, 2, 3] }
  };
  const ROTATIONS = new Map();
  const layouts = new Map();
  const offsets = (shape, rotation) => ROTATIONS.get(shape)[rotation];
  for (const [shape, tpl] of Object.entries(rules.SHAPE_TEMPLATES)) {
    ROTATIONS.set(shape, [0, 1, 2, 3].map(turn => rules.rotateOffsets(tpl.cells, turn)));
  }

  function scenario(id) {
    if (typeof id !== 'string') return null;
    const match = /^(3-free|3-team|4-free|4-team)-(10|20|40|50|100)$/.exec(id);
    if (!match) return null;
    const [, formatId, rawSize] = match;
    const size = Number(rawSize);
    const format = FORMATS[formatId];
    return { id, formatId, size, name: format.label, ...format };
  }

  function fleetForArea(area) {
    const budget = Math.max(4, Math.round(area * 0.195));
    if (area <= 36) return [2, ...(budget >= 6 ? [2] : []), ...Array(budget >= 6 ? budget - 4 : budget - 2).fill(17)]
      .map(id => 'v8_' + id);
    const weights = [
      [24, 460, 0.07], [12, 150, 0.09], [7, 100, 0.09], [6, 65, 0.12],
      [5, 45, 0.13], [3, 37, 0.12], [4, 37, 0.10], [2, 37, 0.18]
    ];
    const ships = [];
    let remaining = budget;
    for (const [id, threshold, weight] of weights) {
      if (area < threshold) continue;
      const shape = 'v8_' + id;
      const decks = rules.SHAPE_TEMPLATES[shape].cells.length;
      const count = Math.floor(budget * weight / decks);
      remaining -= decks * count;
      ships.push(...Array(count).fill(shape));
    }
    ships.push(...Array(remaining).fill('v8_17'));
    return ships.sort((a, b) => offsets(b, 0).length - offsets(a, 0).length);
  }

  function boarSpot({ size, players }) {
    if (players !== 3) return null;
    const width = size % 3;
    return { r: size / 2 - 1, c: Math.floor((size - width) / 2), width,
      carrier: width === 2 ? 'dinghy' : 'barrel' };
  }

  function protectedCells(config) {
    const boar = boarSpot(config);
    return boar ? Array.from({ length: boar.width }, (_, part) => boar.r * config.size + boar.c + part) : [];
  }

  function standardOwners(config) {
    const { size, formatId } = config;
    const half = size / 2;
    const owner = new Int8Array(size * size);
    if (formatId === '3-free') {
      const center = Array.from(owner.keys()).sort((a, b) => {
        const distance = at => {
          const r = Math.abs(Math.floor(at / size) + .5 - half);
          const c = Math.abs(at % size + .5 - half);
          return Math.max(r, c) * size + Math.min(r, c);
        };
        return distance(a) - distance(b);
      });
      const reserve = new Set(protectedCells(config));
      for (const at of center) {
        if (reserve.size >= size * (size % 3)) break;
        reserve.add(at);
      }
      owner.fill(2);
      for (const at of reserve) owner[at] = -1;
      const limit = Math.floor(size / 3) * size;
      for (const slot of [0, 1]) {
        let count = 0;
        for (let r = 0; r < size && count < limit; r++) {
          for (let offset = 0; offset < half && count < limit; offset++) {
            const c = slot === 0 ? offset : size - 1 - offset;
            const at = r * size + c;
            if (reserve.has(at)) continue;
            owner[at] = slot;
            count++;
          }
        }
      }
      return owner;
    }

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const quadrant = (r < half ? 0 : 2) + (c < half ? 0 : 1);
        owner[r * size + c] = formatId === '3-team' ? [0, 1, 0, 2][quadrant] : quadrant;
      }
    }
    if (formatId === '3-team') {
      for (const r of [half - 1, half]) for (const c of [half - 1, half]) owner[r * size + c] = -1;
    }
    return owner;
  }

  const encodeSectors = owners => Array.from(owners, value => value < 0 ? 'n' : value).join('');

  function inspectSectors(config, encoded) {
    const counts = new Array(config.players).fill(0);
    if (typeof encoded !== 'string' || encoded.length !== config.size ** 2 ||
        !new RegExp('^[n0-' + (config.players - 1) + ']+$').test(encoded)) {
      return { counts, neutral: 0, error: 'Раскладка не соответствует формату поля.' };
    }
    const owner = Int8Array.from(encoded, char => char === 'n' ? -1 : Number(char));
    let neutral = 0;
    for (const slot of owner) {
      if (slot < 0) neutral++;
      else counts[slot]++;
    }
    let error = null;
    if (protectedCells(config).some(at => owner[at] >= 0)) {
      error = 'Клетки Морского Хряка должны оставаться нейтральными.';
    } else if (Math.min(...counts) < 12) {
      error = 'Выделите каждому игроку хотя бы 12 клеток.';
    } else if (config.formatId === '3-team') {
      if (counts[1] !== counts[2] || counts[0] !== counts[1] * 2) {
        error = 'Одиночке нужно вдвое больше клеток, чем каждому из двух союзников.';
      }
    } else if (Math.max(...counts) - Math.min(...counts) > 1) {
      error = 'Размеры участков должны различаться максимум на одну клетку.';
    }
    return { counts, neutral, owner, error };
  }

  function layout(config, sectors = null) {
    if (sectors === null && layouts.has(config.id)) return layouts.get(config.id);
    const custom = sectors === null ? null : inspectSectors(config, sectors);
    if (custom?.error) throw new Error(custom.error);
    const owner = custom?.owner ?? standardOwners(config);
    const cells = Array.from({ length: config.players }, () => []);
    for (const [at, slot] of owner.entries()) if (slot >= 0) cells[slot].push(at);
    const base = fleetForArea(Math.min(...cells.map(part => part.length)));
    const fleets = cells.map((_, slot) =>
      config.formatId === '3-team' && slot === 0 ? base.flatMap(shape => [shape, shape]) : [...base]);
    const chart = { ...config, owner, cells, fleets, boar: boarSpot(config), sectors };
    if (sectors === null) layouts.set(config.id, chart);
    return chart;
  }

  function verifySectors(config, sectors) {
    const chart = layout(config, sectors);
    if (sectors === null) return chart;
    for (const slot of chart.cells.keys()) {
      let seed = (slot + 1) * 87331;
      const random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      if (!autoPlace(chart, slot, null, random)) throw new Error('На участке игрока ' + (slot + 1) +
        ' не помещается флот. Добавьте связанное пространство.');
    }
    return chart;
  }

  function index(chart, r, c) {
    return Number.isInteger(r) && Number.isInteger(c) && r >= 0 && c >= 0 && r < chart.size && c < chart.size
      ? r * chart.size + c : -1;
  }

  function neighbors(chart, at) {
    const r = Math.floor(at / chart.size);
    const c = at % chart.size;
    return [index(chart, r - 1, c), index(chart, r + 1, c), index(chart, r, c - 1), index(chart, r, c + 1)];
  }

  function footprint(chart, shape, rotation, anchor) {
    const r = Math.floor(anchor / chart.size);
    const c = anchor % chart.size;
    return offsets(shape, rotation).map(([dr, dc]) => index(chart, r + dr, c + dc));
  }

  function available(chart, slot, occupied, cells) {
    const n = chart.size;
    return cells.every(at => {
      if (chart.owner[at] !== slot) return false;
      const row = Math.floor(at / n);
      const col = at % n;
      for (let r = Math.max(0, row - 1); r <= Math.min(n - 1, row + 1); r++) {
        for (let c = Math.max(0, col - 1); c <= Math.min(n - 1, col + 1); c++) {
          if (occupied[r * n + c]) return false;
        }
      }
      return true;
    });
  }

  function occupiedGrid(chart, placements) {
    const grid = new Uint16Array(chart.owner.length);
    placements.forEach((cells, id) => {
      for (const at of cells ?? []) grid[at] = id + 1;
    });
    return grid;
  }

  function shapeMatches(chart, shape, cells) {
    const n = chart.size;
    const top = Math.min(...cells.map(at => Math.floor(at / n)));
    const left = Math.min(...cells.map(at => at % n));
    const relative = new Set(cells.map(at => at - top * n - left));
    return relative.size === cells.length &&
      ROTATIONS.get(shape).some(points => points.every(([r, c]) => relative.has(r * n + c)));
  }

  function validate(chart, slot, placements) {
    const spec = chart.fleets[slot];
    const fail = () => new Error('Расставьте весь флот в своей акватории. Корабли не должны касаться соседних.');
    if (!Array.isArray(placements) || placements.length !== spec.length) throw fail();
    const occupied = new Uint16Array(chart.owner.length);
    const ships = spec.map((shape, id) => {
      const cells = placements[id];
      if (!Array.isArray(cells) || cells.length !== offsets(shape, 0).length ||
          cells.some(at => !Number.isInteger(at)) || !available(chart, slot, occupied, cells) ||
          !shapeMatches(chart, shape, cells)) throw fail();
      for (const at of cells) occupied[at] = id + 1;
      return { cells: cells.slice(), remaining: cells.length };
    });
    return { occupied, ships, afloat: ships.length, withdrawn: false };
  }

  function autoPlace(chart, slot, fixed, random = Math.random) {
    const spec = chart.fleets[slot];
    const anchors = chart.cells[slot];
    const initial = fixed ?? new Array(spec.length).fill(null);
    const occupied = occupiedGrid(chart, initial);
    for (let attempt = 0; attempt < 10; attempt++) {
      const draft = initial.slice();
      const grid = occupied.slice();
      for (const [id, shape] of spec.entries()) {
        if (draft[id]) continue;
        const start = Math.floor(random() * anchors.length);
        const offset = Math.floor(random() * 4);
        const stride = [1, -1][Math.floor(random() * 2)];
        for (let i = 0; i < anchors.length + 80 && !draft[id]; i++) {
          const anchor = i < 80 ? anchors[Math.floor(random() * anchors.length)] :
            anchors[(start + stride * (i - 80) + anchors.length) % anchors.length];
          for (let turn = 0; turn < 4; turn++) {
            const cells = footprint(chart, shape, (offset + turn) % 4, anchor);
            if (!available(chart, slot, grid, cells)) continue;
            draft[id] = cells;
            for (const at of cells) grid[at] = id + 1;
            break;
          }
        }
        if (!draft[id]) break;
      }
      if (draft.every(Boolean)) return draft;
    }
    return null;
  }

  const allied = (chart, slot, other) => chart.teams[slot] === chart.teams[other];
  const active = (fleet) => fleet.afloat > 0 && !fleet.withdrawn;

  function create(chart, fleets, first = 0) {
    return { chart, fleets, cursor: chart.cycle.indexOf(first), turn: first, winner: null, over: false,
      revision: 0, marks: new Uint8Array(chart.owner.length), last: null, cache: new Map() };
  }

  function checkFinish(state) {
    const remaining = new Set(state.chart.teams.filter((_, slot) => active(state.fleets[slot])));
    if (remaining.size > 1) return false;
    state.winner = remaining.values().next().value ?? null;
    state.over = true;
    state.turn = null;
    return true;
  }

  function nextTurn(state) {
    do {
      state.cursor = (state.cursor + 1) % state.chart.cycle.length;
      state.turn = state.chart.cycle[state.cursor];
    } while (!active(state.fleets[state.turn]));
  }

  function commit(state, event) {
    state.revision++;
    state.last = { ...event, revision: state.revision };
    state.cache.clear();
    return state.last;
  }

  function fire(state, slot, r, c) {
    if (state.over || state.turn !== slot) throw new Error('Сейчас ход другого игрока.');
    const { chart, marks } = state;
    const at = index(chart, r, c);
    const owner = chart.owner[at];
    if (owner === -1) throw new Error('Морской Хряк и нейтральная зона защищены.');
    if (owner === undefined || allied(chart, slot, owner) || !active(state.fleets[owner]) || marks[at]) {
      throw new Error('Выберите необстрелянную клетку соперника.');
    }
    const fleet = state.fleets[owner];
    const ship = fleet.ships[fleet.occupied[at] - 1];
    let outcome = 'miss';
    if (!ship) {
      marks[at] = 2;
      nextTurn(state);
    } else if (--ship.remaining) {
      marks[at] = 3;
      outcome = 'hit';
    } else {
      fleet.afloat--;
      outcome = 'sunk';
      for (const cell of ship.cells) {
        marks[cell] = 4;
        const y = Math.floor(cell / chart.size);
        const x = cell % chart.size;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const near = index(chart, y + dr, x + dc);
            if (chart.owner[near] === owner && !marks[near] && !fleet.occupied[near]) marks[near] = 5;
          }
        }
      }
      checkFinish(state);
    }
    return commit(state, { kind: 'shot', slot, owner, r, c, outcome, eliminated: !active(fleet) });
  }

  function withdraw(state, slots) {
    if (state.over) return;
    const departures = slots.filter(slot => !state.fleets[slot].withdrawn);
    if (!departures.length) return;
    for (const slot of departures) state.fleets[slot].withdrawn = true;
    if (!checkFinish(state) && departures.includes(state.turn)) nextTurn(state);
    commit(state, { kind: 'departure', slots: departures });
  }

  function view(state, slot, includeGrid = true) {
    let grid = null;
    if (includeGrid) {
      grid = state.cache.get(slot);
      if (!grid) {
        const { chart, marks } = state;
        grid = marks.map((mark, at) => {
          const owner = chart.owner[at];
          if (owner < 0) return 6;
          return mark || Number(allied(chart, slot, owner) && Boolean(state.fleets[owner].occupied[at]));
        }).join('');
        state.cache.set(slot, grid);
      }
    }
    return { revision: state.revision, turn: state.turn, winner: state.winner, last: state.last, grid,
      afloat: state.fleets.map(fleet => active(fleet) ? fleet.afloat : 0) };
  }

  function botCell(state, slot, random = Math.random) {
    const { chart, marks, fleets } = state;
    let best = null;
    for (const [owner, cells] of chart.cells.entries()) {
      if (allied(chart, slot, owner) || !active(fleets[owner])) continue;
      for (const at of cells) {
        if (marks[at]) continue;
        const r = Math.floor(at / chart.size);
        const c = at % chart.size;
        const neighboring = neighbors(chart, at);
        const score = random() + 3 * neighboring.filter(cell => chart.owner[cell] === owner && marks[cell] === 3).length;
        if (!best || score > best.score) best = { r, c, score };
      }
    }
    return best;
  }

  return { MODE, SIZES, FORMATS, scenario, layout, encodeSectors, inspectSectors, verifySectors, protectedCells, index, occupiedGrid, footprint, offsets, available, validate,
    autoPlace, allied, create, fire, withdraw, view, botCell };
});
