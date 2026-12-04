const test = require('node:test');
const assert = require('node:assert/strict');
const profileLogic = require('../profile.js');

test('records completed matches once and separates ranks, game modes and opponents', () => {
  const profile = profileLogic.read({ getItem: () => null });
  const online = { mode: 'pvp', rank: 'morskaya_svinka', opponent: { id: 'rival-1', name: 'Флинт' } };
  assert.ok(profileLogic.record(profile, { ...online, id: 'round-1', won: true }));
  assert.equal(profileLogic.record(profile, { ...online, id: 'round-1', won: true }), false);
  profileLogic.record(profile, { ...online, id: 'round-2', won: true });
  profileLogic.record(profile, { ...online, id: 'round-3', won: false, opponent: { id: 'rival-2', name: 'Флинт' } });
  profileLogic.record(profile, { mode: 'bot', rank: 'morskaya_svinka', won: false });
  profileLogic.record(profile, { mode: 'bot', rank: 'matros', won: true });
  const record = profileLogic.statsFor(profile, 'pvp', 'morskaya_svinka');
  assert.deepEqual(record.history, [1, 2, -1]);
  assert.equal(profileLogic.winRate(record), 2 / 3);
  assert.deepEqual(Object.values(record.opponents).map(({ wins, losses }) => [wins, losses]), [[2, 0], [0, 1]]);
  assert.deepEqual(profileLogic.statsFor(profile, 'bot', 'morskaya_svinka').history, [-1]);
  assert.deepEqual(profileLogic.statsFor(profile, 'bot', 'matros').history, [1]);
  assert.equal(profile.xp, 1.975);
  assert.deepEqual(profile.rating, { points: 112, exponent: null });
});

test('each rank awards the specified XP online and half that against the bot', () => {
  const { RANKS } = require('../rules.js');
  const expected = [
    [0.1, 0.25], [0.15, 0.3], [0.2, 0.45], [0.35, 0.5], [0.4, 0.65], [0.5, 0.85],
    [0.55, 1], [0.6, 1.2], [0.75, 1.4], [1, 2], [1.15, 2.5], [1.35, 4], [1.5, 7.5], [4, 20]
  ];
  assert.equal(RANKS.length, expected.length);
  RANKS.forEach(({ id: rank }, index) => {
    for (const mode of ['pvp', 'bot']) {
      for (const won of [false, true]) {
        const profile = profileLogic.read({ getItem: () => null });
        profileLogic.record(profile, { mode, rank, won, opponent: { name: 'Флинт' } });
        assert.equal(profile.xp, expected[index][Number(won)] / (mode === 'bot' ? 2 : 1), rank);
      }
    }
  });
});

test('edited rewards apply independently to wins and losses in each mode', () => {
  const { defaultRewards, validRewardConfig, rewardFor } = profileLogic;
  const settings = structuredClone(defaultRewards);
  const rank = 'matros';
  settings.pvp[rank] = { xpWin: 2.125, xpLoss: 0.25, ratingWin: 3.5, ratingLoss: 1.25 };
  settings.bot[rank] = { xpWin: 0.75, xpLoss: 0.125, ratingWin: 2, ratingLoss: 0.5 };
  assert.ok(validRewardConfig(settings));
  const profile = profileLogic.read({ getItem: () => null });
  for (const mode of ['pvp', 'bot']) {
    for (const won of [true, false]) {
      profileLogic.record(profile, { mode, rank, won, opponent: { name: 'Флинт' }, reward: rewardFor(settings, mode, rank, won) });
    }
  }
  assert.equal(profile.xp, 3.25);
  assert.equal(profile.rating.points, 102.25);
  assert.equal(profile.botRating.points, 101.5);
  assert.equal(profileLogic.nextRating({ points: 100, exponent: null }, 2, 3.5).points, 104.2);
  settings.bot[rank].ratingLoss = -1;
  assert.equal(validRewardConfig(settings), false);
});

test('existing experience is kept and half-point bot bonuses reach thresholds exactly', () => {
  const profile = profileLogic.read({ getItem: () => '{"xp":9.875}' });
  const match = { mode: 'bot', rank: 'morskaya_svinka', won: true };
  profileLogic.record(profile, match);
  assert.equal(profile.xp, 10);
  assert.deepEqual(profileLogic.displayProfile(profile), { avatar: 'captain', level: 2 });
  profileLogic.record(profile, match);
  assert.equal(profile.xp, 10.625);
});

test('room profile metadata accepts built-in avatars and levels 1 through 11', () => {
  const normalize = profileLogic.normalizeDisplayProfile;
  assert.deepEqual(normalize({ avatar: 'navigator', level: 11 }), { avatar: 'navigator', level: 11 });
  assert.deepEqual(normalize({ avatar: '../../other.png', level: 12 }), { avatar: 'captain', level: 1 });
  assert.deepEqual(normalize(), { avatar: 'captain', level: 1 });
});

test('prior profile avatars resolve to the new portraits', () => {
  const profile = profileLogic.read({ getItem: () => '{"avatar":"storm","xp":25}' });
  assert.deepEqual(profileLogic.displayProfile(profile), { avatar: 'sailor', level: 3 });
  assert.deepEqual(profileLogic.normalizeDisplayProfile({ avatar: 'carpenter', level: 5 }), { avatar: 'helmsman17', level: 5 });
  assert.deepEqual(profileLogic.normalizeDisplayProfile({ avatar: 'cartographer', level: 4 }), { avatar: 'sailingMaster18', level: 4 });
  for (const id of ['carpenter', 'signaler', 'firstMate', 'sailmaker', 'cartographer', 'cook', 'keeper', 'pilot']) {
    assert.equal(Object.hasOwn(profileLogic.avatars, id), false);
  }
  assert.deepEqual(Object.keys(profileLogic.avatars).slice(0, 4), ['captain', 'sailor', 'navigator', 'admiral']);
});

test('all twenty-four avatars use unique positions in the packaged atlases', () => {
  const { avatarAtlases, avatars, normalizeDisplayProfile } = profileLogic;
  const entries = Object.entries(avatars);
  assert.equal(entries.length, 24);
  for (const [id, { atlas }] of entries) {
    assert.ok(Object.hasOwn(avatarAtlases, atlas));
    assert.equal(normalizeDisplayProfile({ avatar: id, level: 1 }).avatar, id);
  }
  for (const atlas of Object.keys(avatarAtlases)) {
    const positions = entries.filter(([, avatar]) => avatar.atlas === atlas).map(([, avatar]) => avatar.position);
    assert.deepEqual(positions.sort(), ['0% 0%', '0% 100%', '100% 0%', '100% 100%']);
  }
});

test('rating streaks are independent for each rank and mode', () => {
  const profile = profileLogic.read({ getItem: () => '{"onlineStreak":12,"botStreak":-8}' });
  const smallRank = 'morskaya_svinka';
  const largeRank = 'pirate_king';
  function change(mode, rank, won, rating) {
    const currentRating = () => (mode === 'pvp' ? profile.rating : profile.botRating)?.points ?? 100;
    const before = currentRating();
    profileLogic.record(profile, { mode, rank, won, opponent: { name: 'Флинт' }, reward: { xp: 0, rating } });
    return currentRating() - before;
  }
  for (let match = 1; match <= 11; match++) {
    assert.equal(change('pvp', smallRank, true, 10), 10 + 2 * (match - 1));
  }
  assert.equal(change('pvp', largeRank, true, 50), 50);
  assert.equal(change('pvp', largeRank, true, 50), 60);
  assert.equal(change('pvp', smallRank, true, 10), 32);
  assert.equal(change('pvp', largeRank, false, 50), -50);
  assert.equal(change('pvp', largeRank, false, 50), -60);
  assert.equal(change('pvp', smallRank, false, 10), -10);
  assert.equal(change('bot', largeRank, true, 50), 50);
  assert.equal(change('bot', smallRank, true, 10), 10);
  assert.equal(change('bot', largeRank, true, 50), 60);
});

test('rating follows the victory and defeat bonuses and keeps the fractional floor', () => {
  const { nextRating } = profileLogic;
  const start = { points: 100, exponent: null };
  const update = (rating, streak) => nextRating(rating, streak);
  assert.equal([1, 2, 3, 4].reduce(update, start).points, 152);
  assert.equal([-1, -2, -3, -4].reduce(update, start).points, 48);
  const floor = nextRating({ points: 10, exponent: null }, -1);
  assert.deepEqual(floor, { points: 0, exponent: -1 });
  const recovered = nextRating(floor, 1);
  assert.deepEqual(recovered, { points: 10, exponent: -1 });
  assert.deepEqual(nextRating(recovered, -1), floor);
  assert.deepEqual([-2, -3, -4].reduce(update, floor), { points: 0, exponent: -5 });
});

test('experience thresholds and the five-day nickname wait are exact', () => {
  const levels = [0, 10, 25, 52.5, 100, 180, 312.5, 530, 885, 1462.5, 2400];
  levels.forEach((xp, index) => {
    assert.equal(profileLogic.level(xp), index + 1);
    assert.equal(profileLogic.nextLevelAt(xp), levels[index + 1]);
    if (index) assert.equal(profileLogic.level(xp - 0.01), index);
  });
  assert.equal(profileLogic.nextNicknameChange({ nicknameChanged: 1000 }), 432001000);
});
