'use strict';

(() => {
  const node = typeof module === 'object' && module.exports;
  const bank = node ? require('./algebra-bank') : window.captainAlgebraBank;
  const RANK_ID = 'botsman';
  const ENABLED = false;
  const UNAVAILABLE_MESSAGE = ENABLED
    ? 'Алгебраический морской бой открыт только по пятницам по времени Бишкека.'
    : 'Алгебраический морской бой временно отключён.';
  const bishkekWeekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Asia/Bishkek' });
  const isOpen = (now = Date.now()) => ENABLED && bishkekWeekday.format(now) === 'Fri';

  function shuffled(items) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function createDeck() {
    return {
      ordinary: shuffled(bank.filter(task => task.options)),
      difficult: shuffled(bank.filter(task => !task.options))
    };
  }

  function question(deck, step) {
    const position = step % 5;
    const cycle = Math.floor(step / 5);
    const task = position < 3
      ? deck.ordinary[3 * cycle + position]
      : deck.difficult[2 * cycle + position - 3];
    const options = task.options ? shuffled(task.options) : null;
    return { ...task, options, position, answer: options ? options.indexOf(task.answer) : task.answer };
  }

  function check(task, input) {
    if (task.options) return Number.isInteger(input) && input === task.answer;
    if (typeof input !== 'string' || input.length > 40) return false;
    const value = input.trim().replace(/\s*(?:см\.?|°|%)$/i, '').replaceAll(',', '.');
    const parts = /^(\d+(?:\.\d+)?)\s*(?:\/\s*(\d+(?:\.\d+)?))?$/.exec(value);
    return Boolean(parts && Number(parts[1]) / Number(parts[2] ?? 1) === task.answer);
  }

  function publicTask({ prompt, options, position, topic, diagram }) {
    return { prompt, options, position, topic, diagram };
  }

  const algebra = { RANK_ID, UNAVAILABLE_MESSAGE, isOpen, createDeck, question, check, publicTask };
  if (node) module.exports = algebra;
  else window.captainAlgebra = algebra;
})();
