/* MY LIFE: رابط کاربری */
'use strict';
const APP_VERSION = 15; // همراه VERSION در sw.js بالا برود
const $ = s => document.querySelector(s);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fa = v => String(v).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
const DAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه'];
const SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
const ST = { none: ['ثبت‌نشده', '–'], done: ['انجام شد', '✓'], partial: ['نیمه‌کاره', '◐'], missed: ['انجام نشد', '✕'] };
const PR = { urgent: 'فوری', high: 'بالا', medium: 'متوسط', low: 'پایین' };
const today = () => L.localISO();
const clock = () => new Date().toTimeString().slice(0, 5);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const dLabel = s => { const j = L.jal(s); return fa(j.d) + ' ' + MONTHS[j.m - 1]; };
const dFull = s => DAYS[L.dow(s)] + ' ' + dLabel(s) + ' ' + fa(L.jal(s).y);
const hm = m => fa(Math.floor(m / 60) + ':' + String(Math.round(m % 60)).padStart(2, '0'));
const pctText = v => v == null ? '—' : fa(v) + '٪';
const by = (list, id) => list.find(x => x.id === id);
const areaName = id => (by(db.areas, id) || {}).name || 'بدون حوزه';

let db, view = 'home', sheet = null, restored = false;
const ui = { hist: 7, histFrom: null, histTo: null, showArchived: false, taskFilter: 'today', area: '', range: 'week', off: 0, rFrom: null, rTo: null, rArea: '', rType: '', rStatus: '', col: null, allTasks: false, month: null, day: null, closed: new Set(), showFilters: false };

/* ---------- ذخیره‌سازی (IndexedDB) ---------- */
let idb;
const openDB = () => new Promise((ok, no) => {
  const q = indexedDB.open('mylife', 1);
  q.onupgradeneeded = () => q.result.createObjectStore('kv');
  q.onsuccess = () => ok(q.result);
  q.onerror = () => no(q.error);
});
const kv = (mode, fn) => new Promise((ok, no) => {
  const tx = idb.transaction('kv', mode);
  const q = fn(tx.objectStore('kv'));
  tx.oncomplete = () => ok(q.result);
  tx.onerror = tx.onabort = () => no(tx.error);
});
const save = () => kv('readwrite', s => s.put(db, 'state')).catch(() => toast('ذخیره نشد! همین حالا از تنظیمات پشتیبان بگیر.'));
const commit = () => { save(); render(); };

function toast(msg, undoTaskId) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  if (undoTaskId) {
    const b = document.createElement('button');
    b.textContent = 'برگرداندن'; b.dataset.act = 'undoTask'; b.dataset.id = undoTaskId;
    t.append(' ', b);
  }
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, undoTaskId ? 6000 : 3500);
}
function applyTheme() {
  const t = db.settings.theme;
  if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
}

/* ---------- اجزای مشترک ---------- */
const opts = (pairs, sel) => pairs.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(sel == null ? '' : sel) ? ' selected' : ''}>${esc(t)}</option>`).join('');
const field = (label, html) => `<label class="field"><span>${label}</span>${html}</label>`;
const chips = (act, pairs, sel) => `<div class="chips">${pairs.map(([v, t]) => `<button type="button" class="chip${String(v) === String(sel) ? ' on' : ''}" data-act="${act}" data-v="${esc(v)}">${esc(t)}</button>`).join('')}</div>`;
const areaOpts = (sel, blank = 'بدون حوزه') => opts([['', blank], ...db.areas.filter(a => !a.archived || a.id === sel).map(a => [a.id, a.name])], sel);
const bar = p => `<div class="bar"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></div>`;
/* انتخاب تاریخ شمسی با سه فهرست */
function jdate(name, value, optional) {
  const t = L.jal(today()), j = value ? L.jal(value) : null;
  const years = [];
  for (let y = t.y - 5; y <= t.y + 10; y++) years.push(y);
  if (j && !years.includes(j.y)) years.push(j.y);
  const blank = optional ? [['', '—']] : [];
  return `<div class="jdate">
<select name="${name}_d" aria-label="روز">${opts([...blank, ...Array.from({ length: 31 }, (_, i) => [i + 1, fa(i + 1)])], j && j.d)}</select>
<select name="${name}_m" aria-label="ماه">${opts([...blank, ...MONTHS.map((m, i) => [i + 1, m])], j && j.m)}</select>
<select name="${name}_y" aria-label="سال">${opts([...blank, ...years.map(y => [y, fa(y)])], j && j.y)}</select></div>`;
}
function readDate(f, name) {
  const y = +f[name + '_y'].value, m = +f[name + '_m'].value, d = +f[name + '_d'].value;
  return y && m && d ? L.fromJal(y, m, d) : null;
}
const statusBtn = (a, date, small) => {
  const s = L.getLog(db, a.id, date).status || 'none';
  return `<button class="st st-${s}${small ? ' small' : ''}" data-act="${small ? 'log' : 'quick'}" data-id="${a.id}" data-date="${date}" aria-label="${esc(a.name)}، ${dLabel(date)}: ${ST[s][0]}">${ST[s][1]}</button>`;
};
const describe = s => s.type === 'daily' ? 'هر روز' : s.type === 'days' ? s.days.map(d => DAYS[d]).join('، ') : fa(s.n) + ' بار در هفته';
const planText = a => {
  const now = L.sched(a, today()), last = a.schedules[a.schedules.length - 1];
  return describe(now) + (last !== now && last.from > today() ? ` (از ${dLabel(last.from)}: ${describe(last)})` : '');
};
/* ورودی عددی که رقم فارسی را هم قبول می‌کند */
const numInput = (name, value, decimal) => `<input name="${name}" type="text" inputmode="${decimal ? 'decimal' : 'numeric'}" autocomplete="off" value="${value == null ? '' : fa(value)}">`;
function readNum(el, lo, hi) {
  const v = L.toNumber(el.value);
  if (v === null) return null;
  if (!(v >= lo && v <= hi)) { toast(`عددی بین ${fa(lo)} و ${fa(hi)} بنویس.`); return undefined; }
  return v;
}
function actSub(a, date) {
  const log = L.getLog(db, a.id, date);
  let t = ST[log.status || 'none'][0];
  if (L.sched(a, date).type === 'weekly') { const w = L.weekProgress(db, a, date); t += ` · این هفته ${fa(w.items.filter(x => x.status === 'done').length)} از ${fa(w.quota)}`; }
  if (log.minutes) t += ' · ' + hm(log.minutes);
  return t;
}
const actRow = (a, date, timer) => `<div class="card row">${statusBtn(a, date)}
<button class="grow plain" data-act="log" data-id="${a.id}" data-date="${date}"><b>${esc(a.name)}</b><small>${actSub(a, date)}</small></button>
${timer && !db.timer ? `<button class="icon quiet" data-act="timer" data-id="${a.id}" aria-label="شروع تایمر ${esc(a.name)}">▶</button>` : ''}</div>`;
function taskRow(t) {
  const over = L.isOverdue(t, today(), clock());
  const rel = t.date === today() ? 'امروز' : t.date === L.add(today(), -1) ? 'دیروز' : dLabel(t.date);
  const g = by(db.goals, t.goalId);
  return `<div class="card row"><input type="checkbox" data-change="task" data-id="${t.id}"${t.doneAt ? ' checked' : ''} aria-label="انجام شد: ${esc(t.title)}">
<button class="grow plain" data-act="editTask" data-id="${t.id}"><b${t.doneAt ? ' class="struck"' : ''}>${esc(t.title)}</b><small${over ? ' class="red"' : ''}>${over ? 'عقب‌افتاده · ' : ''}${rel}${t.time === '23:59' ? '' : ' ' + fa(t.time)} · ${esc(g ? 'هدف: ' + g.name : areaName(t.areaId))}</small></button>
${t.priority === 'urgent' || t.priority === 'high' ? `<span class="pri p-${t.priority}">${PR[t.priority]}</span>` : ''}</div>`;
}
/* کار یک‌باره: بدون اولویت و ساعت؛ اگر از روزهای قبل مانده باشد با یک لمس به امروز می‌آید */
function onceRow(t) {
  const d = today(), late = !t.doneAt && t.date < d;
  const sub = [late ? 'مانده از ' + dLabel(t.date) : t.date === d ? '' : dLabel(t.date), t.areaId ? areaName(t.areaId) : '', t.minutes ? hm(t.minutes) : ''].filter(Boolean).join(' · ');
  return `<div class="card row"><input type="checkbox" data-change="task" data-id="${t.id}"${t.doneAt ? ' checked' : ''} aria-label="انجام شد: ${esc(t.title)}">
<button class="grow plain" data-act="editTask" data-id="${t.id}"><b${t.doneAt ? ' class="struck"' : ''}>${esc(t.title)}</b>${sub ? `<small${late ? ' class="red"' : ''}>${esc(sub)}</small>` : ''}</button>
${late ? `<button class="btn" data-act="toToday" data-id="${t.id}">امروز</button>` : ''}</div>`;
}
const anyRow = t => t.once ? onceRow(t) : taskRow(t);
/* کارت خواب یک روز؛ دکمه‌های «همین حالا» فقط برای امروز و در ساعت مناسب */
function sleepCard(date) {
  const x = db.sleep[date] || {}, n = L.sleepMins(x), now = date === today(), h = +clock().slice(0, 2);
  const text = x.bed || x.wake ? `${x.bed ? 'خواب ' + fa(x.bed) : 'ساعت خواب ثبت نشده'} · ${x.wake ? 'بیداری ' + fa(x.wake) : 'بیداری ثبت نشده'}` : 'ثبت نشده است';
  const next = L.add(date, 1), tonight = now && (db.sleep[next] || {}).bed;
  const quick = now ? (!x.wake && h >= 4 && h < 15 ? '<button class="chip" data-act="wakeNow">☀️ الان بیدار شدم</button>' : '')
    + (!tonight && (h >= 20 || (h < 4 && !x.bed)) ? '<button class="chip" data-act="bedNow">🌙 الان می‌خوابم</button>' : '') : '';
  return `<div class="card"><button class="plain block between" data-act="sleep" data-date="${date}"><span><b>${now ? 'خواب دیشب' : 'خواب شبِ قبل'}</b><small>${text}</small></span><span>${n ? `<b>${hm(n)}</b>` : '+ ثبت'}</span></button>${tonight ? `<button class="plain block between" data-act="sleep" data-date="${next}"><small>🌙 خوابِ امشب ثبت شد: ${fa(tonight)}</small><small>ویرایش</small></button>` : ''}${quick ? `<div class="chips">${quick}</div>` : ''}</div>`;
}
const backupDue = () => !db.settings.lastBackupAt || L.diff(db.settings.lastBackupAt, today()) >= 7;
/* دکمهٔ تنظیمات؛ نقطهٔ قرمز یعنی وقت پشتیبان‌گیری است */
function gear() {
  const due = backupDue() && !!(db.activities.length || db.tasks.length || db.goals.length || Object.keys(db.sleep).length);
  return `<button class="round${due ? ' alert' : ''}" data-act="go" data-v="settings" aria-label="تنظیمات${due ? '، وقت پشتیبان‌گیری است' : ''}">⚙</button>`;
}
const prRank = { urgent: 0, high: 1, medium: 2, low: 3 };
const sortTasks = l => l.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time) || prRank[a.priority] - prRank[b.priority]);
const emptyMsg = t => `<p class="muted center">${t}</p>`;

/* ---------- صفحه‌ها ---------- */
const views = {};
const PRESETS = ['مطالعه', 'ورزش', 'پیاده‌روی', 'یادگیری زبان'];
function welcome(d) {
  const step = (n, act, title, sub) => `<button class="card row plain step" data-act="${act}"><i>${fa(n)}</i><span class="grow"><b>${title}</b><small>${sub}</small></span><span aria-hidden="true">‹</span></button>`;
  return `<header><div class="grow"><small>${dFull(d)}</small><h1>خوش آمدی</h1></div>${gear()}</header>
<p>MY LIFE کمکت می‌کند عادت‌ها، کارها و هدف‌هایت را یک‌جا دنبال کنی. از یکی از این‌ها شروع کن:</p>
<div class="card"><h2>شروع سریع با یک لمس</h2><div class="chips">${PRESETS.map(n => `<button class="chip" data-act="preset" data-v="${n}">+ ${n}</button>`).join('')}</div><small>هر کدام به‌صورت «هر روز» اضافه می‌شود و بعداً قابل تغییر است.</small></div>
${step(1, 'addAct', 'اولین فعالیت تکراری', 'کاری که می‌خواهی عادت شود')}
${step(2, 'addTask', 'اولین وظیفه', 'کاری با مهلت مشخص')}
${step(3, 'addGoal', 'اولین هدف', 'مقصدی که به قدم‌های کوچک تقسیم می‌شود')}
<button class="link wide" data-act="go" data-v="settings">پشتیبان داری؟ بازیابی از فایل</button>`;
}
views.home = () => {
  const d = today(), acts = db.activities.filter(a => L.isScheduled(a, d));
  if (!db.activities.length && !db.tasks.length && !db.goals.length) return welcome(d);
  const closed_ = acts.filter(a => L.getLog(db, a.id, d).status);
  const met = acts.filter(a => { if (L.getLog(db, a.id, d).status || L.sched(a, d).type !== 'weekly') return false; const w = L.weekProgress(db, a, d); return w.items.filter(x => x.status === 'done').length >= w.quota; });
  const open_ = acts.filter(a => !closed_.includes(a) && !met.includes(a)), total = acts.length - met.length;
  const logged = acts.filter(a => L.getLog(db, a.id, d).status).length;
  const mins = db.activities.reduce((n, a) => n + (L.getLog(db, a.id, d).minutes || 0), 0)
    + db.tasks.reduce((n, t) => n + (t.date === d && t.minutes || 0), 0);
  const week = count(L.add(d, -6), d, d, {});
  const tasks = sortTasks(db.tasks.filter(t => !t.doneAt && (t.date <= d || t.priority === 'urgent')));
  const goals = db.goals.filter(g => !g.parentId && !g.archived && L.percent(db, g) < 100).slice(0, 3);
  const hot = tasks.filter(t => t.priority === 'urgent' || L.isOverdue(t, d, clock()));
  const rest = tasks.filter(t => !hot.includes(t));
  return `<header><div class="grow"><small>${dFull(d)}</small><h1>امروز</h1></div>
${gear()}</header>
<div class="between"><h2>وظایف امروز</h2><button class="link" data-act="go" data-v="tasks">همهٔ وظایف ‹</button></div>
${(ui.allTasks ? hot.concat(rest) : hot.concat(rest).slice(0, 4)).map(anyRow).join('') || emptyMsg('وظیفهٔ بازی برای امروز نداری.')}
${tasks.length > 4 ? `<button class="btn wide" data-act="allTasks" aria-expanded="${ui.allTasks}">${ui.allTasks ? 'نمایش کمتر ▴' : `${fa(tasks.length - 4)} مورد دیگر ▾`}</button>` : ''}
<div class="card"><div class="summary"><span><b>${fa(logged)} از ${fa(total)}</b> ثبت‌شده</span><span><b>${hm(mins)}</b> زمان</span><span><b>${pctText(week.pct)}</b> تکمیل ۷ روز</span></div>${total ? bar(logged * 100 / total) : ''}</div>
${sleepCard(d)}
<h2>فعالیت‌های امروز</h2>${open_.map(a => actRow(a, d, true)).join('') || emptyMsg(acts.length ? 'همهٔ فعالیت‌های امروز ثبت شدند.' : 'برای امروز فعالیتی در برنامه نیست.')}
${met.length ? '<h2 class="muted">هدف این هفته کامل شد</h2>' + met.map(a => actRow(a, d, true)).join('') : ''}
${closed_.length ? '<h2 class="muted">ثبت‌شده‌ها</h2>' + closed_.map(a => actRow(a, d, true)).join('') : ''}
${goals.length ? '<h2>اهداف در حال پیشرفت</h2>' + goals.map(g => `<button class="card plain block" data-act="go" data-v="goals"><span class="between"><span>${esc(g.name)}</span><b>${fa(L.percent(db, g))}٪</b></span>${bar(L.percent(db, g))}</button>`).join('') : ''}`;
};

views.tasks = () => {
  const d = today(), now = clock(), f = ui.taskFilter;
  const list = sortTasks(db.tasks.filter(t => f === 'done' ? t.doneAt : !t.doneAt && (
    f === 'overdue' ? L.isOverdue(t, d, now) : f === 'today' ? t.date === d && !L.isOverdue(t, d, now) : t.date > d)));
  return `<header><button class="link" data-act="go" data-v="home">› داشبورد</button><span class="grow"></span></header>
<h1>همهٔ وظایف</h1>${chips('taskFilter', [['today', 'امروز'], ['overdue', 'عقب‌افتاده'], ['future', 'آینده'], ['done', 'انجام‌شده']], f)}
${(f === 'done' ? list.reverse() : list).map(anyRow).join('') || emptyMsg('موردی در این دسته نیست.')}`;
};

views.acts = () => {
  const d = today();
  const from = ui.hist === 'custom' ? ui.histFrom : L.add(d, 1 - ui.hist);
  const to = ui.hist === 'custom' ? ui.histTo : d;
  const dates = [];
  for (let x = from; x <= to && dates.length < 92; x = L.add(x, 1)) dates.push(x);
  const list = db.activities.filter(a => ui.showArchived ? a.archivedOn : !a.archivedOn);
  const once = db.tasks.filter(t => t.once && (t.date === d || (!t.doneAt && t.date < d) || t.doneAt === d))
    .sort((a, b) => !!a.doneAt - !!b.doneAt || a.date.localeCompare(b.date));
  return `<header><h1 class="grow">فعالیت‌ها</h1></header>
<div class="between"><h2>کارهای یک‌باره</h2>${once.length ? `<small class="inline">${fa(once.filter(t => t.doneAt).length)} از ${fa(once.length)} انجام شد</small>` : ''}</div>
<form data-form="quickOnce" class="card quick"><input name="quick" maxlength="200" placeholder="مثلاً: پرداخت قبض" aria-label="کار یک‌بارهٔ جدید" enterkeyhint="done">
<div class="grid2"><button class="btn primary" value="done">✓ انجام دادم</button><button class="btn" value="todo">باید انجام بدهم</button></div></form>
${once.map(onceRow).join('')}
<h2>فعالیت‌های تکراری</h2>
${chips('hist', [[7, '۷ روز'], [14, '۱۴ روز'], [30, '۳۰ روز'], ['custom', 'دلخواه']], ui.hist)}
${ui.hist === 'custom' ? `<form data-form="histRange" class="card">${field('از', jdate('from', from))}${field('تا', jdate('to', to))}<button class="btn">نمایش (حداکثر ۹۲ روز)</button></form>` : ''}
${list.map(a => `<div class="card acard"><div class="between"><div><b>${esc(a.name)}</b><small>${esc(planText(a))} · ${esc(areaName(a.areaId))}${L.isPaused(a, d) ? ' · متوقف' : ''}</small></div>
<button class="icon" data-act="editAct" data-id="${a.id}" aria-label="ویرایش ${esc(a.name)}">⋯</button></div>
${dates.every(x => x < a.start) ? `<small>شروع از ${dLabel(a.start)} ${fa(L.jal(a.start).y)}</small>` : ''}<div class="hist">${dates.filter(x => x >= a.start).map(x => `<div class="cell${x === d ? ' now' : ''}"><small>${SHORT[L.dow(x)]}</small>${L.isScheduled(a, x) || L.getLog(db, a.id, x).status
    ? (L.sched(a, x).type === 'weekly' && !L.getLog(db, a.id, x).status ? `<button class="st small st-free" data-act="log" data-id="${a.id}" data-date="${x}" aria-label="${dLabel(x)}: روز آزاد"></button>` : statusBtn(a, x, true))
    : '<span class="st small st-off" title="خارج از برنامه"></span>'}<small>${fa(L.jal(x).d)}</small></div>`).join('')}</div></div>`).join('')
    || emptyMsg(ui.showArchived ? 'فعالیت بایگانی‌شده‌ای نیست.' : 'اولین فعالیت تکراری‌ات را اضافه کن.')}
${list.length ? '<p class="muted">✓ انجام شد · ✕ انجام نشد · ◐ نیمه‌کاره · – ثبت‌نشده · خط‌چین: خارج از برنامه · خالی: روز آزاد</p>' : ''}
<button class="link" data-act="archived">${ui.showArchived ? 'نمایش فعالیت‌های فعال' : 'نمایش بایگانی'}</button>`;
};

function due(g, p) {
  if (!g.target) return '';
  const n = L.diff(today(), g.target);
  const text = p >= 100 ? 'کامل شد' : n > 0 ? fa(n) + ' روز مانده' : n === 0 ? 'مهلت امروز است' : fa(-n) + ' روز از مهلت گذشته';
  return `<small${n < 0 && p < 100 ? ' class="red"' : ''}>${dLabel(g.target)} ${fa(L.jal(g.target).y)} · ${text}</small>`;
}
views.goals = () => {
  /* با فیلتر حوزه، زیرهدفی که حوزه‌اش با هدف بالادست فرق دارد هم دیده می‌شود */
  const roots = db.goals.filter(g => {
    const p = by(db.goals, g.parentId);
    return !g.archived && (ui.area ? g.areaId === ui.area && (!p || p.areaId !== ui.area) : !p);
  });
  const node = (g, level) => {
    const kids = L.children(db, g.id), closed = ui.closed.has(g.id), p = L.percent(db, g);
    return `<div class="goal${level ? ' sub' : ''}" style="margin-inline-start:${Math.min(level, 5) * 14}px">
<button class="icon bare" data-act="toggleGoal" data-id="${g.id}" aria-label="${closed ? 'باز کردن' : 'بستن'}"${kids.length ? '' : ' disabled'}>${kids.length ? (closed ? '◂' : '▾') : '•'}</button>
<button class="grow plain" data-act="editGoal" data-id="${g.id}"><span class="between"><span>${esc(g.name)}${g.weight && g.weight !== 1 ? ` <small class="inline">(وزن ${fa(g.weight)})</small>` : ''}</span><b>${fa(p)}٪</b></span>${bar(p)}${due(g, p)}</button></div>`
      + (closed ? '' : kids.map(k => node(k, level + 1)).join(''));
  };
  const area = by(db.areas, ui.area);
  let inside = '';
  if (area) {
    const d = today();
    const own = db.activities.filter(a => a.areaId === area.id && !a.archivedOn);
    const open = sortTasks(db.tasks.filter(t => t.areaId === area.id && !t.doneAt));
    inside = `<h2>فعالیت‌های این حوزه</h2>${own.map(a => `<button class="card plain block" data-act="editAct" data-id="${a.id}"><b>${esc(a.name)}</b><small>${esc(planText(a))}${L.isPaused(a, d) ? ' · متوقف' : ''}</small></button>`).join('') || emptyMsg('فعالیتی ندارد.')}
<h2>وظایف باز این حوزه</h2>${open.map(anyRow).join('') || emptyMsg('وظیفهٔ بازی ندارد.')}`;
  }
  return `<header><h1 class="grow">اهداف و حوزه‌ها</h1></header>
<div class="scroll">${chips('area', [['', 'همه'], ...db.areas.filter(a => !a.archived).map(a => [a.id, a.name])], ui.area)}</div>
<div class="between"><button class="link" data-act="areas">مدیریت حوزه‌ها</button>${area ? `<button class="link" data-act="areaReport">عملکرد این حوزه ‹</button>` : ''}</div>
${area && area.notes ? `<div class="card pre">${esc(area.notes)}</div>` : ''}
<div class="card">${roots.map(g => node(g, 0)).join('') || emptyMsg('هنوز هدفی ثبت نشده است.')}</div>
<p class="muted">برای ویرایش، ثبت پیشرفت دستی یا افزودن زیرهدف، روی نام هدف بزن. وزن‌ها برابرند مگر خودت تغییر دهی.</p>${inside}`;
};

function range(off = ui.off) {
  const d = today();
  if (ui.range === 'day') return [L.add(d, off), L.add(d, off)];
  if (ui.range === 'week') { const s = L.add(L.weekStart(d), 7 * off); return [s, L.add(s, 6)]; }
  if (ui.range === 'month') {
    let m = L.monthStart(d);
    for (let k = 0; k < -off; k++) m = L.prevMonth(m);
    return [m, L.add(L.nextMonth(m), -1)];
  }
  if (ui.range === 'year') { const y = L.jal(d).y + off; return [L.fromJal(y, 1, 1), L.add(L.fromJal(y + 1, 1, 1), -1)]; }
  return [ui.rFrom || L.add(d, -29), ui.rTo || d];
}
const STAT_NAMES = { done: 'انجام‌شده', partial: 'نیمه‌کاره', missed: 'انجام‌نشده', unrecorded: 'ثبت‌نشده' };
const change = (now, before, unit) => now == null || before == null ? '' : now === before ? 'بدون تغییر' : `${now > before ? '▲' : '▼'} ${unit(Math.abs(now - before))}`;
const ratio = (x, y) => y ? Math.round(x * 100 / y) : null;

/* تنها منبع شمارش گزارش: فعالیت‌ها از stats و وظایف با مهلت تا امروز */
function count(from, to, d, filter) {
  const s = L.stats(db, from, to, d, filter);
  const tasks = filter.type ? [] : db.tasks.filter(t => t.date >= from && t.date <= to && (!filter.areaId || t.areaId === filter.areaId));
  const due = tasks.filter(t => t.date <= d), tasksDone = due.filter(t => t.doneAt).length;
  const done = s.done + tasksDone, total = s.due + due.length;
  s.minutes += tasks.reduce((n, t) => n + (t.minutes || 0), 0);
  return { s, tasks, tasksDue: due.length, tasksDone, done, total, pct: ratio(done, total) };
}

/* ستون‌های نمودار: روز، هفته یا ماه بسته به طول بازه */
function buckets(from, to) {
  const span = L.diff(from, to) + 1, out = [];
  if (ui.range === 'week' || (ui.range === 'custom' && span <= 14)) {
    for (let x = from; x <= to; x = L.add(x, 1)) out.push({ kind: 'day', from: x, to: x, label: ui.range === 'week' ? 'شیدسچپج'[L.dow(x)] : fa(L.jal(x).d), name: DAYS[L.dow(x)] + ' ' + dLabel(x) });
  } else if (ui.range === 'month' || (ui.range === 'custom' && span <= 78)) {
    for (let x = from; x <= to;) {
      let e = L.add(L.weekStart(x), 6); if (e > to) e = to;
      out.push({ kind: 'week', from: x, to: e, label: fa(L.jal(x).d), name: `${dLabel(x)} تا ${dLabel(e)}` }); x = L.add(e, 1);
    }
  } else {
    for (let m = L.monthStart(from); m <= to; m = L.nextMonth(m)) {
      const e = L.add(L.nextMonth(m), -1), j = L.jal(m);
      out.push({ kind: 'month', from: m < from ? from : m, to: e > to ? to : e, month: m, label: fa(j.m), name: MONTHS[j.m - 1] + ' ' + fa(j.y) });
    }
  }
  return out.slice(-12);
}

function chartCard(from, to, d, filter, s) {
  const bars = buckets(from, to).map(b => Object.assign(b, count(b.from, b.to, d, filter)));
  const sel = bars.find(b => b.from === ui.col);
  let detail = '';
  if (sel) {
    let body = '';
    if (sel.kind === 'day') body = `<button class="link" data-act="goDay" data-v="${sel.from}">باز کردن این روز در تقویم ‹</button>`;
    else if (sel.kind === 'week') {
      for (let x = sel.from; x <= sel.to && x <= d; x = L.add(x, 1)) {
        const c = count(x, x, d, filter);
        if (c.total) body += `<button class="plain block between" data-act="goDay" data-v="${x}"><span>${DAYS[L.dow(x)]} ${dLabel(x)}</span><span>${fa(c.done)} از ${fa(c.total)} ‹</span></button>`;
      }
    } else body = `<button class="link" data-act="monthReport" data-v="${sel.month}">گزارش کامل این ماه ‹</button>`;
    detail = `<div class="detail"><div class="between"><b>${sel.name}</b><b>${fa(sel.done)} از ${fa(sel.total)}</b></div>${body}</div>`;
  }
  /* ضعیف‌ترین روز هفته فقط در بازهٔ دست‌کم دو هفته‌ای معنا دارد */
  let weak = '';
  if (L.diff(from, to) >= 13) {
    const w = DAYS.map((name, i) => { const it = s.items.filter(x => !x.weekly && L.dow(x.date) === i); return { name, n: it.length, v: ratio(it.filter(x => x.status === 'done').length, it.length) }; })
      .filter(x => x.n >= 2).sort((a, b) => a.v - b.v);
    if (w.length > 2 && w[0].v < w[w.length - 1].v) weak = `<small>ضعیف‌ترین روز هفته: <b>${w[0].name}</b> (${fa(w[0].v)}٪)</small>`;
  }
  const title = { day: 'روزها', week: 'هفته‌ها', month: 'ماه‌ها' }[bars[0] ? bars[0].kind : 'day'];
  return `<div class="card chart"><h2>نمودار ${title} <small class="inline">(درصد انجام)</small></h2><div class="trend" style="grid-template-columns:repeat(${bars.length},minmax(0,1fr))">${bars.map(b =>
    `<button class="plain" data-act="col" data-v="${b.from}" aria-pressed="${b === sel}" aria-label="${b.name}: ${fa(b.done)} از ${fa(b.total)}"${b.total ? '' : ' disabled'}><small>${b.pct == null ? '—' : fa(b.pct)}</small><span><i style="height:${b.pct || 0}%"></i></span><small>${b.label}</small></button>`).join('')}</div>
${detail || `<small>روی هر ستون بزن تا جزئیاتش را ببینی.${bars[0] && bars[0].kind === 'month' ? ' ماه‌ها با شماره آمده‌اند.' : ''}${bars[0] && bars[0].from > from ? ' فقط ۱۲ ماه آخر در نمودار است.' : ''}</small>`}${weak}</div>`;
}

function actsCard(from, to, d, filter, s) {
  const span = L.diff(from, to) + 1, days = [];
  if (span <= 31) for (let x = from; x <= to; x = L.add(x, 1)) days.push(x);
  const rows = db.activities.map(a => {
    const items = s.items.filter(x => x.id === a.id), done = items.filter(x => x.status === 'done').length;
    const mins = (s.byActivity.find(x => x.id === a.id) || {}).minutes || 0;
    return { a, items, done, v: ratio(done, items.length), mins };
  }).filter(x => x.items.length || x.mins).sort((x, y) => (x.v == null ? 101 : x.v) - (y.v == null ? 101 : y.v));
  if (!rows.length) return '';
  return `<div class="card"><h2>فعالیت‌ها <small class="inline">(ضعیف‌ترین بالا)</small></h2>${rows.map(r => {
    const st = ui.off === 0 || ui.range === 'custom' ? L.streak(db, r.a, d) : null;
    const squares = days.length ? `<span class="squares" style="grid-template-columns:repeat(${days.length},minmax(0,1fr))" aria-hidden="true">${days.map(x => {
      const it = r.items.find(i => i.date === x && !i.weekly) || r.items.find(i => i.date === x);
      return `<i class="${it ? 's-' + it.status : 'off'}"></i>`;
    }).join('')}</span>` : '';
    return `<div class="perf"><div class="between"><span>${esc(r.a.name)}</span><b>${pctText(r.v)}</b></div>${squares || (r.items.length ? bar(r.v || 0) : '')}
<small>${fa(r.done)} از ${fa(r.items.length)}${r.mins ? ' · ' + hm(r.mins) : ''}${st && st.n >= 2 ? ` · 🔥 ${fa(st.n)} ${st.unit === 'week' ? 'هفته' : 'روز'} پشت سر هم` : ''}</small></div>`;
  }).join('')}${days.length ? '<small>هر مربع یک روز است (راست، اولین روز). رنگ‌ها مثل بالای صفحه؛ خانهٔ کم‌رنگ یعنی در برنامه نبوده.</small>' : ''}</div>`;
}

function sleepReport(from, to, d) {
  if (from === to) return sleepCard(from);
  const z = L.sleepStats(db, from, to);
  if (!z.nights.length) return '';
  let before = null;
  if (ui.range !== 'custom') { const [pf, pt] = range(ui.off - 1); before = L.sleepStats(db, pf, pt).avg; }
  const diff = change(z.avg, before, hm), long = z.nights.filter(n => n.mins), top = Math.max(600, ...long.map(n => n.mins));
  return `<div class="card"><h2>خواب</h2><div class="summary"><span><b>${z.avg ? hm(z.avg) : '—'}</b> میانگین</span><span><b>${z.bed ? fa(z.bed) : '—'}</b> خواب</span><span><b>${z.wake ? fa(z.wake) : '—'}</b> بیداری</span></div>
<small>${fa(z.nights.length)} شب ثبت شده${diff ? ` · نسبت به دورهٔ قبل: ${diff}` : ''}</small>
${long.slice(-14).reverse().map(n => `<button class="plain block night" data-act="sleep" data-date="${n.date}"><span class="between"><span>${DAYS[L.dow(n.date)]} ${dLabel(n.date)}</span><b>${hm(n.mins)}</b></span><small>از ${fa(n.bed)} تا ${fa(n.wake)}</small>${bar(n.mins * 100 / top)}</button>`).join('')}${long.length > 14 ? '<small>۱۴ شب آخر نشان داده شده است.</small>' : ''}</div>`;
}
views.reports = () => {
  const d = today(), [from, to] = range(), filter = { areaId: ui.rArea, type: ui.rType };
  const c = count(from, to, d, filter), s = c.s;
  /* مقایسه با همان تعداد روزِ دورهٔ قبل، تا دورهٔ نیمه‌تمام ناعادلانه مقایسه نشود */
  let prev = null;
  if (ui.range !== 'custom' && from <= d) {
    const [pf, pt] = range(ui.off - 1);
    const same = L.add(pf, L.diff(from, to < d ? to : d));
    prev = count(pf, to < d || same > pt ? pt : same, d, filter);
  }
  const delta = prev ? change(c.pct, prev.pct, n => fa(n) + ' واحد') : '';
  const timeDelta = prev && (prev.s.due || prev.s.minutes) ? change(s.minutes, prev.s.minutes, hm) : '';
  /* وظیفه‌ها هم در نوار و فهرست‌ها هستند تا جمعشان با «X از Y» یکی باشد */
  const counts = { done: c.done, partial: s.partial, missed: s.missed, unrecorded: s.unrecorded + c.tasksDue - c.tasksDone };
  const keys = Object.keys(STAT_NAMES).filter(k => counts[k]);
  const found = ui.rStatus ? s.items.filter(x => x.status === ui.rStatus)
    .concat(c.tasks.filter(t => t.date <= d && ui.rStatus === (t.doneAt ? 'done' : 'unrecorded')).map(t => ({ task: t, date: t.date })))
    .sort((a, b) => b.date.localeCompare(a.date)) : [];
  const summary = `<div class="card work"><div class="between"><div><h2>انجام‌شده</h2><b class="huge">${c.total ? fa(c.done) + ' از ' + fa(c.total) : '—'}</b></div><div class="delta"><b class="huge">${pctText(c.pct)}</b>${delta ? `<small>${delta} از دورهٔ قبل</small>` : ''}</div></div>
${c.total ? `${bar(c.done * 100 / c.total)}<small>فعالیت ${fa(s.done)} از ${fa(s.due)} · وظیفه ${fa(c.tasksDone)} از ${fa(c.tasksDue)}</small>` : '<small>کاری برای این دوره نبوده است.</small>'}
${s.minutes || timeDelta ? `<small>زمان: <b>${hm(s.minutes)}</b>${timeDelta ? ` (${timeDelta})` : ''}</small>` : ''}
${c.total ? `<div class="stack" aria-hidden="true">${keys.map(k => `<i class="s-${k}" style="width:${counts[k] * 100 / c.total}%"></i>`).join('')}</div>
<div class="legend">${keys.map(k => `<button data-act="showStatus" data-v="${ui.rStatus === k ? '' : k}" aria-pressed="${ui.rStatus === k}"><i class="s-${k}"></i>${fa(counts[k])} ${STAT_NAMES[k]}</button>`).join('')}</div>` : ''}</div>`;
  const foundCard = ui.rStatus ? `<div class="card" id="found"><div class="between"><h2>${STAT_NAMES[ui.rStatus]}: ${fa(found.length)} مورد</h2><button class="link" data-act="showStatus" data-v="">بستن</button></div>${found.slice(0, 30).map(x => {
    if (x.task) return anyRow(x.task);
    const name = esc(by(db.activities, x.id).name);
    return x.weekly ? `<div class="between"><span>${name}</span><small>کمبود هفتهٔ منتهی به ${dLabel(x.date)}</small></div>` : `<button class="plain block between" data-act="log" data-id="${x.id}" data-date="${x.date}"><span>${name}</span><small>${dFull(x.date)} ‹</small></button>`;
  }).join('') || emptyMsg('موردی نیست.')}${found.length > 30 ? '<small>۳۰ مورد آخر نشان داده شده است.</small>' : ''}</div>` : '';

  let rest;
  if (from === to) {
    const ids = [...new Set(s.items.map(x => x.id))];
    rest = ids.map(id => actRow(by(db.activities, id), from, false)).join('') + sortTasks(c.tasks.slice()).map(anyRow).join('');
  } else {
    const perArea = {};
    s.byActivity.concat(c.tasks.filter(t => t.minutes)).forEach(x => { const k = areaName(x.areaId); perArea[k] = (perArea[k] || 0) + x.minutes; });
    const now = clock(), late = c.tasks.filter(t => t.doneAt && t.doneAt > t.date).length, onTime = c.tasks.filter(t => t.doneAt && t.doneAt <= t.date).length;
    const over = c.tasks.filter(t => L.isOverdue(t, d, now));
    rest = (from <= d ? chartCard(from, to, d, filter, s) + actsCard(from, to, d, filter, s) : '')
      + (c.tasks.length ? `<div class="card"><h2>وظایف</h2><div class="summary"><span><b>${fa(onTime)}</b> به‌موقع</span><span><b>${fa(late)}</b> با تأخیر</span><span><b>${fa(over.length)}</b> عقب‌افتاده</span><span><b>${fa(c.tasks.length - onTime - late - over.length)}</b> در پیش</span></div></div>${sortTasks(over).slice(0, 10).map(anyRow).join('')}` : '')
      + (s.minutes ? `<div class="card"><h2>زمان به تفکیک حوزه</h2>${Object.entries(perArea).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="between"><span>${esc(k)}</span><span>${hm(v)}</span></div>${bar(v * 100 / s.minutes)}`).join('')}</div>` : '');
  }

  const active = [ui.rArea, ui.rType].filter(Boolean).length;
  const period = ui.range === 'day' ? dFull(from) : ui.range === 'month' ? MONTHS[L.jal(from).m - 1] + ' ' + fa(L.jal(from).y) : ui.range === 'year' ? 'سال ' + fa(L.jal(from).y) : `${dLabel(from)} تا ${dLabel(to)} ${fa(L.jal(to).y)}`;
  return `<h1>گزارش‌ها</h1>${chips('range', [['day', 'روز'], ['week', 'هفته'], ['month', 'ماه'], ['year', 'سال'], ['custom', 'دلخواه']], ui.range)}
<div class="between">${ui.range === 'custom' ? '' : '<button class="icon" data-act="shift" data-v="-1" aria-label="دورهٔ قبل">›</button>'}<b class="grow center">${period}</b>${ui.range === 'custom' ? '' : `<button class="icon" data-act="shift" data-v="1" aria-label="دورهٔ بعد"${ui.off >= 0 ? ' disabled' : ''}>‹</button>`}<button class="icon${active || ui.showFilters ? ' on' : ''}" data-act="filters" aria-expanded="${ui.showFilters}" aria-label="فیلتر"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18l-7 8v6l-4-2v-4z"/></svg></button></div>
${ui.range === 'custom' ? `<form data-form="repRange" class="card">${field('از', jdate('from', from))}${field('تا', jdate('to', to))}<button class="btn">نمایش</button></form>` : ''}
${active ? `<small class="center">${fa(active)} فیلتر فعال</small>` : ''}
<div class="grid3"${ui.showFilters ? '' : ' hidden'}>${field('حوزه', `<select data-change="rArea">${areaOpts(ui.rArea, 'همه')}</select>`)}
${field('نوع برنامه', `<select data-change="rType">${opts([['', 'همه'], ['daily', 'هر روز'], ['days', 'روزهای مشخص'], ['weekly', 'چندبار در هفته']], ui.rType)}</select>`)}</div>
${summary}${foundCard}${rest}${from <= d ? sleepReport(from, to, d) : ''}`;
};

views.calendar = () => {
  const d = today(), month = ui.month || L.monthStart(d), sel = ui.day || d, j = L.jal(month);
  const days = [];
  for (let x = month; L.jal(x).m === j.m; x = L.add(x, 1)) days.push(x);
  const mark = x => {
    if (x <= d) {
      const st = db.activities.filter(a => L.isScheduled(a, x) && (L.sched(a, x).type !== 'weekly' || L.getLog(db, a.id, x).status)).map(a => L.getLog(db, a.id, x).status)
        .concat(db.tasks.filter(t => t.date === x).map(t => t.doneAt ? 'done' : null));
      const k = st.every(s => s === 'done') ? 'done' : st.some(s => !s) ? 'none' : st.every(s => s === 'missed') ? 'missed' : 'partial';
      if (st.length) return [ST[k][1], k];
    }
    return [db.tasks.some(t => t.date === x && !t.doneAt) ? '•' : '', ''];
  };
  const acts = db.activities.filter(a => L.isScheduled(a, sel));
  const tasks = sortTasks(db.tasks.filter(t => t.date === sel));
  return `<header><h1 class="grow">${MONTHS[j.m - 1]} ${fa(j.y)}</h1><button class="icon" data-act="month" data-v="-1" aria-label="ماه قبل">›</button><button class="btn" data-act="today">امروز</button><button class="icon" data-act="month" data-v="1" aria-label="ماه بعد">‹</button></header>
<div class="card cal">${SHORT.map(s => `<small>${s}</small>`).join('')}${'<span></span>'.repeat(L.dow(month))}${days.map(x => `<button class="day${x === sel ? ' on' : ''}${x === d ? ' today' : ''}${x > d ? ' future' : ''}${mark(x)[1] ? ' t-' + mark(x)[1] : ''}" data-act="day" data-v="${x}" aria-label="${dFull(x)}">${fa(L.jal(x).d)}<small>${mark(x)[0]}</small></button>`).join('')}</div>
<p class="muted">✓ همه انجام‌شده · ✕ همه انجام‌نشده · ◐ ترکیبی · – ثبت‌نشده دارد · • مهلت وظیفه</p>
<div class="between"><h2>${dFull(sel)}</h2></div>${sel <= d ? sleepCard(sel) : ''}<div class="between"><button class="link" data-act="addOnce">+ کار یک‌باره</button><button class="link" data-act="addTask" data-date="${sel}">+ وظیفه</button></div>
${sel > d ? '<p class="muted">این روز هنوز نرسیده است؛ فقط برنامه و مهلت‌ها نمایش داده می‌شود.</p>' + (acts.map(a => `<div class="card">${esc(a.name)}<small>${esc(planText(a))}</small></div>`).join('')) : acts.map(a => actRow(a, sel, false)).join('')}
${tasks.map(anyRow).join('')}${!acts.length && !tasks.length ? emptyMsg('موردی برای این روز نیست.') : ''}`;
};

views.settings = () => `<header><button class="link" data-act="go" data-v="home">› داشبورد</button></header><h1>تنظیمات</h1>
<div class="card">${field('تم', `<select data-change="theme">${opts([['auto', 'مطابق گوشی'], ['light', 'روشن'], ['dark', 'تاریک']], db.settings.theme)}</select>`)}</div>
<div class="card"><h2>پشتیبان‌گیری</h2><p class="muted">آخرین پشتیبان: ${db.settings.lastBackupAt ? dFull(db.settings.lastBackupAt) : 'هنوز گرفته نشده'}</p>
${backupDue() ? '<p class="red">وقت پشتیبان‌گیری است (هفته‌ای یک بار).</p>' : ''}
<button class="btn primary wide" data-act="backup">ساخت فایل پشتیبان</button>
<label class="btn wide file">بازیابی از فایل<input type="file" accept=".json,application/json" data-change="restore"></label>
${restored ? '<button class="btn wide" data-act="undo">برگرداندن اطلاعاتِ قبل از آخرین بازیابی</button>' : ''}</div>
<div class="card muted">همهٔ اطلاعات فقط روی همین گوشی است. اگر برنامه یا دادهٔ مرورگر پاک شود، فقط فایل پشتیبان آن را برمی‌گرداند.</div>
<p class="muted center">MY LIFE · نسخهٔ ${fa(APP_VERSION)}</p>`;

/* ---------- پنل‌ها و فرم‌ها ---------- */
const sheets = {};
sheets.log = ({ id, date }) => {
  const a = by(db.activities, id), log = L.getLog(db, id, date);
  return `<h2>${esc(a.name)} · ${dLabel(date)}</h2>
<form data-form="minutes">${field('مجموع زمان این روز (دقیقه، اختیاری)', numInput('minutes', log.minutes ? fa(log.minutes) : ''))}
<div class="chips">${[15, 30, 60].map(n => `<button type="button" class="chip" data-act="plus" data-v="${n}">+${fa(n)}</button>`).join('')}</div>
<h2>ثبت وضعیت و بستن</h2>
<div class="grid3 status">${['done', 'partial', 'missed', 'none'].map(k => `<button type="button" class="btn st-${k}${k === 'done' ? ' main' : ''}${(log.status || 'none') === k ? ' picked' : ''}" data-act="setStatus" data-v="${k}">${ST[k][1]} ${ST[k][0]}</button>`).join('')}</div>
<button class="link">فقط ذخیرهٔ زمان</button></form>`;
};
const ADD_MENU = [
  ['addOnce', 'کار یک‌باره', 'فقط یک بار انجام می‌شود', '<path d="M4 12l5 5L20 6"/>'],
  ['addAct', 'فعالیت تکراری', 'عادتی که هر روز یا هر هفته دنبال می‌کنی', '<path d="M17 2l4 4-4 4M3 11v-1a4 4 0 014-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 01-4 4H3"/>'],
  ['addTask', 'وظیفه', 'کاری با مهلت و اولویت', '<rect x="4" y="4" width="16" height="17" rx="2"/><path d="M9 3h6v3H9zM8 11h8M8 16h5"/>'],
  ['addGoal', 'هدف', 'مقصدی با قدم‌های کوچک‌تر', '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>']
];
sheets.add = () => `<h2>مورد جدید</h2>${ADD_MENU.map(([act, name, sub, icon]) => `<button class="card row plain menu" data-act="${act}"><i><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg></i><span class="grow"><b>${name}</b><small>${sub}</small></span></button>`).join('')}`;
sheets.once = ({ id, date }) => {
  const t = id && by(db.tasks, id), day = t ? t.date : date || today();
  return `<h2>${t ? 'ویرایش کار یک‌باره' : 'کار یک‌باره'}</h2><form data-form="once">
${field('عنوان', `<input name="title" required maxlength="200" value="${esc(t && t.title)}">`)}
${field('روز انجام', jdate('date', day))}
<div class="chips">${[['دیروز', -1], ['امروز', 0], ['فردا', 1]].map(([n, k]) => `<button type="button" class="chip" data-act="due" data-v="${L.add(today(), k)}">${n}</button>`).join('')}</div>
<label class="check"><input type="checkbox" name="done"${(t ? t.doneAt : day <= today()) ? ' checked' : ''}> انجامش داده‌ام</label>
${field('زمان صرف‌شده (دقیقه، اختیاری)', numInput('minutes', t && t.minutes || ''))}
<details${t && t.areaId ? ' open' : ''}><summary>بیشتر: حوزه</summary>${field('حوزه', `<select name="areaId">${areaOpts(t ? t.areaId : '')}</select>`)}</details>
<button class="btn primary wide">ذخیره</button></form>${t ? '<button class="btn wide danger" data-act="deleteTask">حذف</button>' : ''}`;
};
sheets.sleep = ({ date }) => {
  const x = db.sleep[date] || {};
  return `<h2>خواب · ${dFull(date)}</h2><p class="muted">ساعتی که شبِ قبل خوابیدی و ساعتی که صبح این روز بیدار شدی.</p><form data-form="sleep">
${field('ساعت خوابیدن', `<input name="bed" type="time" value="${x.bed || ''}">`)}
${field('ساعت بیدار شدن', `<input name="wake" type="time" value="${x.wake || ''}">`)}
<button class="btn primary wide">ذخیره</button></form>${db.sleep[date] ? '<button class="btn wide danger" data-act="deleteSleep">پاک کردن</button>' : ''}`;
};
sheets.act = ({ id }) => {
  const a = id && by(db.activities, id), d = today();
  const s = a ? a.schedules[a.schedules.length - 1] : { type: 'daily', days: [], n: 3 };
  return `<h2>${a ? 'ویرایش فعالیت' : 'فعالیت جدید'}</h2>${a ? '' : '<button class="link" data-act="addOnce">فقط یک بار است؟ «کار یک‌باره» ‹</button>'}<form data-form="act">
${field('عنوان', `<input name="name" required maxlength="100" value="${esc(a && a.name)}">`)}
${field('حوزه', `<select name="areaId">${areaOpts(a ? a.areaId : ui.area)}</select>`)}
<div class="field"><span>برنامه</span><div class="week seg">${[['daily', 'هر روز'], ['days', 'روزهای مشخص'], ['weekly', 'چند بار در هفته']].map(([v, n]) => `<label><input type="radio" name="type" value="${v}" data-change="actType"${s.type === v ? ' checked' : ''}><span>${n}</span></label>`).join('')}</div></div>
<div class="week" data-show="days"${s.type === 'days' ? '' : ' hidden'}>${DAYS.map((n, i) => `<label><input type="checkbox" name="day" value="${i}"${s.days.includes(i) ? ' checked' : ''}><span aria-label="${n}">${SHORT[i]}</span></label>`).join('')}</div>
<div data-show="weekly"${s.type === 'weekly' ? '' : ' hidden'}>${field('چند بار در هفته', numInput('n', s.type === 'weekly' ? s.n : 3))}</div>
${field('تاریخ شروع', jdate('start', a ? a.start : d))}
<p class="muted">برای ثبت روزهای گذشته، تاریخ شروع را عقب ببر.${a ? ' تغییر برنامه روی سوابق گذشته اثر ندارد؛ تغییرِ «چند بار در هفته» از شنبهٔ بعد اعمال می‌شود.' : ''}</p>
<details${a && a.end ? ' open' : ''}><summary>بیشتر: تاریخ پایان</summary>${field('تاریخ پایان (اختیاری)', jdate('end', a && a.end, true))}</details>
<button class="btn primary wide">ذخیره</button></form>
${a ? `<div class="grid2">${a.archivedOn ? '<button class="btn" data-act="unarchive">خروج از بایگانی</button>' : `<button class="btn" data-act="pause">${L.isPaused(a, d) ? 'ادامه' : 'توقف'}</button><button class="btn" data-act="archive">بایگانی</button>`}</div><button class="btn wide danger" data-act="deleteAct">حذف کامل (اشتباه ساخته‌ام)</button>` : ''}`;
};
sheets.task = ({ id, date, goalId }) => {
  const t = id && by(db.tasks, id);
  return `<h2>${t ? 'ویرایش وظیفه' : 'وظیفهٔ جدید'}</h2><form data-form="task">
${field('عنوان', `<input name="title" required maxlength="200" value="${esc(t && t.title)}">`)}
<div class="field"><span>اولویت</span><div class="week seg four">${Object.entries(PR).map(([v, n]) => `<label><input type="radio" name="priority" value="${v}"${(t ? t.priority : 'medium') === v ? ' checked' : ''}><span>${n}</span></label>`).join('')}</div></div>
${field('تاریخ مهلت', jdate('date', t ? t.date : date || today()))}
<div class="chips">${[['امروز', 0], ['فردا', 1], ['پنج‌شنبه', (5 - L.dow(today()) + 7) % 7]].map(([n, k]) => `<button type="button" class="chip" data-act="due" data-v="${L.add(today(), k)}">${n}</button>`).join('')}</div>
${field('ساعت مهلت', `<input name="time" type="time" required value="${t ? t.time : '18:00'}">`)}
<details${t ? (t.areaId || t.goalId ? ' open' : '') : (ui.area || goalId ? ' open' : '')}><summary>بیشتر: حوزه و هدف</summary>
${field('حوزه', `<select name="areaId">${areaOpts(t ? t.areaId : goalId ? (by(db.goals, goalId) || {}).areaId : ui.area)}</select>`)}
${field('هدف مرتبط (اختیاری)', `<select name="goalId">${opts([['', 'بدون هدف'], ...db.goals.filter(g => !g.archived || (t && g.id === t.goalId)).map(g => [g.id, g.name])], t ? t.goalId : goalId)}</select>`)}</details>
<button class="btn primary wide">ذخیره</button></form>${t ? '<button class="btn wide danger" data-act="deleteTask">حذف وظیفه</button>' : ''}`;
};
sheets.goal = ({ id, parentId }) => {
  const g = id && by(db.goals, id), banned = g ? L.subtree(db, g.id) : [];
  const parent = g ? g.parentId : parentId;
  const kids = g ? L.children(db, g.id).length : 0;
  return `<h2>${g ? 'ویرایش هدف' : 'هدف جدید'}</h2><form data-form="goal">
${field('عنوان', `<input name="name" required maxlength="200" value="${esc(g && g.name)}">`)}
${field('زیرمجموعهٔ', `<select name="parentId">${opts([['', 'هدف اصلی است'], ...db.goals.filter(x => !x.archived && !banned.includes(x.id)).map(x => [x.id, x.name])], parent)}</select>`)}
${field('حوزه', `<select name="areaId">${areaOpts(g ? g.areaId : (by(db.goals, parentId) || {}).areaId || ui.area)}</select>`)}
${field('وزن (خالی یعنی برابر با بقیه، معادل ۱)', numInput('weight', g && g.weight || '', true))}
${kids ? `<p class="muted">پیشرفت این هدف از ${fa(kids)} زیرهدف حساب می‌شود: ${fa(L.percent(db, g))}٪</p>` : field('پیشرفت دستی (۰ تا ۱۰۰)', numInput('manual', g ? g.manual : 0))}
${field('تاریخ هدف (اختیاری)', jdate('target', g && g.target, true))}
<button class="btn primary wide">ذخیره</button></form>
${g ? `<h2>وظایف این هدف و زیرهدف‌ها</h2>${sortTasks(db.tasks.filter(t => banned.includes(t.goalId))).sort((x, y) => !!x.doneAt - !!y.doneAt).map(taskRow).join('') || emptyMsg('وظیفه‌ای وصل نیست.')}<button class="btn wide" data-act="addTask" data-goal="${g.id}">+ وظیفه برای این هدف</button>` : ''}
${g ? '<div class="grid2"><button class="btn" data-act="subGoal">+ زیرهدف</button><button class="btn" data-act="archiveGoal">بایگانی</button></div>' : ''}`;
};
sheets.areas = () => {
  const gone = db.goals.filter(g => g.archived && !(by(db.goals, g.parentId) || {}).archived);
  return `<h2>حوزه‌ها</h2>${db.areas.map(a => `<div class="between card"><span>${esc(a.name)}${a.archived ? ' (بایگانی)' : ''}</span><button class="link" data-act="editArea" data-id="${a.id}">ویرایش</button></div>`).join('')}
<button class="btn primary wide" data-act="editArea">+ حوزهٔ جدید</button>
${gone.length ? '<h2>اهداف بایگانی‌شده</h2>' + gone.map(g => `<div class="between card"><span>${esc(g.name)}</span><button class="link" data-act="restoreGoal" data-id="${g.id}">برگرداندن</button></div>`).join('') : ''}`;
};
sheets.area = ({ id }) => {
  const a = id && by(db.areas, id);
  return `<h2>${a ? 'ویرایش حوزه' : 'حوزهٔ جدید'}</h2><form data-form="area">
${field('نام', `<input name="name" required maxlength="60" value="${esc(a && a.name)}">`)}
${field('یادداشت‌ها', `<textarea name="notes" rows="5" maxlength="5000">${esc(a && a.notes)}</textarea>`)}
<button class="btn primary wide">ذخیره</button></form>${a ? `<button class="btn wide" data-act="archiveArea">${a.archived ? 'خروج از بایگانی' : 'بایگانی حوزه'}</button>` : ''}`;
};

/* ---------- نمایش ---------- */
function render() {
  if (db.timer && !by(db.activities, db.timer.actId)) db.timer = null;
  const main = $('#main'), y = main.dataset.view === view ? main.scrollTop : 0;
  main.innerHTML = views[view]();
  main.dataset.view = view; main.scrollTop = y;
  const picked = main.querySelector('.scroll .on');
  if (picked) picked.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.v === view));
  const t = $('#timer');
  t.hidden = !db.timer;
  if (db.timer) { $('#timerName').textContent = 'تایمر ' + by(db.activities, db.timer.actId).name; tick(); }
}
function tick() {
  if (!db || !db.timer) return;
  const s = Math.max(0, Math.floor((Date.now() - db.timer.startedAt) / 1000));
  $('#timerTime').textContent = fa(Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'));
}
function open(name, args = {}) {
  sheet = { name, args, dirty: false };
  $('#sheetBody').innerHTML = sheets[name](args);
  $('#sheet').hidden = false;
  $('#sheetBody').scrollTop = 0;
}
function close() { sheet = null; $('#sheet').hidden = true; }
const done = () => { close(); commit(); };

/* ---------- پشتیبان ---------- */
async function backup() {
  const prev = db.settings.lastBackupAt;
  db.settings.lastBackupAt = today();
  const text = L.makeBackup(db), name = 'mylife-backup-' + today() + '.json';
  const file = new File([text], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file] });
    else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    }
    commit();
  } catch (e) {
    db.settings.lastBackupAt = prev;
    if (e.name !== 'AbortError') toast('ساخت پشتیبان ناموفق بود.');
  }
}
async function restore(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  try {
    const { data, exportedAt } = L.readBackup(await file.text());
    const when = /^\d{4}-\d{2}-\d{2}/.test(exportedAt) ? dFull(L.localISO(new Date(exportedAt))) : 'نامشخص';
    const count = x => `${fa(x.activities.length)} فعالیت، ${fa(x.tasks.length)} وظیفه، ${fa(x.goals.length)} هدف`;
    if (!confirm(`فایل معتبر است (ساخته‌شده: ${when}).\nداخل فایل: ${count(data)}\nالان در برنامه: ${count(db)}\n\nاطلاعات فعلی با فایل جایگزین شود؟ (بعداً قابل برگرداندن است)`)) return;
    await kv('readwrite', s => s.put(db, 'prerestore'));
    await kv('readwrite', s => s.put(data, 'state'));
    db = data; restored = true; applyTheme(); render(); toast('بازیابی انجام شد.');
  } catch (e) { toast(e.message || 'بازیابی ناموفق بود.'); }
}

/* ---------- رویدادها ---------- */
const setStatus = (id, date, status) => L.setLog(db, id, date, { status });
function stopTimer() {
  const { actId, startedAt } = db.timer;
  const date = L.localISO(new Date(startedAt)), mins = Math.round((Date.now() - startedAt) / 60000);
  db.timer = null;
  if (mins < 1) toast('کمتر از یک دقیقه بود و ثبت نشد.');
  else {
    L.setLog(db, actId, date, { minutes: L.getLog(db, actId, date).minutes + Math.min(mins, 1440) });
    toast(fa(mins) + ' دقیقه ثبت شد. وضعیت را خودت تعیین کن.');
  }
  commit();
}
const acts = {
  go: b => { view = b.dataset.v; render(); },
  close,
  add: () => {
    if (view === 'acts') return open('act');
    if (view === 'goals') return open('goal');
    if (view === 'tasks') return open('task');
    if (view === 'calendar') return open('task', { date: ui.day || today() });
    open('add');
  },
  addAct: () => open('act'), addOnce: () => open('once', { date: view === 'calendar' ? ui.day || today() : today() }), addTask: b => open('task', { date: b.dataset.date, goalId: b.dataset.goal }), addGoal: () => open('goal'),
  editAct: b => open('act', { id: b.dataset.id }),
  editTask: b => open(by(db.tasks, b.dataset.id).once ? 'once' : 'task', { id: b.dataset.id }),
  toToday: b => { by(db.tasks, b.dataset.id).date = today(); commit(); },
  sleep: b => open('sleep', { date: b.dataset.date }),
  wakeNow: () => { L.setSleep(db, today(), { wake: clock() }); commit(); toast('ساعت بیداری ثبت شد.'); },
  /* خوابِ امشب متعلق به رکورد فرداست؛ بعد از نیمه‌شب متعلق به همین امروز */
  bedNow: () => { const t = clock(), d = +t.slice(0, 2) >= 12 ? L.add(today(), 1) : today(); L.setSleep(db, d, { bed: t }); commit(); toast('ساعت خواب ' + fa(t) + ' ثبت شد. شب خوش.'); },
  deleteSleep: () => { delete db.sleep[sheet.args.date]; done(); },
  editGoal: b => open('goal', { id: b.dataset.id }),
  log: b => open('log', { id: b.dataset.id, date: b.dataset.date }),
  quick: b => {
    const { id, date } = b.dataset;
    if (L.getLog(db, id, date).status) return open('log', { id, date });
    setStatus(id, date, 'done'); commit();
  },
  setStatus: b => { /* زمانِ تایپ‌شده با انتخاب وضعیت از بین نرود */
    const v = readNum($('#sheetBody [name=minutes]'), 0, 1440);
    if (v === undefined) return;
    L.setLog(db, sheet.args.id, sheet.args.date, { minutes: Math.round(v || 0) });
    setStatus(sheet.args.id, sheet.args.date, b.dataset.v === 'none' ? null : b.dataset.v); done();
  },
  plus: b => { const el = $('#sheetBody [name=minutes]'); el.value = fa(Math.min(1440, (L.toNumber(el.value) || 0) + +b.dataset.v)); },
  due: b => {
    const j = L.jal(b.dataset.v), f = $('#sheetBody form');
    f.date_y.value = j.y; f.date_m.value = j.m; f.date_d.value = j.d;
  },
  allTasks: () => { ui.allTasks = !ui.allTasks; render(); },
  filters: () => { ui.showFilters = !ui.showFilters; render(); },
  preset: b => {
    const d = today();
    db.activities.push({ id: uid(), name: b.dataset.v, areaId: null, start: d, end: null, archivedOn: null, pauses: [], schedules: [{ from: d, type: 'daily', days: [], n: 1 }] });
    commit(); toast('«' + b.dataset.v + '» اضافه شد.');
  },
  undoTask: b => { const t = by(db.tasks, b.dataset.id); if (t) t.doneAt = null; $('#toast').hidden = true; commit(); },
  deleteAct: () => {
    const id = sheet.args.id;
    if (!confirm('این فعالیت و همهٔ سوابق و زمان‌هایش برای همیشه حذف شود؟ اگر می‌خواهی سوابق بماند، بایگانی کن.')) return;
    db.activities = db.activities.filter(a => a.id !== id);
    Object.keys(db.logs).forEach(k => { if (k.startsWith(id + '|')) delete db.logs[k]; });
    done();
  },
  timer: b => { db.timer = { actId: b.dataset.id, startedAt: Date.now() }; commit(); },
  stop: stopTimer,
  reload: () => location.reload(),
  cancelTimer: () => { if (confirm('تایمر بدون ثبت زمان لغو شود؟')) { db.timer = null; commit(); } },
  taskFilter: b => { ui.taskFilter = b.dataset.v; render(); },
  hist: b => {
    const v = b.dataset.v;
    if (v === 'custom') { ui.histTo = today(); ui.histFrom = L.add(ui.histTo, -13); }
    ui.hist = v === 'custom' ? v : +v; render();
  },
  archived: () => { ui.showArchived = !ui.showArchived; render(); },
  area: b => { ui.area = b.dataset.v; render(); },
  areaReport: () => { ui.rArea = ui.area; view = 'reports'; render(); },
  toggleGoal: b => { const id = b.dataset.id; if (!ui.closed.delete(id)) ui.closed.add(id); render(); },
  range: b => { ui.range = b.dataset.v; ui.off = 0; ui.col = null; ui.rStatus = ''; render(); },
  shift: b => { ui.off = Math.min(0, ui.off + +b.dataset.v); ui.col = null; render(); },
  col: b => { ui.col = ui.col === b.dataset.v ? null : b.dataset.v; render(); },
  monthReport: b => {
    const a = L.jal(b.dataset.v), n = L.jal(today());
    ui.range = 'month'; ui.off = Math.min(0, (a.y - n.y) * 12 + a.m - n.m); ui.col = null; render();
  },
  goDay: b => { ui.day = b.dataset.v; ui.month = L.monthStart(b.dataset.v); view = 'calendar'; render(); },
  showStatus: b => { ui.rStatus = b.dataset.v; render(); if (ui.rStatus) $('#found').scrollIntoView({ block: 'nearest' }); },
  month: b => { const m = ui.month || L.monthStart(today()); ui.month = b.dataset.v === '1' ? L.nextMonth(m) : L.prevMonth(m); ui.day = ui.month; render(); },
  today: () => { ui.month = null; ui.day = null; render(); },
  day: b => { ui.day = b.dataset.v; render(); },
  pause: () => {
    const a = by(db.activities, sheet.args.id), d = today();
    if (L.isPaused(a, d)) a.pauses.forEach(p => { if (!p.to || p.to > d) p.to = d; });
    else a.pauses.push({ from: d, to: null });
    done();
  },
  archive: () => { by(db.activities, sheet.args.id).archivedOn = today(); done(); },
  unarchive: () => {
    const a = by(db.activities, sheet.args.id);
    a.pauses.push({ from: a.archivedOn, to: today() }); a.archivedOn = null; done();
  },
  deleteTask: () => { if (confirm('حذف شود؟')) { db.tasks = db.tasks.filter(t => t.id !== sheet.args.id); done(); } },
  subGoal: () => open('goal', { parentId: sheet.args.id }),
  archiveGoal: () => {
    if (!confirm('این هدف و همهٔ زیرهدف‌هایش بایگانی شوند؟')) return;
    L.subtree(db, sheet.args.id).forEach(id => { by(db.goals, id).archived = true; }); done();
  },
  restoreGoal: b => {
    const g = by(db.goals, b.dataset.id), p = by(db.goals, g.parentId);
    if (p && p.archived) g.parentId = null;
    L.subtree(db, g.id).forEach(id => { by(db.goals, id).archived = false; }); save(); render(); open('areas');
  },
  areas: () => open('areas'),
  editArea: b => open('area', { id: b.dataset.id }),
  archiveArea: () => { const a = by(db.areas, sheet.args.id); a.archived = !a.archived; if (ui.area === a.id) ui.area = ''; done(); },
  backup,
  undo: async () => {
    const old = await kv('readonly', s => s.get('prerestore'));
    if (!old || !confirm('اطلاعات قبل از آخرین بازیابی برگردد؟')) return;
    db = old; db.sleep = db.sleep || {}; restored = false;
    await kv('readwrite', s => s.delete('prerestore'));
    applyTheme(); commit();
  }
};
const changes = {
  task: el => { by(db.tasks, el.dataset.id).doneAt = el.checked ? today() : null; commit(); if (el.checked) toast('وظیفه انجام شد.', el.dataset.id); },
  theme: el => { db.settings.theme = el.value; applyTheme(); commit(); },
  rArea: el => { ui.rArea = el.value; render(); },
  rType: el => { ui.rType = el.value; render(); },
  actType: el => el.form.querySelectorAll('[data-show]').forEach(x => { x.hidden = x.dataset.show !== el.value; }),
  restore
};
const newOnce = v => Object.assign({ id: uid(), priority: 'medium', time: '23:59', areaId: null, goalId: null, minutes: 0, once: true }, v);
/* هر فرم داده را می‌خواند؛ اگر چیزی نادرست بود پیام می‌دهد و پنل باز می‌ماند */
const forms = {
  minutes: f => { const v = readNum(f.minutes, 0, 1440); if (v === undefined) return; L.setLog(db, sheet.args.id, sheet.args.date, { minutes: Math.round(v || 0) }); done(); },
  histRange: f => { const a = readDate(f, 'from'), b = readDate(f, 'to'); if (a > b) return toast('تاریخ شروع بعد از پایان است.'); if (L.diff(a, b) > 91) toast('فقط ۹۲ روز اول نمایش داده می‌شود.'); ui.histFrom = a; ui.histTo = b; render(); },
  repRange: f => { const a = readDate(f, 'from'), b = readDate(f, 'to'); if (a > b) return toast('تاریخ شروع بعد از پایان است.'); ui.rFrom = a; ui.rTo = b; render(); },
  act: f => {
    const old = sheet.args.id && by(db.activities, sheet.args.id);
    const name = f.elements.name.value.trim(), type = f.type.value;
    const days = type === 'days' ? [...f.querySelectorAll('[name=day]:checked')].map(x => +x.value) : [];
    const raw = type === 'weekly' ? readNum(f.n, 1, 7) : 1;
    if (raw === undefined) return;
    const n = Math.round(raw || 1);
    const start = readDate(f, 'start'), end = readDate(f, 'end');
    if (!name) return toast('عنوان را بنویس.');
    if (type === 'days' && !days.length) return toast('حداقل یک روز را انتخاب کن.');
    if (end && end < start) return toast('تاریخ پایان قبل از شروع است.');
    const next = { type, days, n };
    if (old) { if (start !== old.start) L.setStart(old, start); L.changeSchedule(old, next, today());Object.assign(old, { name, areaId: f.areaId.value || null, end }); }
    else db.activities.push({ id: uid(), name, areaId: f.areaId.value || null, start, end, archivedOn: null, pauses: [], schedules: [Object.assign({ from: start }, next)] });
    done();
  },
  /* کار یک‌باره همان «وظیفه» است (یک منبع داده)، با نشان once و مهلت تا پایان روز */
  once: f => {
    const old = sheet.args.id && by(db.tasks, sheet.args.id);
    const title = f.elements.title.value.trim(), date = readDate(f, 'date'), m = readNum(f.minutes, 0, 1440);
    if (m === undefined) return;
    if (!title || !date) return toast('عنوان و روز لازم است.');
    const doneAt = !f.done.checked || date > today() ? null : old && old.doneAt ? old.doneAt : date;
    const v = { title, date, doneAt, minutes: Math.round(m || 0), areaId: f.areaId.value || null };
    if (old) Object.assign(old, v); else db.tasks.push(newOnce(v));
    done();
  },
  quickOnce: (f, button) => {
    const title = f.elements.quick.value.trim();
    if (!title) return toast('اول بنویس چه کاری.');
    db.tasks.push(newOnce({ title, date: today(), doneAt: button && button.value === 'todo' ? null : today() }));
    commit();
  },
  sleep: f => {
    const bed = f.bed.value.slice(0, 5) || null, wake = f.wake.value.slice(0, 5) || null;
    if (!bed && !wake) return toast('دست‌کم یکی از دو ساعت را وارد کن.');
    L.setSleep(db, sheet.args.date, { bed, wake }); done();
  },
  task: f => {
    const old = sheet.args.id && by(db.tasks, sheet.args.id);
    const v = { title: f.elements.title.value.trim(), priority: f.priority.value, date: readDate(f, 'date'), time: f.time.value.slice(0, 5), areaId: f.areaId.value || null, goalId: f.goalId.value || null };
    if (!v.title || !v.date || !v.time) return toast('عنوان، تاریخ و ساعت لازم است.');
    if (old) Object.assign(old, v); else db.tasks.push(Object.assign({ id: uid(), doneAt: null }, v));
    done();
  },
  goal: f => {
    const old = sheet.args.id && by(db.goals, sheet.args.id);
    const weight = readNum(f.weight, 0.1, 1000);
    if (weight === undefined) return;
    const v = { name: f.elements.name.value.trim(), parentId: f.parentId.value || null, areaId: f.areaId.value || null,
      weight, target: readDate(f, 'target') };
    if (!v.name) return toast('عنوان را بنویس.');
    if (f.manual) {
      const m = readNum(f.manual, 0, 100);
      if (m === undefined) return;
      v.manual = m || 0;
    }
    if (old) Object.assign(old, v); else db.goals.push(Object.assign({ id: uid(), manual: 0, archived: false }, v));
    done();
  },
  area: f => {
    const old = sheet.args.id && by(db.areas, sheet.args.id);
    const v = { name: f.elements.name.value.trim(), notes: f.notes.value };
    if (!v.name) return toast('نام را بنویس.');
    if (old) Object.assign(old, v); else db.areas.push(Object.assign({ id: uid(), archived: false }, v));
    done();
  }
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b && !b.disabled) acts[b.dataset.act](b);
});
document.addEventListener('change', e => { const k = e.target.dataset.change; if (k) changes[k](e.target); });
document.addEventListener('input', e => { if (sheet && e.target.closest('#sheetBody')) sheet.dirty = true; });
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet' && (!sheet.dirty || confirm('بدون ذخیره بسته شود؟'))) close(); });
document.addEventListener('submit', e => { e.preventDefault(); forms[e.target.dataset.form](e.target, e.submitter); });

(async function start() {
  try {
    idb = await openDB();
    const stored = await kv('readonly', s => s.get('state'));
    db = stored || L.empty();
    db.sleep = db.sleep || {};
    /* کارهای یک‌بارهٔ نسخهٔ ۱۱ هنوز نشان once ندارند */
    db.tasks.forEach(t => { if (t.once === undefined) t.once = t.time === '23:59' && t.priority === 'medium' && !t.goalId; });
    restored = !!(await kv('readonly', s => s.get('prerestore')));
  } catch (e) {
    $('#main').innerHTML = '<p class="card">حافظهٔ مرورگر در دسترس نیست. حالت «مرور خصوصی» را ببند و دوباره باز کن.</p>';
    return;
  }
  applyTheme(); render();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  setInterval(tick, 1000);
  let shown = today();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && today() !== shown) { shown = today(); ui.day = ui.month = null; render(); } });
  if ('serviceWorker' in navigator) {
    const sw = navigator.serviceWorker;
    let had = !!sw.controller; /* در نصب اول خبرِ «نسخهٔ جدید» لازم نیست */
    sw.addEventListener('controllerchange', () => { if (had) $('#update').hidden = false; had = true; });
    sw.register('sw.js').then(reg => document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); })).catch(() => {});
  }
})();
