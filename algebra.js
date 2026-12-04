'use strict';

(() => {
  const FRIDAY_MESSAGE = 'Алгебраический морской бой открыт только по пятницам по времени Бишкека.';
  const bishkekWeekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Asia/Bishkek' });
  const isOpen = (now = Date.now()) => bishkekWeekday.format(now) === 'Fri';
  const pick = items => items[Math.floor(Math.random() * items.length)];
  const integer = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
  const ordinary = [
    () => ['Как называется отрезок от центра окружности до точки на окружности?', 'Радиус', 'Хорда', 'Диаметр', 'Дуга'],
    () => ['Как называется хорда, проходящая через центр окружности?', 'Диаметр', 'Радиус', 'Дуга', 'Касательная'],
    () => ['Что называют хордой?', 'Отрезок между двумя точками окружности', 'Часть окружности между двумя её точками', 'Отрезок от центра до окружности', 'Любую прямую через центр'],
    () => ['Что называют кругом?', 'Часть плоскости, ограниченную окружностью', 'Только границу круга', 'Все хорды через центр', 'Половину диаметра'],
    () => ['Что точнее всего описывает окружность?', 'Все точки плоскости на заданном расстоянии от центра', 'Все точки внутри круга', 'Все точки одной прямой', 'Все точки на одном радиусе'],
    () => ['Каким инструментом переносят расстояние с одного места карты на другое, сохраняя раствор ножек?', 'Циркулем-измерителем', 'Транспортиром', 'Компасом', 'Угольником'],
    () => ['Какой инструмент в задаче на построение проводят через две заданные точки, чтобы получить прямую?', 'Линейка', 'Циркуль', 'Компас', 'Транспортир'],
    () => ['Что делает биссектриса угла?', 'Делит угол на два равных угла', 'Всегда образует прямой угол', 'Делит противоположную сторону пополам в любом треугольнике', 'Удваивает угол'],
    () => ['Чему равен угол между отрезком и его серединным перпендикуляром?', '90°', '45°', '60°', '180°'],
    () => ['Что делают на этапе исследования задачи на построение?', 'Выясняют, при каких данных и сколько решений существует', 'Переносят длину отрезка циркулем', 'Строят прямую через две точки', 'Выбирают масштаб карты'],
    () => ['Как называется перпендикуляр, опущенный из вершины треугольника на прямую противоположной стороны?', 'Высота', 'Медиана', 'Радиус', 'Биссектриса'],
    () => {
      const r = integer(3, 16);
      return [`На карте радиус окружности равен ${r} см. Чему равен её диаметр?`, `${2 * r} см`, `${r} см`, `${r + 2} см`, `${3 * r} см`];
    },
    () => {
      const angle = integer(12, 38);
      return [`Биссектриса делит угол ${2 * angle}° пополам. Чему равна каждая часть?`, `${angle}°`, `${2 * angle}°`, `${angle + 5}°`, `${3 * angle}°`];
    }
  ];
  const difficult = [
    () => {
      const r = integer(6, 16);
      const chord = integer(4, 2 * r - 1);
      return [`AB и CD — диаметры окружности с центром O. AB = ${2 * r} см, CB = ${chord} см. Найдите периметр треугольника AOD в сантиметрах.`, 2 * r + chord];
    },
    () => {
      const r = integer(5, 18);
      return [`На карте отмечены две окружности. Радиус второй на 3 см больше радиуса первой, а сумма их диаметров равна ${4 * r + 6} см. Найдите радиус первой в сантиметрах.`, r];
    },
    () => {
      const length = integer(19, 47);
      return [`Отрезок AB равен ${length} см. Циркулем и линейкой нашли его середину M, а затем середину N отрезка AM. Найдите длину NB в сантиметрах.`, 3 * length / 4];
    },
    () => {
      const a = integer(28, 57);
      const b = integer(35, 63);
      return [`В треугольнике ABC угол B равен ${a}°, угол C равен ${b}°. Из вершины A проведена биссектриса AK. Найдите угол BAK в градусах.`, (180 - a - b) / 2];
    },
    () => {
      const r = integer(5, 21);
      const gap = integer(2, 8);
      return [`Две окружности имеют общий центр. Диаметр меньшей равен ${2 * r} см. На одном луче из центра их границы находятся на расстоянии ${gap} см друг от друга. Найдите диаметр большей в сантиметрах.`, 2 * (r + gap)];
    },
    () => {
      const r = integer(4, 15);
      const a = integer(15, 32);
      return [`На прямой отмечены точки A и B, расстояние между ними ${a} см. Из A построили окружность радиусом ${r} см. Найдите сумму расстояний от B до двух точек пересечения окружности с прямой AB в сантиметрах.`, 2 * a];
    }
  ];

  function question(step, previousFamily) {
    const position = step % 5;
    const bank = position < 3 ? ordinary : difficult;
    const family = pick(bank.map((_, index) => index).filter(index => `${bank === ordinary}:${index}` !== previousFamily));
    const [prompt, answer, ...alternatives] = bank[family]();
    const options = alternatives.length ? [answer, ...alternatives] : null;
    if (options) {
      for (let i = options.length - 1; i > 0; i--) {
        const j = integer(0, i);
        [options[i], options[j]] = [options[j], options[i]];
      }
    }
    return { prompt, options, position, answer: options ? options.indexOf(answer) : answer, family: `${bank === ordinary}:${family}` };
  }

  function check(task, input) {
    if (task.options) return Number.isInteger(input) && input === task.answer;
    if (typeof input !== 'string' || input.length > 40) return false;
    const value = input.trim().replace(/\s*(?:см\.?|°)$/i, '').replaceAll(',', '.');
    const parts = /^(\d+(?:\.\d+)?)\s*(?:\/\s*(\d+(?:\.\d+)?))?$/.exec(value);
    return Boolean(parts && Number(parts[1]) / Number(parts[2] ?? 1) === task.answer);
  }

  function publicTask({ prompt, options, position }) {
    return { prompt, options, position };
  }

  const algebra = { FRIDAY_MESSAGE, isOpen, question, check, publicTask };
  if (typeof module === 'object' && module.exports) module.exports = algebra;
  else window.captainAlgebra = algebra;
})();
