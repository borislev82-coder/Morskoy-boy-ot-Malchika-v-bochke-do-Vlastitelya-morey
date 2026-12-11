'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const mode = require('../special');

function init(id) {
  const chart = mode.layout(mode.scenario(id));
  const placements = chart.cells.map((_, slot) => mode.autoPlace(chart, slot));
  const fleets = placements.map((draft, slot) => mode.validate(chart, slot, draft));
  return { chart, placements, game: mode.create(chart, fleets) };
}

const position = (chart, at) => [Math.floor(at / chart.size), at % chart.size];

test('each required three-player split has equal strips and the correct protected model', () => {
  for (const [size, width, carrier] of [[10, 3, 'barrel'], [20, 6, 'dinghy'], [40, 13, 'barrel'],
    [50, 16, 'dinghy'], [100, 33, 'barrel']]) {
    const chart = mode.layout(mode.scenario('3-free-' + size));
    assert.deepEqual(chart.cells.map(cells => cells.length), Array(3).fill(width * size));
    assert.equal(chart.boar.carrier, carrier);
    assert.equal(chart.boar.width, size - 3 * width);
    for (let dc = 0; dc < chart.boar.width; dc++) {
      assert.equal(chart.owner[mode.index(chart, chart.boar.r, chart.boar.c + dc)], -1);
    }
  }
});

test('two against one uses a 2:1:1 split and exactly twice each ship type for the solo player', () => {
  for (const size of mode.SIZES) {
    const chart = mode.layout(mode.scenario('3-team-' + size));
    const quarter = size * size / 4 - 1;
    assert.deepEqual(chart.cells.map(cells => cells.length), [2 * quarter, quarter, quarter]);
    assert.deepEqual(chart.fleets[0], chart.fleets[1].flatMap(shape => [shape, shape]));
    assert.deepEqual(chart.fleets[1], chart.fleets[2]);
    assert.equal(chart.owner[mode.index(chart, chart.boar.r, chart.boar.c)], -1);
  }
});

test('4-player maps are divided into equal quadrants with the correct teams', () => {
  for (const size of mode.SIZES) {
    const first = mode.layout(mode.scenario('4-free-' + size));
    const second = mode.layout(mode.scenario('4-team-' + size));
    assert.deepEqual(first.cells.map(cells => cells.length), Array(4).fill(size * size / 4));
    assert.deepEqual(second.cells.map(cells => cells.length), first.cells.map(cells => cells.length));
    assert.equal(mode.allied(first, 0, 2), false);
    assert.equal(mode.allied(second, 0, 2), true);
    assert.equal(mode.allied(second, 1, 3), true);
  }
});

test('the complete roster fits each of the twenty scenarios with fixed placements preserved', () => {
  for (const format of Object.keys(mode.FORMATS)) {
    for (const size of mode.SIZES) {
      const chart = mode.layout(mode.scenario(format + '-' + size));
      for (const [slot, fleet] of chart.fleets.entries()) {
        const initial = mode.autoPlace(chart, slot);
        assert.ok(initial, chart.id + ' / ' + slot);
        assert.equal(mode.validate(chart, slot, initial).afloat, fleet.length);
        const fixed = initial.map((cells, id) => id < 2 ? cells : null);
        const filled = mode.autoPlace(chart, slot, fixed);
        assert.ok(filled, chart.id + ' with fixed ships');
        assert.deepEqual(filled.slice(0, 2), fixed.slice(0, 2));
      }
    }
  }
});

test('the server rules reject neutral, allied and out-of-turn shots and keep hidden enemies private', () => {
  const { chart, game, placements } = init('3-team-20');
  const neutral = [chart.boar.r, chart.boar.c];
  assert.throws(() => mode.fire(game, 0, ...neutral), /защищены/);
  assert.throws(() => mode.fire(game, 1, ...position(chart, placements[0][0][0])), /ход другого/);
  const foreign = placements[1][0][0];
  assert.equal(mode.view(game, 0).grid[foreign], '0');
  assert.equal(mode.view(game, 2).grid[foreign], '1');
  const firstMiss = chart.cells[1].find(at => !game.fleets[1].occupied[at]);
  assert.equal(mode.fire(game, 0, ...position(chart, firstMiss)).outcome, 'miss');
  assert.equal(game.turn, 1);
  assert.throws(() => mode.fire(game, 1, ...position(chart, foreign)), /соперника/);
  assert.throws(() => mode.fire(game, 1, ...position(chart, placements[2][0][0])), /соперника/);
  const nextMiss = chart.cells[0].find(at => !game.fleets[0].occupied[at]);
  mode.fire(game, 1, ...position(chart, nextMiss));
  assert.equal(game.turn, 0);
  const secondMiss = chart.cells[2].find(at => !game.fleets[2].occupied[at]);
  mode.fire(game, 0, ...position(chart, secondMiss));
  assert.equal(game.turn, 2);

  const tampered = placements[0].map(cells => cells.slice());
  tampered[0][0] = mode.index(chart, ...neutral);
  assert.throws(() => mode.validate(chart, 0, tampered), /своей акватории/);
});

test('hits retain the turn and an allied victory follows the last opposing fleet', () => {
  const { chart, game, placements } = init('4-team-10');
  for (const enemy of [1, 3]) {
    for (const at of placements[enemy].flat()) {
      const event = mode.fire(game, 0, ...position(chart, at));
      assert.ok(['hit', 'sunk'].includes(event.outcome));
    }
    assert.equal(game.over, enemy === 3);
  }
  assert.equal(game.winner, chart.teams[2]);
  assert.equal(game.turn, null);
});

test('departures cannot leave the turn with a vacant seat', () => {
  const { game } = init('4-free-10');
  mode.withdraw(game, [0, 1]);
  assert.equal(game.turn, 2);
  assert.equal(game.over, false);
  mode.withdraw(game, [2]);
  assert.equal(game.winner, 3);
  assert.equal(game.turn, null);
});
