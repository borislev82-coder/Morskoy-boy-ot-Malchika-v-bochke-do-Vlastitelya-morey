'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { tracks, tracksForRank, musicCycleForRank } = require('../music-library');
const { RANKS, getFleetSpecForSize } = require('../rules');

test('rank playlists follow entry and exit boundaries', () => {
  assert.equal(tracks.length, 11);
  for (const [rank, expected] of [['morskaya_svinka',1],['yungenysh',1],['salaga',2],['yunga',2],['matros',3],['kanonir',4],['botsman',6],['kvartirmeyster',7],['kapitan',7],['komandor',8],['admiral',8],['gross_admiral',9],['lord_admiral',9],['pirate_king',10]]) {
    assert.equal(tracksForRank(rank).length, expected, rank);
  }
  for (const track of tracks.filter(track => !track.until)) {
    const firstRank = RANKS.findIndex(rank => rank.id === track.from);
    for (const rank of RANKS.slice(firstRank)) assert(tracksForRank(rank.id).includes(track));
  }
  for (const rank of ['morskaya_svinka','yungenysh']) {
    assert.deepEqual(tracksForRank(rank).map(track=>track.file),['whatsapp-track-3.mp3']);
  }
  assert.deepEqual(tracksForRank('salaga').map(track => track.file), ['whatsapp-track-3.mp3','stomping-through-the-gale.mp3']);
  assert.deepEqual(tracksForRank('yunga').map(track => track.file), ['stomping-through-the-gale.mp3','salt-and-timber.mp3']);
  const yungaIndex = RANKS.findIndex(rank => rank.id === 'yunga');
  for (const rank of RANKS.slice(yungaIndex)) assert(!tracksForRank(rank.id).includes(tracks[0]));
  assert.deepEqual(tracksForRank(null), []);
});

test('each automatic cycle plays two passes followed by the original theme', () => {
  for (const { id } of RANKS) {
    const available = tracksForRank(id);
    const cycle = musicCycleForRank(id);
    const count = available.length;
    assert.equal(cycle.length, count * 2 + 1, id);
    assert.deepEqual(new Set(cycle.slice(0, count)), new Set(available), id);
    assert.deepEqual(new Set(cycle.slice(count, count * 2)), new Set(available), id);
    if (count > 1) assert.notEqual(cycle[count - 1], cycle[count], id);
    assert.equal(cycle.at(-1), null, id);
  }
  assert.deepEqual(musicCycleForRank(null), []);
});

test('all supplied songs are present', () => {
  for (const {file} of tracks) assert(fs.statSync(path.join(__dirname,'../assets/tracks',file)).size > 10_000);
});

test('the three beginner ranks use their specified board dimensions and barrels', () => {
  assert.deepEqual(RANKS.slice(0, 4).map(rank => rank.id), ['morskaya_svinka','yungenysh','salaga','yunga']);
  for (const [id,width,height,barrels] of [['morskaya_svinka',2,1,1],['yungenysh',2,2,1],['salaga',3,3,2]]) {
    const rank=RANKS.find(rank=>rank.id===id);
    assert.deepEqual([rank.size,rank.height??rank.size],[width,height]);
    assert.deepEqual(getFleetSpecForSize(rank.size),Array(barrels).fill('v8_17'));
  }
});
