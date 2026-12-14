'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { tracks, tracksForRank, musicCycleForRank } = require('../music-library');
const { RANKS, getFleetSpecForSize } = require('../rules');

test('rank playlists follow entry and exit boundaries', () => {
  assert.equal(tracks.length, 19);
  for (const [rank, expected] of [['morskaya_svinka',1],['yungenysh',6],['salaga',7],['yunga',7],['matros',3],['kanonir',4],['botsman',6],['kvartirmeyster',7],['kapitan',7],['komandor',9],['admiral',10],['gross_admiral',11],['lord_admiral',11],['pirate_king',13]]) {
    assert.equal(tracksForRank(rank).length, expected, rank);
  }
  for (const track of tracks.filter(track => !track.until)) {
    const firstRank = RANKS.findIndex(rank => rank.id === track.from);
    for (const rank of RANKS.slice(firstRank)) assert(tracksForRank(rank.id).includes(track));
  }
  assert.deepEqual(tracksForRank('morskaya_svinka').map(track => track.file), ['whatsapp-track-3.mp3']);
  const juniorTracks = new Set([
    'through-the-knot.mp3', 'through-a-wooden-seam.mp3', 'midday-on-the-cobblestones.mp3',
    'an-afternoon-without-words.mp3', 'the-first-knot.mp3'
  ]);
  for (const { id } of RANKS) {
    const available = tracksForRank(id).map(track => track.file).filter(file => juniorTracks.has(file));
    assert.deepEqual(available, ['yungenysh', 'salaga', 'yunga'].includes(id) ? [...juniorTracks] : [], id);
  }
  for (const [file, start] of [
    ['cold-meridian.mp3', 'komandor'],
    ['the-weight-of-sand.mp3', 'admiral'],
    ['beacon-for-the-lost.mp3', 'pirate_king']
  ]) {
    const availableAt = RANKS.filter(({ id }) => tracksForRank(id).some(track => track.file === file));
    assert.deepEqual(availableAt, RANKS.slice(RANKS.findIndex(({ id }) => id === start)), file);
  }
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
