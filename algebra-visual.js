'use strict';

window.renderAlgebraDiagram = (container, diagram) => {
  const html = (tag, text) => {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const svg = (tag, attributes, text) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const figure = html('figure');
  figure.className = 'algebra-figure';
  container.replaceChildren(figure);
  if (diagram.given) figure.append(html('figcaption', diagram.given));

  if (diagram.kind === 'table') {
    const wrap = html('div');
    wrap.className = 'algebra-table-scroll';
    const table = html('table');
    table.setAttribute('aria-label', diagram.given || 'Данные задачи');
    const header = html('tr');
    for (const heading of diagram.head) {
      const cell = html('th', heading);
      cell.scope = 'col';
      header.append(cell);
    }
    const head = html('thead');
    head.append(header);
    table.append(head);
    const body = html('tbody');
    for (const row of diagram.rows) {
      const line = html('tr');
      for (const [index, value] of row.entries()) {
        const cell = html(index === 0 ? 'th' : 'td', value);
        if (index === 0) cell.scope = 'row';
        line.append(cell);
      }
      body.append(line);
    }
    table.append(body);
    wrap.append(table);
    figure.append(wrap);
    return;
  }

  const image = svg('svg', { viewBox: '0 0 480 180', role: 'img' });
  const line = (x1, y1, x2, y2, style = '') => svg('line', { x1, y1, x2, y2, class: `diagram-line ${style}` });
  const circle = (cx, cy, r, style) => svg('circle', { cx, cy, r, class: style });
  const label = (x, y, value) => svg('text', { x, y, 'text-anchor': 'middle', class: 'diagram-label' }, value);
  figure.append(image);

  if (diagram.kind === 'plot') {
    image.setAttribute('aria-label', diagram.description);
    for (const [kind, ...data] of diagram.marks) {
      if (kind === 'line') image.append(line(...data));
      if (kind === 'circle') {
        const [x, y, r, style = ''] = data;
        image.append(circle(x, y, r, `diagram-outline ${style}`));
      }
      if (kind === 'point') {
        const [x, y, name, dx, dy] = data;
        image.append(circle(x, y, 4, 'diagram-dot'), label(x + dx, y + dy, name));
      }
      if (kind === 'arc') {
        const [x1, y1, x2, y2, radius] = data;
        image.append(svg('path', { d: `M${x1},${y1} A${radius},${radius} 0 0 1 ${x2},${y2}`, class: 'diagram-line accent' }));
      }
    }
    return;
  }

  if (diagram.kind === 'graph') {
    image.setAttribute('aria-label', `Вершины: ${diagram.vertices.join(', ')}. Рёбра: ${diagram.edges.join(', ') || 'нет'}.`);
    const positions = new Map(diagram.vertices.map((vertex, index) => {
      const angle = Math.PI + 2 * Math.PI * index / diagram.vertices.length;
      return [vertex, [240 + 137 * Math.cos(angle), 90 + 59 * Math.sin(angle)]];
    }));
    for (const [a, b] of diagram.edges) {
      const [x1, y1] = positions.get(a);
      const [x2, y2] = positions.get(b);
      if (a === b) {
        const offset = x1 < 240 ? -19 : 19;
        image.append(circle(x1 + offset, y1, 15, 'diagram-outline'));
      } else {
        image.append(line(x1, y1, x2, y2));
      }
    }
    for (const [vertex, [x, y]] of positions) {
      image.append(circle(x, y, 16, 'diagram-vertex'), label(x, y + 6, vertex));
    }
    return;
  }

  image.setAttribute('aria-label', diagram.labels.map((name, i) => `${name}: ${diagram.values[i]}`).join('; '));
  const max = Math.max(...diagram.values);
  const baseline = 141;
  const column = 340 / diagram.labels.length;
  const width = diagram.histogram ? column : Math.min(60, column - 18);
  const yFor = value => baseline - (value / max) * 104;
  image.append(line(67, yFor(max), 414, yFor(max), 'guide'), line(67, baseline, 414, baseline));
  image.append(label(49, yFor(max) + 6, max), label(49, baseline + 6, '0'));
  diagram.values.forEach((value, i) => {
    const x = 70 + (i + 0.5) * column;
    const y = yFor(value);
    image.append(svg('rect', { x: x - width / 2, y, width, height: baseline - y, class: 'diagram-bar' }));
    image.append(label(x, Math.max(20, y - 8), value), label(x, 167, diagram.labels[i]));
  });
};
