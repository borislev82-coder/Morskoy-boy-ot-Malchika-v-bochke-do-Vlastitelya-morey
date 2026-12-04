'use strict';

(() => {
  const storageKey = 'captain_profile_v1';
  const nicknameDelay = 5 * 24 * 60 * 60 * 1000;
  const thresholds = [0, 10, 25, 52.5, 100, 180, 312.5, 530, 885, 1462.5, 2400];
  const experienceByRank = {
    morskaya_svinka: [10, 25],
    yungenysh: [15, 30],
    salaga: [20, 45],
    yunga: [35, 50],
    matros: [40, 65],
    kanonir: [50, 85],
    botsman: [55, 100],
    kvartirmeyster: [60, 120],
    kapitan: [75, 140],
    komandor: [100, 200],
    admiral: [115, 250],
    gross_admiral: [135, 400],
    lord_admiral: [150, 750],
    pirate_king: [400, 2000]
  };
  const rewardFields = ['xpWin', 'xpLoss', 'ratingWin', 'ratingLoss'];
  const defaultRewards = Object.fromEntries(['pvp', 'bot'].map(mode => [
    mode,
    Object.fromEntries(Object.entries(experienceByRank).map(([rank, [loss, win]]) => [
      rank,
      { xpWin: win / (mode === 'bot' ? 200 : 100), xpLoss: loss / (mode === 'bot' ? 200 : 100),
        ratingWin: mode === 'bot' ? 0 : 10, ratingLoss: mode === 'bot' ? 0 : 10 }
    ]))
  ]));

  function validRewardConfig(config) {
    return Object.keys(defaultRewards).every(mode => Object.keys(experienceByRank).every(rank =>
      rewardFields.every(field => {
        const amount = config?.[mode]?.[rank]?.[field];
        if (typeof amount !== 'number' || amount < 0) return false;
        const milli = Math.round(amount * 1000);
        return Number.isSafeInteger(milli) && amount === milli / 1000;
      })
    ));
  }

  function rewardFor(config, mode, rank, won) {
    const row = config[mode][rank];
    return won ? { xp: row.xpWin, rating: row.ratingWin } : { xp: row.xpLoss, rating: row.ratingLoss };
  }
  const avatarAtlases = {
    crew: 'assets/icons/crew-portraits.webp',
    fleet17: 'assets/icons/fleet-17-portraits.webp',
    fleet17Crew: 'assets/icons/fleet-17-crew-portraits.webp',
    fleet18: 'assets/icons/fleet-18-portraits.webp',
    women18: 'assets/icons/fleet-18-women-portraits.webp',
    pirates: 'assets/icons/pirate-portraits.webp'
  };
  const avatars = {
    captain: { name: 'Капитан', atlas: 'crew', position: '0% 0%' },
    sailor: { name: 'Матрос', atlas: 'crew', position: '100% 0%' },
    navigator: { name: 'Штурман', atlas: 'crew', position: '0% 100%' },
    admiral: { name: 'Адмирал', atlas: 'crew', position: '100% 100%' },
    helmsman17: { name: 'Рулевой', atlas: 'fleet17', position: '0% 0%' },
    gunner17: { name: 'Корабельный канонир', atlas: 'fleet17', position: '100% 0%' },
    seaman17: { name: 'Матрос', atlas: 'fleet17', position: '0% 100%' },
    officer17: { name: 'Морской офицер', atlas: 'fleet17', position: '100% 100%' },
    midshipman17: { name: 'Мичман', atlas: 'fleet17Crew', position: '0% 0%' },
    privateer17: { name: 'Капер', atlas: 'fleet17Crew', position: '100% 0%' },
    pilot17: { name: 'Лоцман', atlas: 'fleet17Crew', position: '0% 100%' },
    frigateCaptain17: { name: 'Капитан фрегата', atlas: 'fleet17Crew', position: '100% 100%' },
    lieutenant18: { name: 'Лейтенант флота', atlas: 'fleet18', position: '0% 0%' },
    boatswain18: { name: 'Боцман', atlas: 'fleet18', position: '100% 0%' },
    sailingMaster18: { name: 'Штурман', atlas: 'fleet18', position: '0% 100%' },
    marine18: { name: 'Морской пехотинец', atlas: 'fleet18', position: '100% 100%' },
    apprentice18: { name: 'Ученица корабельного плотника', atlas: 'women18', position: '0% 0%' },
    marineWoman18: { name: 'Морская пехота', atlas: 'women18', position: '100% 0%' },
    pirateWoman18: { name: 'Пиратка', atlas: 'women18', position: '0% 100%' },
    expeditionWoman18: { name: 'Участница экспедиции', atlas: 'women18', position: '100% 100%' },
    pirateQueen: { name: 'Королева пиратов', atlas: 'pirates', position: '0% 0%' },
    pirateCaptain: { name: 'Капитан-пират', atlas: 'pirates', position: '100% 0%' },
    boarder: { name: 'Абордажница', atlas: 'pirates', position: '0% 100%' },
    pirateNavigator: { name: 'Пиратский штурман', atlas: 'pirates', position: '100% 100%' }
  };
  const previousAvatars = {
    storm: 'sailor',
    carpenter: 'helmsman17',
    signaler: 'seaman17',
    firstMate: 'officer17',
    sailmaker: 'gunner17',
    cartographer: 'sailingMaster18',
    cook: 'boatswain18',
    keeper: 'marine18',
    pilot: 'lieutenant18'
  };
  const emptyRecord = () => ({ wins: 0, losses: 0, streak: 0, history: [], opponents: {} });

  function read(storage) {
    const defaults = { id: null, avatar: 'captain', nicknameChanged: null, xp: 0, rating: { points: 100, exponent: null }, botRating: null, results: [], bot: {}, pvp: {} };
    try {
      const stored = storage.getItem(storageKey);
      return stored ? { ...defaults, ...JSON.parse(stored) } : defaults;
    } catch {
      return defaults;
    }
  }

  function write(storage, profile) {
    storage.setItem(storageKey, JSON.stringify(profile));
  }

  function nextStreak(previous, won) {
    return won ? Math.max(previous, 0) + 1 : Math.min(previous, 0) - 1;
  }

  function nextRating(rating, streak, base = 10) {
    if (!base) return rating;
    const delta = base * (1 + (Math.abs(streak) - 1) / 5);
    if (streak > 0) return { points: Math.round((rating.points + delta) * 10000) / 10000, exponent: rating.exponent };
    if (rating.points === 0) return { points: 0, exponent: rating.exponent === -1 ? -3 : rating.exponent - 1 };
    const points = Math.round((rating.points - delta) * 10000) / 10000;
    return points > 0 || (points === 0 && rating.exponent != null)
      ? { points, exponent: rating.exponent }
      : { points: 0, exponent: -1 };
  }

  function record(profile, { id, mode, rank, won, opponent, reward }) {
    if (!Object.hasOwn(experienceByRank, rank) || (mode !== 'bot' && mode !== 'pvp')) return false;
    if (id && profile.results.includes(id)) return false;
    if (id) {
      profile.results.push(id);
      if (profile.results.length > 128) profile.results.shift();
    }
    const entry = profile[mode][rank] ??= emptyRecord();
    const stat = won ? 'wins' : 'losses';
    entry[stat]++;
    entry.streak = nextStreak(entry.streak, won);
    entry.history.push(entry.streak);
    if (entry.history.length > 24) entry.history.shift();
    const { xp, rating } = reward ?? rewardFor(defaultRewards, mode, rank, won);
    const streakBonus = entry.streak >= 2 ? (mode === 'bot' ? 500 : 1000) : 0;
    profile.xp = (Math.round(profile.xp * 1000) + Math.round(xp * 1000) + streakBonus) / 1000;
    if (mode === 'pvp') {
      const key = 'opponent:' + (opponent.id || opponent.name);
      const rival = entry.opponents[key] ??= { name: opponent.name, wins: 0, losses: 0 };
      rival.name = opponent.name;
      rival[stat]++;
      profile.rating = nextRating(profile.rating, entry.streak, rating);
    } else if (rating) {
      profile.botRating = nextRating(profile.botRating ?? { points: 100, exponent: null }, entry.streak, rating);
    }
    return entry;
  }

  const level = xp => thresholds.findLastIndex(threshold => xp >= threshold) + 1;
  const nextLevelAt = xp => thresholds.find(threshold => threshold > xp);
  const nextNicknameChange = profile => profile.nicknameChanged == null ? 0 : profile.nicknameChanged + nicknameDelay;
  const statsFor = (profile, mode, rank) => profile[mode][rank] ?? emptyRecord();
  const winRate = ({wins,losses}) => wins + losses ? wins / (wins + losses) : null;
  function avatarId(id) {
    if (typeof id !== 'string') return 'captain';
    if (Object.hasOwn(avatars, id)) return id;
    return Object.hasOwn(previousAvatars, id) ? previousAvatars[id] : 'captain';
  }

  function displayProfile(profile) {
    return { avatar: avatarId(profile?.avatar), level: level(profile.xp) };
  }

  function normalizeDisplayProfile(display) {
    const suppliedLevel = display?.level;
    return {
      avatar: avatarId(display?.avatar),
      level: Number.isInteger(suppliedLevel) && suppliedLevel >= 1 && suppliedLevel <= thresholds.length ? suppliedLevel : 1
    };
  }

  const api = { read, write, record, level, nextLevelAt, nextNicknameChange, statsFor, winRate, nextRating, avatarAtlases, avatars, displayProfile, normalizeDisplayProfile, defaultRewards, rewardFields, validRewardConfig, rewardFor };
  if (typeof module === 'object') module.exports = api;
  else globalThis.captainProfile = api;
})();
