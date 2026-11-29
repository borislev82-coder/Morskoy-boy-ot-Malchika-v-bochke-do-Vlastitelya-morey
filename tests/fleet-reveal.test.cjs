'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { CONFIRMED_WATER, revealSunkShip } = require('../rules');

test('sinking confirms orthogonal and diagonal water while preserving a previous miss', () => {
  const own = [
    [3, 3, 2, 0],
    [3, 0, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 0]
  ];
  const visible = own.map(row => row.map(cell => cell === 1 ? 0 : cell));
  const cleared = revealSunkShip(own, [[0, 0], [0, 1], [1, 0]], visible);
  assert.deepEqual(visible, [
    [4, 4, 2, 0],
    [4, CONFIRMED_WATER, CONFIRMED_WATER, 0],
    [CONFIRMED_WATER, CONFIRMED_WATER, 0, 0],
    [0, 0, 0, 0]
  ]);
  assert.equal(own[2][2], 1);
  assert.equal(new Set(cleared.map(cell => cell.join(','))).size, 4);
});

test('the same rule updates a single bot board and confirms each cell once', () => {
  const grid = [[3, 0, 0], [0, 0, 0], [0, 0, 0]];
  assert.equal(revealSunkShip(grid, [[0, 0]]).length, 3);
  assert.deepEqual(revealSunkShip(grid, [[0, 0]]), []);
  assert.deepEqual(grid, [
    [4, CONFIRMED_WATER, 0],
    [CONFIRMED_WATER, CONFIRMED_WATER, 0],
    [0, 0, 0]
  ]);
});

test('sinking a hollow ship keeps a legal vessel in its inner basin hidden', () => {
  const { SHAPE_TEMPLATES } = require('../rules');
  const cells = SHAPE_TEMPLATES.v8_49.cells;
  const own = Array.from({ length: 6 }, () => Array(6).fill(0));
  for (const [r, c] of cells) own[r][c] = 3;
  own[2][2] = 1;
  const visible = own.map(row => row.map(cell => cell === 1 ? 0 : cell));
  revealSunkShip(own, cells, visible);
  assert.equal(visible[1][1], CONFIRMED_WATER);
  assert.equal(visible[2][2], 0);
  assert.equal(own[2][2], 1);
});
