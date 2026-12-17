globalThis.ShajarehModel = (() => {
'use strict';

const key = 'shajareh-family-v1';
const workspaceKey = 'shajareh-workspace-v1';
const dataKey = workspace => workspace === 'personal' ? `${key}-personal` : key;
function loadWorkspace() {
  try { return localStorage.getItem(workspaceKey) === 'personal' ? 'personal' : 'sample'; }
  catch { return 'sample'; }
}
function saveWorkspace(workspace) { localStorage.setItem(workspaceKey, workspace); }
const genders = { male: 'مرد', female: 'زن', unknown: 'نامشخص' };
const genderLabels = genders;
const roleLabels = { father: 'پدر', mother: 'مادر', parent: 'والد', child: 'فرزند', spouse: 'همسر' };
const fa = new Intl.NumberFormat('fa-IR', { useGrouping: false });

const fullName = person => [person.given, person.family].filter(Boolean).join(' ');
const normalize = value => String(value ?? '')
  .replace(/[۰-۹]/g, digit => '۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))
  .replace(/[٠-٩]/g, digit => '٠١٢٣٤٥٦٧٨٩'.indexOf(digit))
  .replace(/ي|ى/g, 'ی').replace(/ك/g, 'ک').trim();

const dateLabel = value => value ? value.replace(/[0-9]/g, digit => '۰۱۲۳۴۵۶۷۸۹'[digit]) : '';
const years = person => {
  const birth = dateLabel(person.birth?.split('/')[0]);
  const death = dateLabel(person.death?.split('/')[0]);
  return [birth, death].filter(Boolean).length ? [birth, death].filter(Boolean).join(' – ') : '';
};
const avatar = person => person.photo || `assets/avatar-${person.gender || 'unknown'}.png`;
const byId = (db, id) => db.people.find(person => person.id === id);
const parentsOf = (db, id) => db.parents.filter(link => link.child === id);
const childrenOf = (db, id) => db.parents.filter(link => link.parent === id);
const spousesOf = (db, id) => db.marriages
  .filter(link => link.first === id || link.second === id)
  .map(link => ({ ...link, other: link.first === id ? link.second : link.first }));

function seed() {
  const records = [
    ['ava', 'آوا', 'نیک‌فر', 'female', '1374', ''],
    ['shahin', 'شاهین', 'نیک‌فر', 'male', '1346', ''],
    ['maryam', 'مریم', 'آذریان', 'female', '1350', ''],
    ['farhad', 'فرهاد', 'نیک‌فر', 'male', '1321', '1397'],
    ['nahid', 'ناهید', 'بهرامی', 'female', '1327', ''],
    ['kamran', 'کامران', 'آذریان', 'male', '1319', '1396'],
    ['shirin', 'شیرین', 'فرهمند', 'female', '1325', '1401'],
    ['hassan', 'حسن', 'نیک‌فر', 'male', '1291', '1365'],
    ['mah', 'ماه‌منیر', 'کیانی', 'female', '1298', '1376'],
    ['javad', 'جواد', 'بهرامی', 'male', '1297', '1370'],
    ['effat', 'عفت', 'صادقی', 'female', '1304', '1383'],
    ['mansour', 'منصور', 'فرهمند', 'male', '1296', '1372'],
    ['kazem', 'کاظم', 'آذریان', 'male', '1290', '1364'],
    ['parvin', 'پروین', 'امینی', 'female', '1303', '1388'],
    ['yaqub', 'یعقوب', 'نیک‌فر', 'male', '1259', '1328'],
    ['talat', 'طلعت', 'راد', 'female', '1267', '1343'],
    ['sara', 'سارا', 'نیک‌فر', 'female', '1378', ''],
    ['arash', 'آرش', 'مهران', 'male', '1371', ''],
    ['roja', 'روژا', 'مهران', 'female', '1401', ''],
  ];
  const people = records.map(([id, given, family, gender, birth, death]) => ({
    id, given, family, gender, birth, death, photo: '', phone: '', address: '', notes: '',
    life: ['ava', 'shahin', 'maryam', 'sara', 'arash', 'roja'].includes(id) ? 'living' : 'unknown',
  }));
  const families = [
    ['shahin', 'maryam', 'ava', '1370'], ['shahin', 'maryam', 'sara', '1370'],
    ['farhad', 'nahid', 'shahin', '1344'], ['kamran', 'shirin', 'maryam', '1347'],
    ['hassan', 'mah', 'farhad', '1318'], ['javad', 'effat', 'nahid', '1323'],
    ['mansour', 'parvin', 'shirin', '1320'], ['yaqub', 'talat', 'hassan', '1287'],
    ['arash', 'ava', 'roja', '1398'], ['kazem', '', 'kamran', ''],
  ];
  const parents = [];
  const marriages = [];
  for (const [father, mother, child, marriage] of families) {
    parents.push({ parent: father, child, role: 'father' });
    if (mother) parents.push({ parent: mother, child, role: 'mother' });
    if (mother && !marriages.some(link => link.first === father && link.second === mother)) {
      marriages.push({ id: `m-${father}`, first: father, second: mother, marriage, divorce: '' });
    }
  }
  return { people, parents, marriages, origin: 'ava', direction: 'ancestors' };
}

function load(workspace) {
  try {
    const saved = JSON.parse(localStorage.getItem(dataKey(workspace)));
    if (Array.isArray(saved?.people) && Array.isArray(saved.parents) && Array.isArray(saved.marriages)) return saved;
  } catch {
    // A missing or unreadable local record starts with the sample tree.
  }
  return workspace === 'personal'
    ? { people: [], parents: [], marriages: [], origin: '', direction: 'ancestors' }
    : seed();
}
function save(db, workspace) {
  localStorage.setItem(dataKey(workspace), JSON.stringify(db));
}

function parseDate(value, label) {
  const normalized = normalize(value).replace(/[.\-]/g, '/');
  if (!normalized) return '';
  const match = /^(\d{3,4})(?:\/(\d{1,2})\/(\d{1,2}))?$/.exec(normalized);
  if (!match) throw new Error(`${label} را به صورت سال یا سال/ماه/روز وارد کنید.`);
  const [, year, month, day] = match;
  if (!month) return year;
  const monthNumber = Number(month);
  const dayNumber = Number(day);
  const lastDay = monthNumber <= 6 ? 31 : 30;
  if (monthNumber < 1 || monthNumber > 12 || dayNumber < 1 || dayNumber > lastDay) {
    throw new Error(`${label} معتبر نیست.`);
  }
  return [year, month.padStart(2, '0'), day.padStart(2, '0')].join('/');
}

function checkOrder(start, end, message) {
  if (!start || !end) return;
  const [startYear] = start.split('/').map(Number);
  const [endYear] = end.split('/').map(Number);
  if (startYear > endYear || (startYear === endYear && start.includes('/') && end.includes('/') && start > end)) {
    throw new Error(message);
  }
}

function personData(fields) {
  const given = String(fields.get('given') ?? '').trim();
  const family = String(fields.get('family') ?? '').trim();
  if (!given || !family) throw new Error('نام و نام خانوادگی را وارد کنید.');
  const birth = parseDate(fields.get('birth'), 'تاریخ تولد');
  const death = parseDate(fields.get('death'), 'تاریخ وفات');
  checkOrder(birth, death, 'تاریخ وفات باید پس از تولد باشد.');
  const gender = fields.get('gender');
  return {
    given, family, gender: Object.hasOwn(genders, gender) ? gender : 'unknown', birth, death,
    life: fields.get('life') === 'living' && !death ? 'living' : 'unknown',
    phone: String(fields.get('phone') ?? '').trim(),
    address: String(fields.get('address') ?? '').trim(),
    notes: String(fields.get('notes') ?? '').trim(),
  };
}

function marriageData(fields) {
  const marriage = parseDate(fields.get('marriage'), 'تاریخ ازدواج');
  const divorce = parseDate(fields.get('divorce'), 'تاریخ طلاق');
  checkOrder(marriage, divorce, 'تاریخ طلاق باید پس از ازدواج باشد.');
  return { marriage, divorce };
}

function addParent(db, parent, child, role) {
  if (parent === child) throw new Error('هر شخص فقط می‌تواند با فرد دیگری پیوند داشته باشد.');
  const links = parentsOf(db, child);
  if (links.some(link => link.parent === parent)) throw new Error('این پیوند قبلاً ثبت شده است.');
  if (links.length >= 2 || (role !== 'parent' && links.some(link => link.role === role))) {
    throw new Error('این جایگاه والد قبلاً پر شده است.');
  }
  const visited = new Set();
  const queue = [parent];
  while (queue.length) {
    const id = queue.pop();
    if (id === child) throw new Error('این پیوند در شجره‌نامه چرخه ایجاد می‌کند.');
    if (visited.has(id)) continue;
    visited.add(id);
    queue.push(...parentsOf(db, id).map(link => link.parent));
  }
  db.parents.push({ parent, child, role });
}

function parentRole(db, id, child) {
  const gender = byId(db, id).gender;
  if (gender === 'unknown') return 'parent';
  const role = gender === 'male' ? 'father' : 'mother';
  return parentsOf(db, child).some(link => link.role === role) ? 'parent' : role;
}

function relate(db, anchor, other, role, fields) {
  if (anchor === other) throw new Error('هر شخص فقط می‌تواند با فرد دیگری پیوند داشته باشد.');
  if (role === 'spouse') {
    if (spousesOf(db, anchor).some(link => link.other === other)) throw new Error('این پیوند ازدواج قبلاً ثبت شده است.');
    db.marriages.push({ id: newId(), first: anchor, second: other, ...marriageData(fields) });
  } else if (role === 'child') {
    addParent(db, anchor, other, parentRole(db, anchor, other));
    const second = fields.get('second-parent');
    if (second && spousesOf(db, anchor).some(link => link.other === second)) {
      addParent(db, second, other, parentRole(db, second, other));
    }
  } else {
    addParent(db, other, anchor, role);
  }
}

function newId() {
  return globalThis.crypto?.randomUUID?.() || `p-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

return {
  loadWorkspace, saveWorkspace, genderLabels, roleLabels, fa, fullName, normalize, dateLabel, years, avatar,
  byId, parentsOf, childrenOf, spousesOf, load, save, parseDate, personData, marriageData, relate,
  newId,
};
})();
