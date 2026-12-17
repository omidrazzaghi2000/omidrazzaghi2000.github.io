globalThis.ShajarehGraph = (() => {
'use strict';

const { avatar, byId, childrenOf, fullName, parentsOf, roleLabels, spousesOf, years } = ShajarehModel;

const cardWidth = 84;
const cardHeight = 132;
const step = 104;
const rowStep = 169;
const margin = 30;
const svgNamespace = 'http://www.w3.org/2000/svg';

function branch(items, children) {
  const width = (items.length - 1) * step + cardWidth;
  const contour = [[-width / 2, width / 2]];
  const placed = [];
  const childContour = [];
  for (const child of children) {
    const shift = placed.length
      ? Math.max(...child.tree.contour.slice(0, childContour.length)
        .map(([left], depth) => childContour[depth][1] + 30 - left))
      : 0;
    placed.push({ ...child, shift });
    child.tree.contour.forEach(([left, right], depth) => {
      const row = childContour[depth];
      childContour[depth] = row
        ? [Math.min(left + shift, row[0]), Math.max(right + shift, row[1])]
        : [left + shift, right + shift];
    });
  }
  if (placed.length) {
    const offset = (placed[0].shift + placed.at(-1).shift) / 2;
    for (const child of placed) child.shift -= offset;
    contour.push(...childContour.map(([left, right]) => [left - offset, right - offset]));
  }
  return { items, children: placed, contour };
}

function ancestorTree(db, origin, expanded) {
  const visited = new Set([origin]);
  function parents(id, depth) {
    const links = [...parentsOf(db, id)].sort((first, second) =>
      ['father', 'parent', 'mother'].indexOf(first.role) - ['father', 'parent', 'mother'].indexOf(second.role));
    if (!links.length && depth > 0 && !expanded.has(id)) return null;
    const items = links.map(link => ({ id: link.parent }));
    if (items.length < 2 && !links.some(link => link.role === 'father')) items.unshift({ role: 'father', anchor: id });
    if (items.length < 2) items.push({ role: 'mother', anchor: id });
    const children = [];
    items.forEach((item, index) => {
      if (!item.id || visited.has(item.id)) return;
      visited.add(item.id);
      const tree = parents(item.id, depth + 1);
      if (tree) children.push({ tree, index });
      else item.expand = true;
    });
    return branch(items, children);
  }
  return branch([{ id: origin }], [{ tree: parents(origin, 0), index: 0 }]);
}

function descendantTree(db, origin) {
  const visited = new Set();
  function family(id, otherParentIds) {
    visited.add(id);
    const childIds = childrenOf(db, id).map(link => link.child);
    const relationships = spousesOf(db, id).map(link => link.other);
    const coParents = childIds.flatMap(child => parentsOf(db, child).map(link => link.parent));
    const partners = [...new Set([...relationships, ...coParents])].filter(other => other !== id && !otherParentIds.has(other));
    const left = partners.filter((_, index) => index % 2 !== 0).reverse();
    const right = partners.filter((_, index) => index % 2 === 0);
    const items = [...left, id, ...right].map(person => ({ id: person }));
    const personIndex = left.length;
    const children = [];
    for (const child of childIds) {
      if (visited.has(child)) continue;
      const second = parentsOf(db, child).find(link => link.parent !== id)?.parent;
      const partnerIndex = items.findIndex(item => item.id === second);
      children.push({
        tree: family(child, new Set(items.map(item => item.id))),
        index: partnerIndex < 0 ? personIndex : (personIndex + partnerIndex) / 2,
        couple: partnerIndex >= 0,
      });
    }
    return { ...branch(items, children), originIndex: personIndex };
  }
  return family(origin, new Set());
}

function svgElement(name, attributes) {
  const element = document.createElementNS(svgNamespace, name);
  for (const [attribute, value] of Object.entries(attributes)) element.setAttribute(attribute, value);
  return element;
}

function el(tag, className, content) {
  const element = document.createElement(tag);
  element.className = className;
  if (content) element.textContent = content;
  return element;
}

function drawCard(fragment, db, item, x, y, handlers) {
  const card = el('button', 'person-card');
  card.type = 'button';
  card.style.left = `${x - cardWidth / 2}px`;
  card.style.top = `${y}px`;
  if (item.id) {
    const person = byId(db, item.id);
    if (!person) return;
    if (item.id === db.origin) card.classList.add('is-origin');
    card.dataset.person = item.id;
    card.setAttribute('aria-label', fullName(person));
    card.title = fullName(person);
    const image = el('img', 'portrait person-avatar');
    image.src = avatar(person);
    image.alt = '';
    image.draggable = false;
    card.append(image, el('span', 'given-name', person.given), el('strong', 'family-name', person.family),
      el('span', 'life-years person-dates', years(person)));
    card.addEventListener('click', () => handlers.person(person.id));
  } else {
    card.classList.add('is-placeholder');
    card.dataset.role = item.role;
    card.append(el('span', 'placeholder-icon', '+'), el('span', 'placeholder-label', `افزودن ${roleLabels[item.role]}`));
    card.addEventListener('click', () => handlers.relation(item.anchor, item.role));
  }
  fragment.append(card);
  if (!item.expand) return;
  const expand = el('button', 'branch-toggle', '⌃');
  expand.type = 'button';
  expand.style.left = `${x}px`;
  expand.style.top = `${y - 11}px`;
  expand.setAttribute('aria-label', `نمایش جایگاه والدین ${fullName(byId(db, item.id))}`);
  expand.title = 'نمایش جایگاه والدین';
  expand.addEventListener('click', () => handlers.expand(item.id));
  fragment.append(expand);
}

function paintTree(world, db, expanded, handlers) {
  const ascending = db.direction === 'ancestors';
  const tree = ascending ? ancestorTree(db, db.origin, expanded) : descendantTree(db, db.origin);
  const min = Math.min(...tree.contour.map(row => row[0]));
  const max = Math.max(...tree.contour.map(row => row[1]));
  const width = max - min + margin * 2;
  const height = (tree.contour.length - 1) * rowStep + cardHeight + margin * 2;
  const rootX = margin - min;
  const rootY = ascending ? height - margin - cardHeight : margin;
  const rootIndex = tree.items.findIndex(item => item.id === db.origin);
  const rootPersonX = rootX + (rootIndex - (tree.items.length - 1) / 2) * step;
  world.style.width = `${width}px`;
  world.style.height = `${height}px`;
  const lines = svgElement('svg', { class: 'tree-links', width, height, 'aria-hidden': 'true' });
  const cards = document.createDocumentFragment();
  function draw(node, x, y) {
    const first = x - (node.items.length - 1) * step / 2;
    const centerY = y + cardHeight / 2;
    node.items.forEach((item, index) => {
      const cardX = first + index * step;
      drawCard(cards, db, item, cardX, y, handlers);
      if (index === 0) return;
      const start = cardX - step + cardWidth / 2;
      const end = cardX - cardWidth / 2;
      lines.append(svgElement('path', { d: `M${start} ${centerY}H${end}`, class: 'partner-link' }),
        svgElement('circle', { cx: (start + end) / 2, cy: centerY, r: 2.7, class: 'joint-dot' }));
    });
    for (const child of node.children) {
      const childX = x + child.shift;
      const childY = y + (ascending ? -rowStep : rowStep);
      const fromX = first + child.index * step;
      const fromY = ascending ? y : child.couple ? centerY : y + cardHeight;
      const toY = ascending && child.tree.items.length > 1 ? childY + cardHeight / 2
        : ascending ? childY + cardHeight : childY;
      const row = ascending ? y - (rowStep - cardHeight) / 2 : childY - (rowStep - cardHeight) / 2;
      const actualEnd = ascending ? childX
        : childX + (child.tree.originIndex - (child.tree.items.length - 1) / 2) * step;
      lines.append(svgElement('path', { d: elbow(fromX, fromY, actualEnd, toY, row), class: 'family-link' }));
      draw(child.tree, childX, childY);
    }
  }
  draw(tree, rootX, rootY);
  world.replaceChildren(lines, cards);
  return { width, height, rootX: rootPersonX, rootY: rootY + cardHeight / 2 };
}

function elbow(x, y, endX, endY, middle) {
  if (x === endX) return `M${x} ${y}V${endY}`;
  const rx = Math.min(7, Math.abs(endX - x) / 2) * Math.sign(endX - x);
  const ry = 7 * Math.sign(endY - y);
  return `M${x} ${y}V${middle - ry}Q${x} ${middle} ${x + rx} ${middle}H${endX - rx}Q${endX} ${middle} ${endX} ${middle + ry}V${endY}`;
}

return { paintTree };
})();
