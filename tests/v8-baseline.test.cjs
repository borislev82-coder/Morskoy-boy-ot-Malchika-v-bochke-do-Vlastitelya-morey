'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { RANKS, SHAPE_TEMPLATES, getFleetSpecForSize } = require('../rules');

test('junior and middle fleets match the artifact counts by V8 model', () => {
  const expected = [
    [5, {2: 1, 3: 1, 17: 2}],
    [6, {2: 2, 3: 1, 17: 2}],
    [8, {2: 2, 3: 1, 4: 1, 6: 1, 17: 3}],
    [10, {2: 3, 3: 1, 4: 1, 5: 1, 17: 4}],
    [13, {2: 4, 3: 1, 4: 1, 5: 1, 6: 1, 17: 4}],
    [20, {2: 3, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1, 9: 1, 10: 1, 11: 1, 12: 1, 13: 1, 14: 1, 15: 1, 16: 1, 17: 3}],
    [25, {1: 1, 2: 6, 3: 2, 4: 3, 5: 1, 6: 2, 7: 1, 8: 1, 9: 1, 10: 1, 11: 1, 12: 2, 13: 2, 14: 2, 15: 1, 16: 1, 17: 5}]
  ];
  for (const [size, counts] of expected) {
    const actual = {};
    for (const key of getFleetSpecForSize(size)) {
      const { model } = SHAPE_TEMPLATES[key];
      actual[model] = (actual[model] ?? 0) + 1;
    }
    assert.deepEqual(actual, counts, String(size));
  }
});

test('Captain plays on 15×15 with a fleet between Quartermaster and Commodore', () => {
  const captain = RANKS.findIndex(rank => rank.id === 'kapitan');
  assert.deepEqual(RANKS.slice(captain - 1, captain + 2).map(({id,size}) => [id,size]), [
    ['kvartirmeyster',13], ['kapitan',15], ['komandor',20]
  ]);
  const fleet = getFleetSpecForSize(15);
  const counts = {};
  for (const key of fleet) {
    const {model} = SHAPE_TEMPLATES[key];
    counts[model] = (counts[model] ?? 0) + 1;
  }
  assert.deepEqual(counts, {2: 4, 3: 1, 4: 2, 5: 1, 6: 1, 8: 1, 12: 1, 17: 5});
  assert.equal(fleet.length, 16);
  assert.equal(fleet.reduce((decks,key) => decks + SHAPE_TEMPLATES[key].cells.length, 0), 39);
});
const source = require('../v8-source.lock.json');

test('the runtime catalogue contains all 47 original V8 masks with exact occupied cells', () => {
  assert.equal(source.masks.length, 47);
  assert.equal(Object.values(SHAPE_TEMPLATES).filter(shape => shape.model).length, 47);
  assert.equal(source.files.filter(file => file.path.startsWith('assets/')).length, 261);
  for (const { number, mask } of source.masks) {
    const template = SHAPE_TEMPLATES['v8_' + number];
    const cells = mask.split('/').flatMap((row, r) => [...row].flatMap((value,c) => value === '1' ? [[r,c]] : []));
    assert.equal(template.model, number);
    assert.deepEqual(template.cells, cells, 'V8 model ' + number);
  }
});

test('V8 catalogue additions leave the approved fleet rosters unchanged', () => {
  for (const [size,ships,types,decks] of [[30,55,19,177],[50,153,30,492],[100,552,46,2000]]) {
    const specs = getFleetSpecForSize(size);
    assert.equal(specs.length, ships);
    assert.equal(new Set(specs).size, types);
    assert.equal(specs.reduce((sum,key)=>sum+SHAPE_TEMPLATES[key].cells.length,0), decks);
  }
});

test('seven V8 buoyancy profiles retain their original coefficients', () => {
  const renderer = fs.readFileSync(path.join(__dirname,'../scene3d.js'),'utf8');
  const block = renderer.match(/const buoyancyProfiles=\{([^}]+)\}/)[1];
  const profiles = Object.fromEntries([...block.matchAll(/([a-z]+):\[([^\]]+)\]/g)].map(([,name,values])=>
    [name,values.split(',').map(Number)]));
  assert.equal(Object.keys(profiles).length, 7);
  assert.deepEqual(profiles, source.profiles);
});
