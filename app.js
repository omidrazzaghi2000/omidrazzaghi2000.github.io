(() => {
'use strict';

const {
  avatar, byId, childrenOf, dateLabel, fa, fullName, genderLabels, load, loadWorkspace, marriageData,
  newId, normalize, parentsOf, personData, relate, roleLabels, save, saveWorkspace, spousesOf, years,
} = ShajarehModel;
const { paintTree } = ShajarehGraph;

const $ = id => document.getElementById(id);
const viewport = $('viewport');
const world = $('world');
const dialog = $('panel');
const panel = $('panel-content');
const expanded = new Set();
const collator = new Intl.Collator('fa', { numeric: true });
let workspace = loadWorkspace();
let db = load(workspace);
let view = 'tree';
let geometry;
let transform = { x: 0, y: 0, scale: 1 };
let toastTimer;
let returnFocus;
if (!byId(db, db.origin)) db.origin = db.people[0]?.id;

function element(tag, classes, value) {
  const node = document.createElement(tag);
  if (classes) node.className = classes;
  if (value) node.textContent = value;
  return node;
}

function button(label, classes, action) {
  const node = element('button', classes, label);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function option(label, value, selected) {
  const node = new Option(label, value);
  node.selected = value === selected;
  return node;
}

function announce(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3400);
}

function commit(next) {
  try {
    save(next, workspace);
  } catch {
    throw new Error('فضای ذخیره‌سازی مرورگر کافی نیست یا دسترسی به آن بسته است.');
  }
  db = next;
}

function sortedPeople() {
  return [...db.people].sort((a, b) => collator.compare(`${a.family} ${a.given}`, `${b.family} ${b.given}`));
}

function switchView(next) {
  view = next;
  render();
  if (next === 'tree') fit(true);
}

function setOrigin(id) {
  if (!byId(db, id)) return;
  db.origin = id;
  rememberView();
  expanded.clear();
  closePanel();
  switchView('tree');
}

function rememberView() {
  try {
    save(db, workspace);
  } catch {
    announce('ذخیرهٔ نمای انتخاب‌شده در مرورگر ممکن نشد.');
  }
}

function setDirection(direction) {
  if (db.direction === direction) return;
  db.direction = direction;
  rememberView();
  render();
  fit(true);
}

function syncControls() {
  $('tree-view').hidden = view !== 'tree';
  $('list-view').hidden = view !== 'list';
  for (const [id, active] of [
    ['tree-tab', view === 'tree'], ['list-tab', view === 'list'],
    ['ancestors', db.direction === 'ancestors'], ['descendants', db.direction === 'descendants'],
  ]) {
    const control = $(id);
    control.classList.toggle('is-active', active);
    control.setAttribute(control.getAttribute('role') === 'tab' ? 'aria-selected' : 'aria-pressed', String(active));
  }
  if ($('workspace')) $('workspace').value = workspace;
  $('origin').disabled = !db.people.length;
  for (const id of ['ancestors', 'descendants', 'zoom-in', 'zoom-out', 'fit']) $(id).disabled = !db.people.length;
  $('origin').replaceChildren(...sortedPeople().map(person => option(fullName(person), person.id, db.origin)));
  if ($('tree-person-count')) $('tree-person-count').textContent = fa.format(db.people.length);
}

function render() {
  syncControls();
  if (view === 'list') {
    renderList();
    return;
  }
  if (!db.origin) {
    world.replaceChildren();
    const empty = element('div', 'tree-empty');
    empty.append(element('h1', '', 'شجرهٔ شخصی شما'),
      element('p', '', 'با ثبت نخستین فرد، درخت خانواده را بسازید.'),
      button('افزودن نخستین فرد', 'button primary', () => showEditor()));
    viewport.querySelector('.tree-empty')?.remove();
    viewport.append(empty);
    geometry = null;
    return;
  }
  viewport.querySelector('.tree-empty')?.remove();
  geometry = paintTree(world, db, expanded, {
    person: showPerson,
    relation: (id, role) => showEditor({ anchor: id, role }),
    expand: id => {
      const previous = geometry;
      expanded.add(id);
      render();
      transform.x += (previous.rootX - geometry.rootX) * transform.scale;
      transform.y += (previous.rootY - geometry.rootY) * transform.scale;
      applyTransform();
    },
  });
}

function lifeStatus(person) {
  return person.death ? 'deceased' : person.life || 'unknown';
}

const lifeLabels = { living: 'در قید حیات', deceased: 'درگذشته', unknown: 'نامشخص' };

function renderList() {
  const query = normalize($('people-search').value).replace(/[\s\u200c]+/g, ' ');
  const gender = $('gender-filter').value;
  const life = $('life-filter').value;
  const sort = $('sort').value;
  const people = sortedPeople().filter(person =>
    (!gender || person.gender === gender) && (!life || lifeStatus(person) === life) &&
    normalize(fullName(person)).replace(/[\s\u200c]+/g, ' ').includes(query));
  if (sort === 'birth-asc' || sort === 'birth-desc') {
    const direction = sort === 'birth-asc' ? 1 : -1;
    people.sort((a, b) => {
      if (!a.birth || !b.birth) return Number(!a.birth) - Number(!b.birth);
      return direction * collator.compare(a.birth, b.birth);
    });
  }
  $('people-count').textContent = `${fa.format(people.length)} نفر`;
  const rows = people.map(person => {
    const row = element('article', 'list-person');
    const summary = button('', 'list-person-summary', () => showPerson(person.id));
    const details = element('span', 'list-person-text');
    details.append(element('strong', '', fullName(person)), element('span', 'muted', years(person) || 'تاریخ ثبت نشده'));
    summary.append(profileImage(person), details);
    const openTree = button('نمایش در درخت', 'button secondary list-tree-button', () => setOrigin(person.id));
    openTree.setAttribute('aria-label', `نمایش ${fullName(person)} در درخت`);
    row.append(summary, element('span', 'list-person-life', lifeLabels[lifeStatus(person)]), openTree);
    return row;
  });
  $('people-list').replaceChildren(...(rows.length ? rows : [element('p', 'list-empty', 'کسی با این فیلترها پیدا نشد.')]));
}

function profileImage(person) {
  const img = element('img', 'profile-photo');
  img.src = avatar(person);
  img.alt = '';
  return img;
}

function closePanel() {
  if (dialog.open) dialog.close();
}

function openPanel(title, subtitle) {
  const header = element('header', 'dialog-header panel-header');
  const copy = element('div', '');
  const heading = element('h2', 'panel-title', title);
  heading.id = 'dialog-title';
  copy.append(heading);
  if (subtitle) copy.append(element('p', 'dialog-subtitle', subtitle));
  const close = button('×', 'icon-button dialog-close', closePanel);
  close.setAttribute('aria-label', 'بستن');
  header.append(copy, close);
  const body = element('div', 'dialog-body panel-body');
  panel.replaceChildren(header, body);
  dialog.setAttribute('aria-labelledby', heading.id);
  if (!dialog.open) {
    returnFocus = document.activeElement;
    dialog.showModal();
  }
  heading.tabIndex = -1;
  heading.focus();
  return body;
}

function metadata(person) {
  const list = element('dl', 'profile-meta');
  const values = [
    ['تولد', dateLabel(person.birth)], ['وفات', dateLabel(person.death)], ['جنسیت', genderLabels[person.gender]],
    ['شماره تماس', person.phone], ['آدرس', person.address], ['توضیحات', person.notes],
  ];
  for (const [label, value] of values) {
    if (!value) continue;
    const item = element('div', 'profile-meta-item');
    item.append(element('dt', '', label), element('dd', '', value));
    list.append(item);
  }
  return list;
}

function showPerson(id) {
  const person = byId(db, id);
  if (!person) return;
  const body = openPanel('مشخصات فرد');
  const summary = element('div', 'profile-summary');
  const copy = element('div', 'profile-summary-copy');
  copy.append(element('h3', '', fullName(person)), element('p', 'muted', years(person) || 'تاریخ ثبت نشده'));
  summary.append(profileImage(person), copy);
  const actions = element('div', 'dialog-actions');
  actions.append(button('ویرایش اطلاعات', 'button primary button-primary', () => showEditor({ id })),
    button('انتخاب به‌عنوان مبدأ', 'button secondary', () => setOrigin(id)));
  const section = element('section', 'relationship-section');
  section.append(element('h3', '', 'روابط خانوادگی'));
  const links = element('div', 'relationship-list');
  const parents = parentsOf(db, id);
  const relatives = [
    ...parents.map(link => ({ other: link.parent, role: link.role })),
    ...spousesOf(db, id).map(link => ({ ...link, role: 'spouse' })),
    ...childrenOf(db, id).map(link => ({ other: link.child, role: 'child' })),
  ];
  for (const relative of relatives) {
    const other = byId(db, relative.other);
    if (!other) continue;
    const row = element('div', 'relationship-row');
    const description = element('div', 'relationship-person');
    description.append(button(fullName(other), 'text-button', () => showPerson(other.id)), element('span', 'muted', roleLabels[relative.role]));
    row.append(description);
    if (relative.role === 'spouse') {
      const dates = [relative.marriage && `ازدواج ${dateLabel(relative.marriage)}`, relative.divorce &&
        `طلاق ${dateLabel(relative.divorce)}`].filter(Boolean).join(' · ');
      if (dates) description.append(element('span', 'muted', dates));
      row.append(button('ویرایش تاریخ‌ها', 'text-button', () => showMarriage(id, relative.id)));
    }
    links.append(row);
  }
  if (!links.children.length) links.append(element('p', 'muted', 'هنوز نسبتی ثبت نشده است.'));
  const add = element('div', 'relationship-actions');
  for (const role of ['father', 'mother', 'child', 'spouse']) {
    if (parents.length >= 2 && ['father', 'mother'].includes(role)) continue;
    if (parents.some(link => link.role === role)) continue;
    add.append(button(`+ افزودن ${roleLabels[role]}`, 'button secondary', () => showEditor({ anchor: id, role })));
  }
  section.append(links, add);
  body.append(summary, actions, metadata(person), section);
}

function field(label, control, wide = false) {
  const wrapper = element('label', `field${wide ? ' is-wide field-wide' : ''}`);
  wrapper.append(element('span', '', label), control);
  return wrapper;
}

function input(name, value = '', options = {}) {
  const node = element('input', '');
  node.type = options.type || 'text';
  node.name = name;
  node.value = value || '';
  if (options.placeholder) node.placeholder = options.placeholder;
  if (options.dir) node.dir = options.dir;
  if (options.required) node.required = true;
  if (options.inputMode) node.inputMode = options.inputMode;
  return node;
}

function select(name, values, current) {
  const node = element('select', '');
  node.name = name;
  node.append(...values.map(([value, label]) => option(label, value, current)));
  return node;
}

function textarea(name, value) {
  const node = element('textarea', '');
  node.name = name;
  node.value = value || '';
  node.rows = 3;
  return node;
}

function dateField(name, label, value) {
  return field(label, input(name, dateLabel(value), { placeholder: '۱۴۰۲/۰۳/۲۵', dir: 'ltr' }));
}

function footer(form, onCancel) {
  const error = element('p', 'form-error');
  error.role = 'alert';
  error.hidden = true;
  const actions = element('div', 'dialog-actions panel-footer');
  const submit = element('button', 'button primary button-primary', 'ذخیره');
  submit.type = 'submit';
  actions.append(submit, button('بازگشت', 'button secondary', onCancel));
  form.append(error, actions);
  return { error, submit };
}

function showEditor({ id, anchor, role } = {}) {
  const original = id ? byId(db, id) : undefined;
  const body = openPanel(id ? 'ویرایش اطلاعات' : anchor ? `افزودن ${roleLabels[role]}` : 'افزودن فرد',
    anchor ? `نسبت با ${fullName(byId(db, anchor))}` : '');
  const form = element('form', '');
  const details = element('div', 'form-grid');
  const given = input('given', original?.given, { required: true });
  const family = input('family', original?.family, { required: true });
  const photo = input('photo', '', { type: 'file' });
  photo.accept = 'image/*';
  photo.hidden = true;
  const photoPicker = element('div', 'field photo-picker');
  const photoStatus = element('span', 'photo-status', original?.photo ? 'عکس ثبت شده است' : 'بدون عکس');
  photoStatus.id = 'photo-status';
  photoStatus.setAttribute('aria-live', 'polite');
  const photoButton = button('انتخاب عکس', 'button secondary', () => photo.click());
  photoButton.setAttribute('aria-describedby', photoStatus.id);
  photo.addEventListener('change', () => {
    photoStatus.textContent = photo.files[0]?.name || (original?.photo ? 'عکس ثبت شده است' : 'بدون عکس');
  });
  const photoControls = element('div', 'photo-controls');
  photoControls.append(photoButton, photoStatus, photo);
  photoPicker.append(element('span', '', 'عکس'), photoControls);
  const resetPhoto = input('remove-photo', '', { type: 'checkbox' });
  details.append(
    field('نام', given), field('نام خانوادگی', family),
    field('جنسیت', select('gender', Object.entries(genderLabels), original?.gender ||
      ({ father: 'male', mother: 'female' })[role] || 'unknown')),
    field('وضعیت حیات', select('life', [['unknown', 'نامشخص'], ['living', 'در قید حیات']], original?.life)),
    dateField('birth', 'تاریخ تولد شمسی', original?.birth), dateField('death', 'تاریخ وفات شمسی', original?.death),
    field('شماره تماس', input('phone', original?.phone, { type: 'tel', dir: 'ltr' })),
    photoPicker,
  );
  if (original?.photo) details.append(field('حذف عکس فعلی', resetPhoto, true));
  details.append(field('آدرس', textarea('address', original?.address), true),
    field('توضیحات', textarea('notes', original?.notes), true));

  let existing;
  let mode;
  if (anchor) {
    const source = element('div', 'form-grid relation-source');
    mode = select('source', [['new', 'فرد جدید'], ['existing', 'انتخاب فرد موجود']], 'new');
    existing = select('existing', [['', 'انتخاب کنید'], ...sortedPeople().filter(person => person.id !== anchor)
      .map(person => [person.id, fullName(person)])], '');
    const existingField = field('نام فرد', existing);
    existingField.hidden = true;
    existing.disabled = true;
    mode.addEventListener('change', () => {
      const useExisting = mode.value === 'existing';
      given.required = !useExisting;
      family.required = !useExisting;
      existing.required = useExisting;
      existing.disabled = !useExisting;
      details.hidden = useExisting;
      existingField.hidden = !useExisting;
    });
    source.append(field('روش افزودن', mode), existingField);
    form.append(source);
  }
  form.append(details);

  const relatedFields = element('div', 'form-grid relationship-fields');
  if (role === 'spouse') relatedFields.append(dateField('marriage', 'تاریخ ازدواج شمسی'), dateField('divorce', 'تاریخ طلاق شمسی'));
  if (role === 'child') {
    const partners = spousesOf(db, anchor);
    if (partners.length) {
      relatedFields.append(field('والد دوم', select('second-parent', [['', 'ثبت نشده'], ...partners.map(link =>
        [link.other, fullName(byId(db, link.other))])], ''), true));
    }
  }
  if (relatedFields.children.length) form.append(relatedFields);
  const { error, submit } = footer(form, () => {
    const previous = id || anchor;
    if (previous) showPerson(previous);
    else closePanel();
  });
  body.append(form);

  form.addEventListener('submit', async event => {
    event.preventDefault();
    error.hidden = true;
    submit.disabled = true;
    try {
      const values = new FormData(form);
      const useExisting = mode?.value === 'existing';
      const other = useExisting ? existing.value : id || newId();
      const record = useExisting ? undefined : {
        id: other, ...personData(values),
        photo: photo.files[0] ? await readPhoto(photo.files[0]) : resetPhoto.checked ? '' : original?.photo || '',
      };
      if (!form.isConnected) return;
      const next = structuredClone(db);
      if (record) {
        next.people = id ? next.people.map(person => person.id === id ? record : person) : [...next.people, record];
      }
      if (!byId(next, other)) throw new Error('یک فرد را انتخاب کنید.');
      if (anchor) relate(next, anchor, other, role, values);
      if (!next.origin) next.origin = other;
      commit(next);
      render();
      if (view === 'tree') fit(true);
      showPerson(anchor || other);
      announce('اطلاعات ذخیره شد.');
    } catch (problem) {
      error.textContent = problem.message;
      error.hidden = false;
    } finally {
      submit.disabled = false;
    }
  });
}

function showMarriage(anchor, id) {
  const link = db.marriages.find(item => item.id === id);
  if (!link) return;
  const other = byId(db, link.first === anchor ? link.second : link.first);
  const body = openPanel('ویرایش تاریخ‌های ازدواج', fullName(other));
  const form = element('form', '');
  const grid = element('div', 'form-grid');
  grid.append(dateField('marriage', 'تاریخ ازدواج شمسی', link.marriage), dateField('divorce', 'تاریخ طلاق شمسی', link.divorce));
  form.append(grid);
  const { error } = footer(form, () => showPerson(anchor));
  body.append(form);
  form.addEventListener('submit', event => {
    event.preventDefault();
    try {
      const values = marriageData(new FormData(form));
      const next = structuredClone(db);
      Object.assign(next.marriages.find(item => item.id === id), values);
      commit(next);
      showPerson(anchor);
      announce('تاریخ‌ها ذخیره شد.');
    } catch (problem) {
      error.textContent = problem.message;
      error.hidden = false;
    }
  });
}

async function readPhoto(file) {
  if (!file.type.startsWith('image/')) throw new Error('یک فایل تصویری انتخاب کنید.');
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    const scale = Math.min(1, 420 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#f2f1e9';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.84);
  } catch {
    throw new Error('این تصویر در مرورگر خوانده نشد.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function applyTransform() {
  const { x, y, scale } = transform;
  world.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
  $('zoom-level').textContent = `${fa.format(Math.round(scale * 100))}٪`;
}

function fit(preferPerson = false) {
  if (!geometry) return;
  const { clientWidth: width, clientHeight: height } = viewport;
  if (!width || !height) return;
  const { width: treeWidth, height: treeHeight, rootX, rootY } = geometry;
  const bound = Math.min((width - 20) / treeWidth, (height - 16) / treeHeight, 1.12);
  const scale = preferPerson && bound < 0.62 ? 0.8 : Math.max(0.06, bound);
  const x = scale <= bound ? (width - treeWidth * scale) / 2 : width / 2 - rootX * scale;
  const anchor = db.direction === 'ancestors' ? height - 90 : 92;
  const y = scale <= bound ? (height - treeHeight * scale) / 2 : anchor - rootY * scale;
  transform = { x, y, scale };
  applyTransform();
}

function zoom(multiplier, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2) {
  if (!geometry) return;
  const next = Math.max(0.06, Math.min(2.4, transform.scale * multiplier));
  const ratio = next / transform.scale;
  transform = { x: x - (x - transform.x) * ratio, y: y - (y - transform.y) * ratio, scale: next };
  applyTransform();
}

const pointers = new Map();
let dragging = false;
let suppressClickUntil = 0;
const point = event => {
  const bounds = viewport.getBoundingClientRect();
  return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
};
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
viewport.addEventListener('pointerdown', event => {
  if (!geometry || event.button !== 0) return;
  const current = point(event);
  pointers.set(event.pointerId, { ...current, start: current });
  if (pointers.size > 1) {
    dragging = true;
    for (const id of pointers.keys()) viewport.setPointerCapture(id);
  }
});
viewport.addEventListener('pointermove', event => {
  const previous = pointers.get(event.pointerId);
  if (!previous) return;
  const current = point(event);
  if (!dragging && distance(current, previous.start) < 5) return;
  if (!dragging) {
    dragging = true;
    viewport.setPointerCapture(event.pointerId);
  }
  viewport.classList.add('is-dragging');
  const second = [...pointers.entries()].find(([id]) => id !== event.pointerId)?.[1];
  if (second && distance(previous, second) > 0) {
    zoom(distance(current, second) / distance(previous, second),
      (previous.x + second.x) / 2, (previous.y + second.y) / 2);
    transform.x += (current.x - previous.x) / 2;
    transform.y += (current.y - previous.y) / 2;
  } else {
    transform.x += current.x - previous.x;
    transform.y += current.y - previous.y;
  }
  pointers.set(event.pointerId, { ...current, start: previous.start });
  applyTransform();
});

function releasePointer(event) {
  if (!pointers.delete(event.pointerId)) return;
  if (dragging) suppressClickUntil = performance.now() + 150;
  if (!pointers.size) {
    dragging = false;
    viewport.classList.remove('is-dragging');
  }
}
viewport.addEventListener('pointerup', releasePointer);
viewport.addEventListener('pointercancel', releasePointer);
viewport.addEventListener('lostpointercapture', releasePointer);
viewport.addEventListener('pointerleave', event => {
  if (!viewport.hasPointerCapture(event.pointerId)) releasePointer(event);
});
viewport.addEventListener('click', event => {
  if (event.detail && performance.now() < suppressClickUntil) event.stopPropagation();
}, true);
viewport.addEventListener('wheel', event => {
  if (!geometry) return;
  event.preventDefault();
  const unit = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? viewport.clientHeight : 1;
  if (event.ctrlKey || event.metaKey) {
    const current = point(event);
    zoom(Math.exp(-event.deltaY * unit * 0.004), current.x, current.y);
  } else {
    transform.x -= (event.shiftKey ? event.deltaY : event.deltaX) * unit;
    if (!event.shiftKey) transform.y -= event.deltaY * unit;
    applyTransform();
  }
}, { passive: false });
viewport.addEventListener('keydown', event => {
  if (event.target !== viewport || !geometry) return;
  const moves = { ArrowRight: [-45, 0], ArrowLeft: [45, 0], ArrowUp: [0, 45], ArrowDown: [0, -45] };
  const move = moves[event.key];
  if (move) {
    transform.x += move[0];
    transform.y += move[1];
    applyTransform();
  } else if (['+', '='].includes(event.key)) zoom(1.2);
  else if (event.key === '-') zoom(1 / 1.2);
  else if (event.key === '0') fit();
  else return;
  event.preventDefault();
});

world.addEventListener('focusin', event => {
  if (!event.target.matches(':focus-visible')) return;
  const bounds = viewport.getBoundingClientRect();
  const card = event.target.getBoundingClientRect();
  const inset = 12;
  if (card.left < bounds.left + inset) transform.x += bounds.left + inset - card.left;
  else if (card.right > bounds.right - inset) transform.x -= card.right - bounds.right + inset;
  if (card.top < bounds.top + inset) transform.y += bounds.top + inset - card.top;
  else if (card.bottom > bounds.bottom - inset) transform.y -= card.bottom - bounds.bottom + inset;
  applyTransform();
});

$('tree-tab').addEventListener('click', () => switchView('tree'));
$('list-tab').addEventListener('click', () => switchView('list'));
$('ancestors').addEventListener('click', () => setDirection('ancestors'));
$('descendants').addEventListener('click', () => setDirection('descendants'));
$('origin').addEventListener('change', event => setOrigin(event.target.value));
$('add-person').addEventListener('click', () => showEditor());
$('zoom-in').addEventListener('click', () => zoom(1.2));
$('zoom-out').addEventListener('click', () => zoom(1 / 1.2));
$('fit').addEventListener('click', () => fit());
$('people-search').addEventListener('input', renderList);
for (const id of ['gender-filter', 'life-filter', 'sort']) $(id).addEventListener('change', renderList);
$('workspace')?.addEventListener('change', event => {
  const chosen = event.target.value;
  try {
    saveWorkspace(chosen);
    workspace = chosen;
    db = load(workspace);
    expanded.clear();
    switchView('tree');
  } catch {
    event.target.value = workspace;
    announce('تغییر شجره در مرورگر ذخیره نشد.');
  }
});
dialog.addEventListener('close', () => {
  if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
});
dialog.addEventListener('click', event => {
  if (event.target === dialog) closePanel();
});
window.addEventListener('resize', () => { if (view === 'tree') fit(true); });
render();
fit(true);
})();
