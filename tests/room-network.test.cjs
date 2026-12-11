'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

test('a network shot received during a poll is sent after the state has been applied', async () => {
  const RoomNetwork = vm.runInNewContext(source('room.js') + '\nRoomNetwork;');
  const order = [];
  const client = new RoomNetwork({
    onState(state) { order.push('applied:' + state.shotCount); },
    onStatus(message) { assert.fail(message); }
  });
  client.token = 'test-token';
  client.round = 0;
  let finishPoll;
  client.request = action => {
    order.push(action);
    if (action === 'state') return new Promise(resolve => { finishPoll = resolve; });
    assert.equal(client.shots, 12);
    return Promise.resolve({ state: { round: 0, shotCount: 13 } });
  };
  const polling = client.update();
  const shot = client.update('fire');
  finishPoll({ state: { round: 0, shotCount: 12 } });
  await Promise.all([polling, shot]);
  assert.deepEqual(order, ['state', 'applied:12', 'fire', 'applied:13']);
});
