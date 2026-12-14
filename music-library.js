'use strict';

(() => {
  const browser = typeof module !== 'object';
  const { RANKS } = browser ? globalThis.battleshipRules : require('./rules');
  const tracks = [
    { file: 'whatsapp-track-3.mp3', title: 'Трек 3', from: 'morskaya_svinka', until: 'yunga' },
    { file: 'stomping-through-the-gale.mp3', title: 'Stomping Through the Gale', from: 'salaga' },
    { file: 'salt-and-timber.mp3', title: 'Salt and Timber', from: 'yunga' },
    { file: 'whatsapp-track-5.mp3', title: 'Трек 5', from: 'matros' },
    { file: 'the-glass-horizon.mp3', title: 'The Glass Horizon', from: 'kanonir' },
    { file: 'beneath-the-sunken-crowns.mp3', title: 'Beneath the Sunken Crowns', from: 'botsman' },
    { file: 'whatsapp-track-4.mp3', title: 'Трек 4', from: 'botsman' },
    { file: 'the-sunken-maw.mp3', title: 'The Sunken Maw', from: 'kvartirmeyster' },
    { file: 'the-weight-of-the-order.mp3', title: 'Вес приказа', from: 'komandor' },
    { file: 'lamps-for-the-absent.mp3', title: 'Огни для тех, кто не вернулся', from: 'gross_admiral' },
    { file: 'a-crown-left-ashore.mp3', title: 'Корона, оставленная на берегу', from: 'pirate_king' },
    { file: 'through-the-knot.mp3', title: 'Through the Knot', from: 'yungenysh', until: 'matros' },
    { file: 'through-a-wooden-seam.mp3', title: 'Through a Wooden Seam', from: 'yungenysh', until: 'matros' },
    { file: 'midday-on-the-cobblestones.mp3', title: 'Midday on the Cobblestones', from: 'yungenysh', until: 'matros' },
    { file: 'an-afternoon-without-words.mp3', title: 'An Afternoon Without Words', from: 'yungenysh', until: 'matros' },
    { file: 'the-first-knot.mp3', title: 'The First Knot', from: 'yungenysh', until: 'matros' },
    { file: 'cold-meridian.mp3', title: 'Cold Meridian', from: 'komandor' },
    { file: 'the-weight-of-sand.mp3', title: 'The Weight of Sand', from: 'admiral' },
    { file: 'beacon-for-the-lost.mp3', title: 'Beacon for the Lost', from: 'pirate_king' }
  ];
  const levels = new Map(RANKS.map(({ id }, index) => [id,index]));

  function tracksForRank(rankId) {
    const level = levels.get(rankId);
    if (level === undefined) return [];
    return tracks.filter(track => levels.get(track.from) <= level &&
      (!track.until || level < levels.get(track.until)));
  }
  function musicCycleForRank(rankId) {
    const available = tracksForRank(rankId);
    if (!available.length) return [];
    const shuffle = () => {
      const pass = available.slice();
      for (let i = pass.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pass[i], pass[j]] = [pass[j], pass[i]];
      }
      return pass;
    };
    const first = shuffle();
    const second = shuffle();
    if (second.length > 1 && first.at(-1) === second[0]) {
      [second[0], second[1]] = [second[1], second[0]];
    }
    // The null slot plays the original day or night theme.
    return [...first, ...second, null];
  }
  const music = { tracks, tracksForRank, musicCycleForRank };
  if (browser) globalThis.battleshipMusic = music;
  else module.exports = music;
})();
