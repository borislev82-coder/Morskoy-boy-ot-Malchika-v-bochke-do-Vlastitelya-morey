'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const bank = require('../algebra-bank');
const { RANK_ID, isOpen, createDeck, question, check, publicTask } = require('../algebra');
const { RANKS } = require('../rules');

test('the disabled mode stays closed throughout Friday in Bishkek', () => {
  assert.equal(isOpen(Date.parse('2026-12-03T17:59:59.999Z')), false);
  assert.equal(isOpen(Date.parse('2026-12-03T18:00:00.000Z')), false);
  assert.equal(isOpen(Date.parse('2026-12-04T17:59:59.999Z')), false);
  assert.equal(isOpen(Date.parse('2026-12-04T18:00:00.000Z')), false);
});

test('the fixed educational board is 10 by 10', () => {
  const rank = RANKS.find(rank => rank.id === RANK_ID);
  assert.equal(rank.size, 10);
  assert.equal(rank.height ?? rank.size, 10);
});

test('a complete deck deals 100 unique illustrated tasks in groups of three choices and two written answers', () => {
  assert.equal(bank.length, 100);
  assert.equal(bank.filter(task => task.options).length, 60);
  const deck = createDeck();
  const seen = new Set();
  const topics = new Set();
  for (let step = 0; step < 100; step++) {
    const task = question(deck, step);
    assert.equal(task.position, step % 5);
    assert.ok(!seen.has(task.id), task.id);
    seen.add(task.id);
    topics.add(task.topic);
    assert.ok(task.diagram, task.id);
    if (task.position < 3) {
      assert.equal(new Set(task.options).size, 4);
      assert.equal(check(task, task.answer), true);
      assert.equal(check(task, (task.answer + 1) % 4), false);
    } else {
      assert.equal(task.options, null);
      assert.equal(check(task, String(task.answer).replace('.', ',')), true);
    }
    assert.deepEqual(Object.keys(publicTask(task)), ['prompt', 'options', 'position', 'topic', 'diagram']);
  }
  assert.equal(topics.size, 4);
});

test('a written answer accepts decimal commas and equivalent fractions', () => {
  const task = { options: null, answer: 3.5 };
  for (const value of ['3,5', '3.5', ' 7 / 2 ', '3,5 см', '3,5°', '3,5%']) assert.equal(check(task, value), true);
  for (const value of ['', '3,6', '7/0', '3+0.5', null]) assert.equal(check(task, value), false);
});
