'use strict';

(() => {
  const palette = ['#488c91', '#b86b58', '#aa863e', '#7474ae'];
  const neutral = '#293c43';
  const namespace = 'captain-sectors:';
  const rules = window.captainSpecial;
  function read(id) {
    try { return JSON.parse(window.captainAccount.storage.getItem(namespace + id)) ?? {}; }
    catch { return {}; }
  }
  function save(id, data) { window.captainAccount.storage.setItem(namespace + id, JSON.stringify(data)); }

  function open(config, onClose) {
    const standard = rules.layout(config);
    const saved = read(config.id);
    const original = rules.inspectSectors(config, saved.draft ?? saved.applied).owner ?? standard.owner;
    let cells = original.slice();
    const fixed = new Set(rules.protectedCells(config));
    let chosen = 0;
    let start = null;
    let pointer = null;
    let focus = null;
    const undo = [];
    const dialog = document.createElement('dialog');
    dialog.className = 'sector-editor';
    dialog.setAttribute('aria-labelledby', 'sector-editor-heading');
    dialog.innerHTML = '<header><div><h2 id="sector-editor-heading">Конструктор секторов</h2><p data-se="setup"></p></div>' +
      '<button type="button" class="btn btn-secondary" data-se="close">Закрыть</button></header>' +
      '<div class="sector-editor__main"><div><canvas data-se="map" width="640" height="640" tabindex="0" ' +
      'aria-label="Раскраска поля. Стрелки перемещают рамку. Enter выбирает угол или закрашивает клетку."></canvas>' +
      '<p class="sector-editor__status" data-se="selection" aria-live="polite"></p></div>' +
      '<aside><div class="sector-editor__colors" data-se="palette" aria-label="Цвет участка"></div>' +
      '<label>Инструмент <select data-se="tool"><option value="rectangle">Прямоугольник</option><option value="single">Клетка</option></select></label>' +
      '<label>Размер блока <select data-se="snap"><option>1</option><option>2</option><option>5</option><option>10</option></select></label>' +
      '<p class="sector-editor__hint" data-se="hint"></p>' +
      '<div class="sector-editor__actions"><button type="button" class="btn btn-secondary" data-se="undo">Отменить</button>' +
      '<button type="button" class="btn btn-secondary" data-se="reset">Стандартное поле</button></div>' +
      '<p class="sector-editor__status" role="status" data-se="status"></p>' +
      '<div class="sector-editor__actions"><button type="button" class="btn btn-secondary" data-se="save">Сохранить черновик</button>' +
      '<button type="button" class="btn btn-primary" data-se="apply">Использовать в игре</button></div></aside></div>';
    const ui = Object.fromEntries([...dialog.querySelectorAll('[data-se]')].map(node => [node.dataset.se, node]));
    const n = config.size;
    const map = ui.map;
    const ctx = map.getContext('2d');
    const square = map.width / n;
    const countOf = button => Number(button.dataset.owner);
    ui.setup.textContent = config.label + ' · ' + n + '×' + n;
    ui.close.onclick = () => dialog.close();
    dialog.addEventListener('close', () => { dialog.remove(); onClose?.(); }, { once: true });

    const buttons = [...Array.from({ length: config.players }, (_, slot) => slot), -1].map(slot => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.owner = slot;
      button.style.setProperty('--chip', palette[slot] ?? neutral);
      const name = document.createElement('span');
      const count = document.createElement('small');
      name.textContent = slot === -1 ? 'Нейтральная зона' :
        config.formatId === '3-team' && slot === 0 ? 'Игрок 1 · одиночка' : 'Игрок ' + (slot + 1);
      button.append(name, count);
      button.onclick = () => { chosen = slot; redraw(); };
      ui.palette.append(button);
      return button;
    });

    function block(cell) {
      const snap = Number(ui.snap.value);
      const r = Math.floor(cell.r / snap) * snap;
      const c = Math.floor(cell.c / snap) * snap;
      return { r, c, endR: Math.min(n - 1, r + snap - 1), endC: Math.min(n - 1, c + snap - 1) };
    }
    function selection(a, b) {
      const from = block(a);
      const to = block(b);
      return { top: Math.min(from.r, to.r), bottom: Math.max(from.endR, to.endR),
        left: Math.min(from.c, to.c), right: Math.max(from.endC, to.endC) };
    }
    function record() {
      undo.push(cells.slice());
      if (undo.length > 40) undo.shift();
    }
    function paint(a, b) {
      const area = selection(a, b);
      const edited = [];
      for (let r = area.top; r <= area.bottom; r++) {
        for (let c = area.left; c <= area.right; c++) {
          const at = r * n + c;
          if (!fixed.has(at) && cells[at] !== chosen) edited.push(at);
        }
      }
      if (edited.length) {
        record();
        for (const at of edited) cells[at] = chosen;
      }
      start = null;
      redraw();
    }
    function redraw(message) {
      for (const [at, slot] of cells.entries()) {
        const row = Math.floor(at / n);
        const col = at % n;
        const x = col * square;
        const y = row * square;
        ctx.fillStyle = palette[slot] ?? neutral;
        ctx.fillRect(x, y, square + .5, square + .5);
        if (fixed.has(at)) {
          ctx.fillStyle = '#f1d496';
          ctx.fillRect(x + square * .17, y + square * .17, square * .66, square * .66);
        }
      }
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#14262c77';
      ctx.beginPath();
      for (let at = 1; at < n; at++) {
        const xy = at * square;
        ctx.moveTo(xy, 0);
        ctx.lineTo(xy, map.height);
        ctx.moveTo(0, xy);
        ctx.lineTo(map.width, xy);
      }
      ctx.stroke();
      const cursor = pointer?.last ?? focus;
      const a = start ?? pointer?.first ?? cursor;
      if (cursor && a) {
        const edge = selection(a, ui.tool.value === 'single' ? a : cursor);
        ctx.lineWidth = Math.max(2, square * .12);
        ctx.strokeStyle = '#fff2bf';
        ctx.strokeRect(edge.left * square + 1, edge.top * square + 1,
          (edge.right - edge.left + 1) * square - 2, (edge.bottom - edge.top + 1) * square - 2);
      }
      ui.selection.textContent = cursor ? 'Строка ' + (cursor.r + 1) + ' · столбец ' + (cursor.c + 1) +
        (start ? ' · выберите второй угол' : '') : (fixed.size ? 'Светлые клетки Морского Хряка защищены.' : '');
      const check = rules.inspectSectors(config, rules.encodeSectors(cells));
      for (const button of buttons) {
        const slot = countOf(button);
        button.setAttribute('aria-pressed', String(chosen === slot));
        button.lastElementChild.textContent = (slot < 0 ? check.neutral : check.counts[slot]) + ' кл.';
      }
      ui.hint.textContent = ui.tool.value === 'rectangle'
        ? 'Перетащите рамку или укажите два угла. Блоком можно закрасить сразу несколько клеток.'
        : 'Нажмите на клетку, чтобы назначить ей выбранный цвет.';
      ui.status.textContent = message ?? check.error ?? 'Площади подходят для партии.';
      ui.apply.disabled = Boolean(check.error);
      ui.undo.disabled = !undo.length;
    }
    function point(event) {
      const rect = map.getBoundingClientRect();
      const cell = (value, dimension) => Math.max(0, Math.min(n - 1, Math.floor(value / dimension * n)));
      return { r: cell(event.clientY - rect.top, rect.height), c: cell(event.clientX - rect.left, rect.width) };
    }
    function click(cell) {
      if (ui.tool.value === 'single') paint(cell, cell);
      else if (start) paint(start, cell);
      else { start = cell; redraw(); }
    }
    map.onpointerdown = event => {
      if (event.button !== 0 || pointer) return;
      const cell = point(event);
      focus = cell;
      pointer = { id: event.pointerId, first: cell, last: cell };
      map.setPointerCapture(event.pointerId);
      redraw();
    };
    map.onpointermove = event => {
      if (pointer && pointer.id !== event.pointerId) return;
      focus = point(event);
      if (pointer) pointer.last = focus;
      redraw();
    };
    map.onpointerleave = () => {
      if (pointer) return;
      focus = null;
      redraw();
    };
    map.onpointerup = event => {
      if (!pointer || pointer.id !== event.pointerId) return;
      const { first } = pointer;
      const to = point(event);
      pointer = null;
      focus = to;
      if (ui.tool.value === 'rectangle' && (first.r !== to.r || first.c !== to.c)) paint(start ?? first, to);
      else click(to);
    };
    map.onpointercancel = () => { pointer = null; start = null; redraw(); };
    map.onkeydown = event => {
      const vector = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[event.key];
      if (vector) {
        event.preventDefault();
        const from = focus ?? { r: 0, c: 0 };
        focus = { r: Math.max(0, Math.min(n - 1, from.r + vector[0])),
          c: Math.max(0, Math.min(n - 1, from.c + vector[1])) };
        redraw();
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        click(focus ?? { r: 0, c: 0 });
      }
    };
    ui.undo.onclick = () => { cells = undo.pop(); start = null; redraw(); };
    ui.reset.onclick = () => { record(); cells = standard.owner.slice(); start = null; redraw(); };
    ui.tool.onchange = ui.snap.onchange = () => { start = null; redraw(); };
    ui.save.onclick = () => {
      try {
        save(config.id, { ...read(config.id), draft: rules.encodeSectors(cells) });
        redraw('Черновик сохранён для этого формата и размера.');
      } catch { redraw('Браузер не разрешил сохранить макет.'); }
    };
    ui.apply.onclick = () => {
      try {
        const draft = rules.encodeSectors(cells);
        rules.verifySectors(config, draft);
        save(config.id, { draft, applied: draft, enabled: true });
        dialog.close();
      } catch (error) { redraw(error.message); }
    };
    document.body.append(dialog);
    dialog.showModal();
    redraw();
  }

  window.sectorEditor = {
    open, read,
    active(id) {
      const stored = read(id);
      const config = rules.scenario(id);
      return config && stored.enabled && !rules.inspectSectors(config, stored.applied).error ? stored.applied : null;
    },
    enable(id, enabled) { save(id, { ...read(id), enabled }); }
  };
})();
