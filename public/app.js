const paths = {
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  receipt: 'M5 3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2-3 2z M8 9h8 M8 13h8',
  wallet: 'M3 6a2 2 0 0 1 2-2h13v4H5a2 2 0 0 0 0 4h16v7H5a2 2 0 0 1-2-2z M21 12h-5a2 2 0 0 0 0 4h5',
  chart: 'M4 20h16 M7 16v-5 M12 16V5 M17 16V8',
  users: 'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M17 7a4 4 0 0 1 0 8 M20 21v-2a4 4 0 0 0-3-4',
  settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M9 3h6l1 3 3 1 2 4-2 2v3l-4 3-3-1-3 1-4-3v-3l-2-2 2-4 3-1z',
  card: 'M3 6h18v12H3z M3 10h18 M7 15h4',
  calendar: 'M4 6h16v15H4z M8 3v6 M16 3v6 M4 11h16',
  plus: 'M12 5v14 M5 12h14',
  coins: 'M12 3c5 0 9 2 9 5s-4 5-9 5-9-2-9-5 4-5 9-5z M3 8v5c0 3 4 5 9 5s9-2 9-5V8 M3 13v4c0 3 4 5 9 5s9-2 9-5v-4',
  grain: 'M5 21C11 16 15 10 19 3 M10 16c-5 0-6-4-6-7 4 1 7 3 6 7 M14 11c-4 0-5-4-5-7 4 1 6 4 5 7 M12 14c5 1 8-2 9-5-4 0-7 2-9 5',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l3 2',
  chevron: 'M9 6l6 6-6 6',
  arrow: 'M5 12h14 M13 6l6 6-6 6',
  logout: 'M10 4H4v16h6 M14 8l4 4-4 4 M8 12h10',
  menu: 'M3 6h18 M3 12h18 M3 18h18',
  close: 'M6 6l12 12 M18 6L6 18',
  edit: 'M4 20l4-1L20 7l-3-3L5 16z M14 7l3 3',
  history: 'M3 12a9 9 0 1 0 3-7 M3 4v6h6 M12 7v5l3 2',
  shield: 'M12 3l8 3v6c0 5-4 8-8 10-4-2-8-5-8-10V6z M8 12l3 3 5-6',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M9 20h6',
  truck: 'M3 6h11v9H3z M14 9h4l3 3v3h-7z M7 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4 M17 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  printer: 'M6 9V3h12v6 M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2 M6 14h12v7H6z',
  download: 'M12 3v12 M7 10l5 5 5-5 M4 20h16',
  book: 'M4 5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2z M8 7h8 M8 11h8',
  trash: 'M3 6h18 M8 6V4h8v2 M6 6l1 14h10l1-14 M10 11v6 M14 11v6'
};
const icon = n => '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="' + (paths[n] || paths.grid) + '"/></svg>';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = c => '₹' + (Number(c || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compact = c => {
  const n = Number(c || 0) / 100;
  return n >= 10000000 ? '₹' + (n / 10000000).toFixed(2) + ' Cr' : n >= 100000 ? '₹' + (n / 100000).toFixed(2) + ' L' : money(c);
};
const count = n => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });
const dateText = d => d ? new Date(d).toLocaleDateString(getLocale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const timeText = d => d ? new Date(d).toLocaleString(getLocale(), { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';
const pad2 = n => String(n).padStart(2, '0');
function formatDateDMY(d = new Date()) {
  const x = new Date(d);
  return pad2(x.getDate()) + '/' + pad2(x.getMonth() + 1) + '/' + x.getFullYear();
}
function formatTime24(d = new Date()) {
  const x = new Date(d);
  return pad2(x.getHours()) + ':' + pad2(x.getMinutes());
}
function formatDateTime24(d) {
  return d ? formatDateDMY(d) + ' ' + formatTime24(d) : '—';
}
function dmyToYmd(dmy) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(dmy || '').trim());
  if (!m) return '';
  const dd = Number(m[1]), mm = Number(m[2]), yyyy = Number(m[3]);
  const dt = new Date(yyyy, mm - 1, dd);
  if (dt.getFullYear() !== yyyy || dt.getMonth() !== mm - 1 || dt.getDate() !== dd) return '';
  return yyyy + '-' + pad2(mm) + '-' + pad2(dd);
}
function ymdToDmy(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
  if (!m) return '';
  return m[3] + '/' + m[2] + '/' + m[1];
}
function parseDMYTimeToIso(dmy, hm, label = 'Date & time') {
  const ymd = dmyToYmd(dmy);
  if (!ymd) throw Error(label + ': ' + t('Use DD/MM/YYYY date format.'));
  const tm = /^(\d{2}):(\d{2})$/.exec(String(hm || '').trim());
  if (!tm) throw Error(label + ': ' + t('Use 24-hour HH:MM time format.'));
  const hh = Number(tm[1]), mi = Number(tm[2]);
  if (hh < 0 || hh > 23 || mi < 0 || mi > 59) throw Error(label + ': ' + t('Use 24-hour HH:MM time format.'));
  const [yyyy, mm, dd] = ymd.split('-').map(Number);
  const dt = new Date(yyyy, mm - 1, dd, hh, mi, 0, 0);
  if (!Number.isFinite(dt.getTime())) throw Error(label + ': ' + t('Use DD/MM/YYYY date format.'));
  return dt.toISOString();
}
function localInput(d = new Date()) {
  const x = new Date(d);
  return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function iso(v) { return v ? new Date(v).toISOString() : null; }
function dayKey(d) { return localInput(d).slice(0, 10); }
function initials(s) { return String(s).split(/\s+/).slice(0, 2).map(x => x[0] || '').join('').toUpperCase(); }
const app = document.querySelector('#app'), dialog = document.querySelector('#modal'), modalContent = document.querySelector('#modal-content');
const opModalHost = document.querySelector('#op-modal-host');
const isAdminPortal = typeof location !== 'undefined' && location.pathname.startsWith('/admin');
let opPopupCallback = null, opPopupCancel = null;
function normalizePhoneDigits(v) {
  let digits = String(v ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits;
}
function farmerIdFromPhone(v) {
  const digits = normalizePhoneDigits(v);
  return digits.length >= 10 && digits.length <= 15 ? 'FRM-' + digits : '';
}
function stripCcText(v) {
  return String(v ?? '')
    .replace(/\s*[·•|-]?\s*\bCC\b\s*[\d.]*\s*%?/gi, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\bCash\s*cutting\b\s*[\d.]*\s*%?/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s·•|-]+|[\s·•|-]+$/g, '')
    .trim();
}
function getStoredPref(key, fallback) {
  try {
    if (typeof localStorage !== 'undefined') {
      const val = localStorage.getItem(key);
      if (val !== null && val !== '') return val;
    }
  } catch {}
  return fallback;
}
function setStoredPref(key, val) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, String(val));
  } catch {}
}
const S = {
  user: null, company: null, purchases: [], sales: [], team: [], plans: [], notifications: [], emails: [], notifTab: 'all', page: 'Overview', period: 'Day', chartDays: 7, lang: getLang(),
  purchaseView: getStoredPref('pl_purchase_view', 'grid') === 'list' ? 'list' : 'grid',
  purchaseGridCols: Number(getStoredPref('pl_grid_cols', '2')) === 3 ? 3 : 2,
  salesView: getStoredPref('pl_sales_view', 'grid') === 'list' ? 'list' : 'grid',
  salesGridCols: Number(getStoredPref('pl_sales_grid_cols', '2')) === 3 ? 3 : 2,
  bankDetails: null,
  subscriptionPricing: {
    trialDays: 14,
    plans: [
      { name: 'Monthly', price: 79900, months: 1, durationDays: 30 },
      { name: '6 Months', price: 549900, months: 6, durationDays: 180 },
      { name: 'Annually', price: 999900, months: 12, durationDays: 365 }
    ]
  },
  selectedSubPlan: '',
  bin: [], binType: 'all',
  manualPayments: [], subscriptionAudit: [], adminPayFilter: 'All',
  settingsTab: 'Company', settingsUnlocked: false, pinResetMode: false,
  operator: null, opPopoverOpen: false, modalActor: null,
  query: '', status: 'All statuses', farmer: '', employee: '', variety: '', location: '', from: '', to: '', auth: 'login', recoverStep: 'request', recoverEmail: '', hasAdmin: true, menu: false, admin: null
};
function langSelect() {
  return '<select id="lang-select" class="lang-select" aria-label="' + esc(t('Language')) + '">' +
    LANGS.map(l => '<option value="' + l.code + '" ' + (S.lang === l.code ? 'selected' : '') + '>' + esc(l.label) + '</option>').join('') + '</select>';
}
let toastTimer;
function toast(msg) {
  const t = document.querySelector('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3500);
}
async function api(url, method = 'GET', body) {
  const maxAttempts = method === 'GET' ? 2 : 1;
  let lastErr;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 15000) : null;
    try {
      const res = await fetch('/api/' + url, {
        method, credentials: 'same-origin',
        headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
        body: method === 'GET' ? undefined : JSON.stringify(body || {}),
        ...(controller ? { signal: controller.signal } : {})
      });
      const data = await res.json();
      if (!res.ok) { const e = Error(data.error || t('Request failed.')); e.status = res.status; throw e; }
      return data;
    } catch (err) {
      lastErr = err;
      if (err && err.status) throw err;
      if (err && err.name === 'AbortError') lastErr = Error(t('Request timed out. Please try again.'));
      if (attempt + 1 < maxAttempts) {
        await new Promise(r => setTimeout(r, 400));
        continue;
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  throw lastErr;
}
async function refresh() {
  if (S.user?.role === 'admin') { S.admin = await api('admin'); return; }
  const d = await api('data');
  Object.assign(S, {
    user: d.user, company: d.company, purchases: d.purchases, sales: d.sales || [],
    team: d.team, plans: d.plans, requests: d.requests,
    notifications: d.notifications || [], emails: d.emails || [],
    bankDetails: d.bankDetails || S.bankDetails,
    subscriptionPricing: d.subscriptionPricing || S.subscriptionPricing,
    manualPayments: d.manualPayments || [],
    subscriptionAudit: d.subscriptionAudit || [],
    bin: d.bin || []
  });
}
function liveReminders() {
  const out = [];
  const nowMs = Date.now();
  const soonMs = nowMs + 3 * 86400000;
  const subSoonMs = nowMs + 7 * 86400000;
  if (S.user?.role === 'admin') {
    for (const r of (S.admin?.requests || []).filter(x => !x.resolved)) {
      out.push({ kind: 'soon', category: 'admin', title: t('Pending plan request'), body: r.companyName + ' · ' + r.plan, action: 'admin-company', id: r.company_id });
    }
    for (const c of (S.admin?.companies || [])) {
      const exp = Date.parse(c.expires);
      if (exp <= subSoonMs) {
        const expired = exp < nowMs;
        out.push({
          kind: expired ? 'urgent' : 'soon', category: 'reminder', title: t(expired ? 'Subscription expired' : 'Subscription expiring soon'),
          body: c.name + ' · ' + t('Expires {date}', { date: dateText(c.expires) }), action: 'admin-company', id: c.id
        });
      }
    }
    return out;
  }
  for (const p of (S.purchases || [])) {
    if (!(p.due > 0)) continue;
    const hasInst = Array.isArray(p.installments) && p.installments.length > 0;
    const list = hasInst
      ? p.installments.filter(i => i.status === 'DUE').map(i => ({ dueAt: i.scheduledAt, amount: i.netAmount }))
      : (Array.isArray(p.commitments) && p.commitments.length ? p.commitments : (p.dueAt ? [{ dueAt: p.dueAt, amount: p.due }] : []));
    let remPaid = hasInst ? 0 : Number(p.paid || 0);
    for (const c of list) {
      if (!hasInst && remPaid >= c.amount) { remPaid -= c.amount; continue; }
      const dueMs = Date.parse(c.dueAt);
      if (dueMs < nowMs) {
        out.push({
          kind: 'urgent', category: 'reminder', title: t('Overdue settlement'),
          body: p.farmer + ' · ' + t('Purchase #{id}', { id: p.id }) + ' · ' + t('Due {date} · {amount}', { date: formatDateTime24(c.dueAt), amount: money(c.amount) }),
          action: 'notif-purchase', id: p.id
        });
      } else if (dueMs <= soonMs) {
        out.push({
          kind: 'soon', category: 'reminder', title: t('Upcoming reminder'),
          body: p.farmer + ' · ' + t('Purchase #{id}', { id: p.id }) + ' · ' + t('Due {date} · {amount}', { date: formatDateTime24(c.dueAt), amount: money(c.amount) }),
          action: 'notif-purchase', id: p.id
        });
      }
    }
  }
  if (S.company?.expires) {
    const exp = Date.parse(S.company.expires);
    if (exp <= subSoonMs) {
      const expired = exp < nowMs;
      out.push({
        kind: expired ? 'urgent' : 'soon', category: 'admin', title: t(expired ? 'Subscription expired' : 'Subscription expiring soon'),
        body: S.company.name + ' · ' + t('Expires {date}', { date: dateText(S.company.expires) }), action: 'nav-sub', id: 0
      });
    }
  }
  return out;
}
function storedNotifications() {
  return S.user?.role === 'admin' ? (S.admin?.notifications || []) : (S.notifications || []);
}
function notifBadgeCount() {
  return liveReminders().length + storedNotifications().filter(n => !n.is_read).length;
}
function storedEmails() {
  return S.user?.role === 'admin' ? (S.admin?.emails || []) : (S.emails || []);
}
function emailStatusBadge(status) {
  const cls = status === 'failed' ? 'overdue' : status === 'sent' ? '' : 'partial';
  const label = status === 'sent' ? 'Sent' : status === 'failed' ? 'Failed' : status === 'sending' ? 'Sending' : 'Queued';
  return '<span class="badge ' + cls + '">' + esc(t(label)) + '</span>';
}
function emailLogHtml(list) {
  if (!list.length) return empty(t('No emails logged yet.'), '');
  return list.map(e =>
    '<div class="notif-item"><div><div class="notif-meta">' + emailStatusBadge(e.status) + '<b>' + esc(e.subject) + '</b></div>' +
    '<div class="notif-body small muted">' + esc(t('Recipients')) + ': ' + esc(e.recipients) + '</div>' +
    '<div class="notif-time">' + esc(timeText(e.created_at)) + (e.error ? ' · ' + esc(e.error) : '') + '</div></div>' +
    '<button type="button" class="secondary" style="min-height:32px;padding:5px 10px;font-size:12px" data-action="email-preview" data-id="' + e.id + '">' + esc(t('Preview')) + '</button></div>').join('');
}
async function emailPreviewModal(emailId) {
  const data = await api('emails/' + emailId);
  const em = data.email;
  modal(t('Email preview'),
    '<div class="notif-meta">' + emailStatusBadge(em.status) + '<b>' + esc(em.subject) + '</b></div>' +
    '<div class="small muted">' + esc(t('Recipients')) + ': ' + esc(em.recipients) + ' · ' + esc(timeText(em.created_at)) + '</div>' +
    '<div class="email-lang-bar">' +
      '<button type="button" class="secondary" data-email-lang="en" style="min-height:32px;padding:5px 12px;font-size:12px;background:#d8eb9c;color:#183e30">English</button>' +
      '<button type="button" class="secondary" data-email-lang="te" style="min-height:32px;padding:5px 12px;font-size:12px">తెలుగు</button>' +
      '<button type="button" class="secondary" data-email-lang="hi" style="min-height:32px;padding:5px 12px;font-size:12px">हिन्दी</button>' +
      '<button type="button" class="ghost" data-email-lang="all" style="min-height:32px;padding:5px 12px;font-size:12px">' + esc(t('All 3')) + '</button>' +
    '</div>' +
    '<div class="email-preview-frame">' + em.html + '</div>', true);
}
function adminEmailModal() {
  const cfg = S.admin?.emailSettings || { companyEmail: 'traderledgeradmin@gmail.com', smtpHost: 'smtp.gmail.com', smtpPort: 465, smtpUser: 'traderledgeradmin@gmail.com', hasSmtpPass: false, autoPaymentAlerts: true, autoFestivalGreetings: true, publicUrl: '' };
  const fests = S.admin?.festivals || [];
  modal(t('Email & Automation'),
    '<form id="email-settings-form"><div class="form-grid cols-3">' +
    field(t('Company sender email'), 'companyEmail', cfg.companyEmail, 'email', 'required maxlength="254"') +
    field(t('SMTP host'), 'smtpHost', cfg.smtpHost, 'text', 'required maxlength="160"') +
    field(t('SMTP port'), 'smtpPort', cfg.smtpPort, 'number', 'required min="1" max="65535" step="1"') +
    field(t('SMTP username'), 'smtpUser', cfg.smtpUser, 'text', 'required maxlength="254"') +
    field(t('Gmail App Password'), 'smtpPass', '', 'password', 'placeholder="' + esc(cfg.hasSmtpPass ? t('Leave blank to keep saved') : '') + '" autocomplete="new-password"') +
    field(t('Public URL (optional)'), 'publicUrl', cfg.publicUrl || '', 'text', 'maxlength="250" placeholder="http://localhost:3000"') +
    '</div><div style="display:flex;gap:18px;flex-wrap:wrap;margin-top:12px">' +
    '<label class="checkline"><input name="autoPaymentAlerts" type="checkbox" ' + (cfg.autoPaymentAlerts ? 'checked' : '') + '> ' + esc(t('Auto payment alerts')) + '</label>' +
    '<label class="checkline"><input name="autoFestivalGreetings" type="checkbox" ' + (cfg.autoFestivalGreetings ? 'checked' : '') + '> ' + esc(t('Auto festival greetings')) + '</label>' +
    '</div>' + formEnd(t('Save settings')) +
    '<div class="form-section"><div class="toolbar" style="margin:0">' +
    btn(t('Send test email'), 'email-test', 'bell', 'secondary') +
    btn(t('Run payment alerts'), 'run-reminders', 'clock', 'secondary') +
    '<select id="festival-select" aria-label="Festival">' +
      fests.map(f => '<option value="' + esc(f.id) + '">' + esc(f.en + ' / ' + f.te + ' / ' + f.hi) + '</option>').join('') +
    '</select>' +
    btn(t('Send festival greeting'), 'send-festival', 'plus', 'primary') +
    '</div></div>', true);
}
function notificationsModal() {
  const isAdmin = S.user?.role === 'admin';
  const tabs = isAdmin ? [['all', 'All'], ['reminder', 'Reminders'], ['admin', 'Admin'], ['emails', 'Emails']]
    : [['all', 'All'], ['reminder', 'Reminders'], ['payment', 'Payments'], ['admin', 'Admin'], ['emails', 'Emails']];
  if (!tabs.some(([k]) => k === S.notifTab)) S.notifTab = 'all';
  const hasUnread = storedNotifications().some(n => !n.is_read);
  const tabsHtml = '<div class="segments">' + tabs.map(([k, l]) =>
    '<button type="button" data-action="notif-tab" data-value="' + k + '" class="' + (S.notifTab === k ? 'selected' : '') + '">' + esc(t(l)) + '</button>').join('') + '</div>';
  if (S.notifTab === 'emails') {
    modal(t('Notifications'), '<div class="notif-bar">' + tabsHtml + '</div><div class="notif-list">' + emailLogHtml(storedEmails()) + '</div>', true);
    return;
  }
  const reminders = liveReminders().filter(r => S.notifTab === 'all' || r.category === S.notifTab);
  const stored = storedNotifications().filter(n => S.notifTab === 'all' || n.category === S.notifTab);
  const catLabel = c => c === 'payment' ? t('Payment') : c === 'reminder' ? t('Reminder') : t('Admin');
  const remHtml = reminders.map(r =>
    '<div class="notif-item ' + r.kind + '"><div><div class="notif-meta"><span class="badge ' + (r.kind === 'urgent' ? 'overdue' : 'partial') + '">' + esc(catLabel(r.category)) +
    '</span><b>' + esc(r.title) + '</b></div><div class="notif-body">' + esc(r.body) + '</div></div>' +
    '<button type="button" class="secondary" style="min-height:32px;padding:5px 10px;font-size:12px" data-action="' + esc(r.action) + '" data-id="' + r.id + '">' + esc(t('Open')) + '</button></div>').join('');
  const storedHtml = stored.map(n =>
    '<div class="notif-item ' + (n.is_read ? '' : 'unread') + '"><div><div class="notif-meta">' + (n.is_read ? '' : '<span class="notif-dot"></span>') +
    '<span class="badge ' + (n.category === 'admin' ? 'partial' : n.category === 'reminder' ? 'unpaid' : '') + '">' + esc(catLabel(n.category)) +
    '</span><b>' + esc(t(n.title)) + '</b></div><div class="notif-body">' + esc(n.body) + '</div><div class="notif-time">' + esc(timeText(n.created_at)) + '</div></div>' +
    (n.ref_type ? '<button type="button" class="ghost" style="min-height:32px;padding:5px 10px;font-size:12px" data-action="notif-open" data-id="' + n.id + '" data-ref-type="' + esc(n.ref_type) + '" data-ref-id="' + (n.ref_id || 0) + '" data-read="' + (n.is_read ? 1 : 0) + '">' + esc(t('Open')) + '</button>' : '') +
    '</div>').join('');
  const listHtml = (remHtml + storedHtml) || empty(t('No notifications'), t('You are all caught up.'));
  modal(t('Notifications'), '<div class="notif-bar">' + tabsHtml + (hasUnread ? btn(t('Mark all read'), 'mark-all-read', '', 'ghost') : '') + '</div><div class="notif-list">' + listHtml + '</div>');
}
function brand() {
  return '<div class="brand"><img src="/mark.svg" alt=""><div><div class="brand-name">PaddyLedger</div><div class="brand-sub">' + esc(t('Trader workspace')) + '</div></div></div>';
}
const navGroups = [
  ['Workspace', [['Overview', 'grid'], ['Purchases', 'receipt'], ['Farmers', 'book'], ['Sales & Stock', 'truck'], ['Payments', 'wallet'], ['Analytics', 'chart'], ['BIN', 'trash']]],
  ['Management', [['Settings', 'settings']]]
];
function navButton(name, ico) {
  return '<button class="nav-item ' + (S.page === name ? 'active' : '') + '" data-nav="' + esc(name) + '">' + icon(ico) + esc(t(name)) + '</button>';
}
function mobileBottomNav() {
  if (S.user.role === 'admin') {
    const items = [
      ['Admin console', 'grid', 'Overview'],
      ['Traders', 'users', 'Traders'],
      ['Billing & plans', 'card', 'Billing'],
      ['Email automation', 'bell', 'Emails']
    ];
    return '<nav class="mobile-nav" aria-label="' + esc(t('Navigation')) + '">' + items.map(([page, ico, lbl]) =>
      '<button type="button" class="mobile-nav-btn ' + (S.page === page ? 'active' : '') + '" data-nav="' + esc(page) + '">' +
      icon(ico) + '<span>' + esc(t(lbl)) + '</span></button>').join('') + '</nav>';
  }
  const primary = [
    ['Overview', 'grid'],
    ['Purchases', 'receipt'],
    ['Farmers', 'book'],
    ['Payments', 'wallet']
  ];
  const moreActive = ['Sales & Stock', 'Analytics', 'BIN', 'Settings'].includes(S.page);
  return '<nav class="mobile-nav" aria-label="' + esc(t('Navigation')) + '">' + primary.map(([page, ico]) =>
    '<button type="button" class="mobile-nav-btn ' + (S.page === page ? 'active' : '') + '" data-nav="' + esc(page) + '">' +
    icon(ico) + '<span>' + esc(t(page)) + '</span></button>').join('') +
    '<button type="button" class="mobile-nav-btn ' + (moreActive ? 'active' : '') + '" data-action="menu" aria-label="' + esc(t('More')) + '">' +
    icon('menu') + '<span>' + esc(t('More')) + '</span></button></nav>';
}
function topbarOperatorHtml() {
  if (!S.user || S.user.role === 'admin') return '';
  const op = S.operator;
  return '<div class="op-trigger-wrap">' +
    '<button type="button" class="op-trigger-btn' + (op ? ' verified' : '') + '" data-action="toggle-op-popover" title="' + esc(t('Handled by & PIN')) + '">' +
      (op ? '<span class="op-dot" aria-hidden="true"></span>' : icon('users')) +
      '<span class="op-name">' + esc(op ? op.name : t('Handled by')) + '</span>' +
    '</button>' +
    (S.opPopoverOpen ? '<div id="op-popover" class="op-popover">' + operatorPopupFormHtml({ id: 'topbar-op-form', title: t('Handled by & PIN'), showClear: Boolean(op) }) + '</div>' : '') +
  '</div>';
}
function roleLabel(role) {
  if (role === 'owner') return t('Owner');
  if (role === 'co_owner') return t('Co-owner');
  if (role === 'employee') return t('Employee');
  if (role === 'admin') return t('Platform admin');
  return t(role || 'Employee');
}
function subPlansList(pricing) {
  const list = pricing?.plans;
  if (Array.isArray(list) && list.length) return list;
  return [
    { name: 'Monthly', price: 79900, months: 1, durationDays: 30 },
    { name: '6 Months', price: 549900, months: 6, durationDays: 180 },
    { name: 'Annually', price: 999900, months: 12, durationDays: 365 }
  ];
}
function shell() {
  const groups = S.user.role === 'admin'
    ? [['Platform', [['Admin console', 'grid'], ['Traders', 'users'], ['Billing & plans', 'card'], ['Email automation', 'bell']]]]
    : navGroups;
  const side = groups.map(([label, links]) => {
    const visible = links.filter(([n]) => S.user.role !== 'employee' || !['Team members', 'Settings', 'Subscription'].includes(n));
    if (!visible.length) return '';
    return '<div class="nav-label">' + esc(t(label)) + '</div>' + visible.map(([n, i]) => navButton(n, i)).join('');
  }).join('');
  const companyName = S.company?.name || t('Platform administration');
  return '<div class="shell"><div class="mobile-overlay ' + (S.menu ? 'open' : '') + '" data-action="menu"></div>' +
    '<aside class="sidebar ' + (S.menu ? 'open' : '') + '">' + brand() + side +
    '<div class="side-bottom"><div class="side-note"><b>' + esc(companyName) + '</b>' +
    esc(S.user.role === 'admin' ? t('Platform admin') : t('Company workspace')) +
    '</div><div class="profile"><div class="avatar">' + esc(initials(S.user.name)) + '</div><div class="profile-text"><b>' + esc(S.user.name) +
    '</b><small>' + esc(S.user.role === 'owner' ? t('Company owner') : roleLabel(S.user.role)) + '</small></div>' +
    '<button class="side-icon" data-action="logout" title="' + esc(t('Log out')) + '" aria-label="' + esc(t('Log out')) + '">' + icon('logout') + '</button></div></div></aside>' +
    '<main class="main"><header class="topbar"><button class="icon-btn menu-btn" data-action="menu" aria-label="' + esc(t('Open menu')) + '">' + icon('menu') + '</button>' +
    '<div class="crumb"><span class="crumb-prefix">' + esc(t('Workspace')) + ' ' + icon('chevron') + '</span><strong>' + esc(t(S.page)) + '</strong></div>' +
    '<div class="top-actions">' + topbarOperatorHtml() + langSelect() + '<span class="date-pill">' + icon('calendar') + esc(new Date().toLocaleDateString(getLocale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })) +
    '</span>' + (() => {
      const nCount = notifBadgeCount();
      return '<button class="icon-btn bell-btn" data-action="notifications" title="' + esc(t('Notifications')) + '" aria-label="' + esc(t('Notifications')) + '">' + icon('bell') +
        (nCount ? '<span class="bell-badge">' + nCount + '</span>' : '') + '</button>';
    })() +
    '</div></header><div class="content">' + pageContent() + '</div></main>' + mobileBottomNav() + '</div>';
}
function head(title, sub, action = '') {
  return '<div class="page-head"><div><div class="eyebrow">' + esc(S.user?.role === 'admin' ? t('Platform workspace') : t('Trader workspace')) + '</div><h1>' + esc(title) +
    '</h1><p class="subtitle">' + esc(sub) + '</p></div>' + action + '</div>';
}
function btn(label, action, ico = 'plus', cls = 'primary', extra = '') {
  return '<button type="button" class="' + cls + '" data-action="' + action + '" ' + extra + '>' + (ico ? icon(ico) : '') + esc(label) + '</button>';
}
function startOfPeriod(period) {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  if (period === 'Week') d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  if (period === 'Month') d.setDate(1);
  return d;
}
function periodRows() { const from = startOfPeriod(S.period); return S.purchases.filter(p => new Date(p.purchaseAt) >= from && new Date(p.purchaseAt) <= new Date()); }
function sum(rows, key) { return rows.reduce((a, p) => a + Number(p[key] || 0), 0); }
function stat(label, value, foot, ico, tone) {
  return '<div class="stat"><div class="stat-top"><span class="stat-label">' + esc(label) + '</span><span class="stat-icon tone-' + tone + '">' + icon(ico) +
    '</span></div><div class="stat-value">' + esc(value) + '</div><div class="stat-foot">' + esc(foot) + '</div></div>';
}
function chart(rows, days) {
  const buckets = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    buckets.push({ key: dayKey(d), label: days === 7 ? d.toLocaleDateString(getLocale(), { weekday: 'short' }) : String(d.getDate()), value: 0 });
  }
  const lookup = new Map(buckets.map(b => [b.key, b]));
  for (const p of rows) { const b = lookup.get(dayKey(p.purchaseAt)); if (b) b.value += p.gross; }
  const max = Math.max(...buckets.map(b => b.value), 100);
  const scale = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / scale * 2) / 2 * scale;
  const left = 68, width = 560, base = 174, height = 144, step = width / days, bw = Math.min(40, step * .64);
  let out = '<svg class="chart" viewBox="0 0 640 202" preserveAspectRatio="none" role="img" aria-label="' + esc(t('Daily gross purchase value chart')) + '">';
  for (let i = 0; i <= 4; i++) {
    const y = base - height * i / 4, v = top * i / 4;
    out += '<line class="chart-grid" x1="' + left + '" y1="' + y + '" x2="636" y2="' + y + '"/>' +
      '<text x="60" y="' + (y + 4) + '" text-anchor="end">' + esc(compact(v).replace('.00', '')) + '</text>';
  }
  buckets.forEach((b, i) => {
    const h = b.value / top * height, x = left + i * step + (step - bw) / 2, y = base - h;
    out += '<rect x="' + x + '" y="' + y + '" width="' + bw + '" height="' + Math.max(h, 1) + '" rx="' + Math.min(5, bw / 3) +
      '" fill="' + (i === days - 1 ? '#254e37' : '#89a96b') + '"><title>' + esc(b.key + ' · ' + money(b.value)) + '</title></rect>';
    if (days === 7 || i % 5 === 0 || i === days - 1) out += '<text x="' + (x + bw / 2) + '" y="195" text-anchor="middle">' + esc(b.label) + '</text>';
  });
  return out + '</svg>';
}
function breakdown(rows) {
  const paid = sum(rows, 'paid'), due = sum(rows, 'due'), total = paid + due, pct = total ? paid / total * 100 : 0;
  const col = total ? 'conic-gradient(#416b43 0% ' + pct + '%, #e7b965 ' + pct + '% 100%)' : '#e8ece3';
  return '<div class="donut-wrap"><div class="donut" style="background:' + col + '"><div class="donut-center"><b>' + Math.round(pct) +
    '%</b><small>' + esc(t('Paid')) + '</small></div></div><div class="legend"><div class="legend-row"><span class="dot" style="background:#416b43"></span>' + esc(t('Paid')) + ' <b>' +
    esc(compact(paid)) + '</b></div><div class="legend-row"><span class="dot" style="background:#e7b965"></span>' + esc(t('Outstanding')) + ' <b>' +
    esc(compact(due)) + '</b></div></div></div>';
}
function badge(p) {
  const cls = p.overdue || p.status === 'Overpaid' ? 'overdue' : p.status === 'Partially Paid' ? 'partial' : p.status === 'Unpaid' ? 'unpaid' : '';
  return '<span class="badge ' + cls + '">' + esc(t(p.overdue ? 'Overdue' : p.status)) + '</span>';
}
function recentTable(rows) {
  if (!rows.length) return empty(t('No purchases yet'), t('Create a purchase to see it here.'));
  return '<div class="table-wrap"><table class="responsive-table"><thead><tr><th>' + esc(t('Farmer')) + '</th><th>' + esc(t('Variety')) + '</th><th>' + esc(t('Quantity')) + '</th><th>' + esc(t('Gross Purchase Value (GPV)')) + '</th><th>' + esc(t('Status')) + '</th><th></th></tr></thead><tbody>' +
    rows.slice(0, 5).map(p => '<tr><td class="rt-primary"><div class="farmer-cell"><span class="initial">' + esc(initials(p.farmer)) +
      '</span><div><div class="cell-main">' + esc(p.farmer) + '</div><div class="cell-sub">' + esc(p.location) + '</div></div></div></td><td data-label="' + esc(t('Variety')) + '">' +
      esc(p.variety) + '</td><td data-label="' + esc(t('Quantity')) + '">' + esc(t('{n} bags', { n: count(p.bags) })) + '</td><td class="cell-main" data-label="' + esc(t('Gross Purchase Value (GPV)')) + '">' + esc(compact(p.gross)) + '</td><td data-label="' + esc(t('Status')) + '">' + badge(p) +
      '</td><td class="rt-action"><button class="link-btn" data-action="detail" data-id="' + p.id + '">' + esc(t('View')) + ' ' + icon('chevron') + '</button></td></tr>').join('') +
    '</tbody></table></div>';
}
function overview() {
  const rows = periodRows(); const label = t({ Day: 'today', Week: 'this week', Month: 'this month' }[S.period]);
  const segments = '<div class="segments">' + ['Day', 'Week', 'Month'].map((v, i) => '<button data-action="period" data-value="' + v +
    '" class="' + (S.period === v ? 'selected' : '') + '">' + esc(t(['Today', 'This week', 'This month'][i])) + '</button>').join('') + '</div>';
  const uniqueFarmers = new Set(rows.map(p => p.farmer.toLowerCase() + '|' + p.location.toLowerCase())).size;
  const totalBags = sum(rows, 'bags');
  const totalExtraKg = Math.round(sum(rows, 'extraKg') * 1000) / 1000;
  const extraBags = Math.round(rows.reduce((a, p) => a + (Number(p.extraKg || 0) / Number(p.bagWeight || S.company?.settings?.bagWeight || 65)), 0) * 100) / 100;
  const extraText = totalExtraKg > 0 ? t('+{bags} extra bags · {kg} kg', { bags: count(extraBags), kg: count(totalExtraKg) }) : t('0 extra bags');
  const splitCard = '<div class="stat stat-split">' +
    '<div class="stat-half"><div class="stat-top"><span class="stat-label">' + esc(t('Farmers served')) + '</span><span class="stat-icon tone-gold">' + icon('users') +
    '</span></div><div class="stat-value">' + esc(count(uniqueFarmers)) + '</div><div class="stat-foot">' + esc(t('Unique farmers {period}', { period: label })) + '</div></div>' +
    '<div class="stat-half"><div class="stat-top"><span class="stat-label">' + esc(t('No. of bags')) + '</span><span class="stat-icon tone-green">' + icon('grain') +
    '</span></div><div class="stat-value">' + esc(count(totalBags)) + '</div><div class="stat-foot"><span class="extra-pill">' + esc(extraText) + '</span></div></div>' +
    '</div>';
  return head(t('Trading overview'), t('Your paddy buying activity at a glance.'), btn(t('New purchase'), 'new')) +
    '<div class="section-line"><h2>' + esc(t('Business snapshot')) + '</h2>' + segments + '</div><div class="stats">' +
    stat(t('Gross Purchase Value (GPV)'), compact(sum(rows, 'gross')), t('{n} purchases {period}', { n: rows.length, period: label }), 'coins', 'green') +
    stat(t('Paddy purchased'), t('{n} qtl', { n: count(sum(rows, 'quintals')) }), t('{n} bags {period}', { n: count(totalBags), period: label }), 'grain', 'blue') +
    splitCard +
    stat(t('Outstanding dues'), compact(sum(rows, 'due')), t('{n} pending purchases', { n: rows.filter(p => p.due > 0).length }), 'wallet', 'rose') +
    '</div><div class="panels"><section class="panel"><div class="panel-head"><div><h2>' + esc(t('Purchase activity')) + '</h2><p>' + esc(t('Daily gross purchase value')) + '</p></div>' +
    '<select class="compact-select" id="chart-range" aria-label="' + esc(t('Chart range')) + '"><option value="7" ' + (S.chartDays === 7 ? 'selected' : '') +
    '>' + esc(t('Last 7 days')) + '</option><option value="30" ' + (S.chartDays === 30 ? 'selected' : '') + '>' + esc(t('Last 30 days')) + '</option></select></div>' +
    '<div class="panel-body">' + chart(S.purchases, S.chartDays) + '</div></section>' +
    '<section class="panel"><div class="panel-head"><div><h2>' + esc(t('Payment breakdown')) + '</h2><p>' + esc(t('Purchases {period}', { period: label })) + '</p></div></div>' +
    breakdown(rows) + '</section></div><section class="panel"><div class="panel-head" style="padding-bottom:15px"><div><h2>' + esc(t('Recent purchases')) + '</h2>' +
    '<p>' + esc(t('Latest entries in your workspace')) + '</p></div><button class="link-btn" data-nav="Purchases">' + esc(t('View all')) + ' ' + icon('arrow') +
    '</button></div>' + recentTable([...S.purchases].sort((a, b) => Date.parse(b.purchaseAt) - Date.parse(a.purchaseAt))) + '</section>';
}
function empty(title, text) { return '<div class="empty"><b>' + esc(title) + '</b>' + esc(text) + '</div>'; }
function filteredRows() {
  return S.purchases.filter(p => {
    const date = dayKey(p.purchaseAt);
    const fid = p.farmerId || farmerIdFromPhone(p.phone || '');
    return (!S.query || [p.farmer, fid, p.phone, p.location, p.variety, p.employee, String(p.id)].join(' ').toLowerCase().includes(S.query.toLowerCase())) &&
      (S.status === 'All statuses' || (S.status === 'Overdue' ? p.overdue : p.status === S.status)) &&
      (!S.farmer || p.farmer === S.farmer) && (!S.employee || p.employee === S.employee) &&
      (!S.variety || p.variety === S.variety) && (!S.location || p.location === S.location) &&
      (!S.from || date >= S.from) && (!S.to || date <= S.to);
  }).sort((a, b) => Date.parse(b.purchaseAt) - Date.parse(a.purchaseAt));
}
function commitCountSelect(current = 0) {
  const opts = ['<option value="0"' + (current === 0 ? ' selected' : '') + '>' + esc(t('None')) + '</option>'];
  for (let i = 1; i <= 6; i++) {
    opts.push('<option value="' + i + '"' + (current === i ? ' selected' : '') + '>' + esc(t(i === 1 ? '{n} date' : '{n} dates', { n: i })) + '</option>');
  }
  return '<div class="field"><label for="f-commitCount">' + esc(t('Committed dates')) + '</label><select id="f-commitCount" name="commitCount">' + opts.join('') + '</select></div>';
}
function renderCommitRows(container, countNum, balancePaise, existing = []) {
  if (!container) return;
  const n = Math.max(0, Math.min(10, Number(countNum) || 0));
  if (!n) { container.innerHTML = ''; return; }
  const prev = [];
  for (let i = 1; i <= n; i++) {
    const dEl = container.querySelector ? container.querySelector('[name="commitDate_' + i + '"]') : null;
    const aEl = container.querySelector ? container.querySelector('[name="commitAmt_' + i + '"]') : null;
    const ex = existing[i - 1];
    prev.push({
      date: dEl ? dEl.value : (ex?.dueAt ? localInput(ex.dueAt).slice(0, 10) : ''),
      amt: aEl ? aEl.value : (ex?.amount != null ? String(Math.round(ex.amount) / 100) : '')
    });
  }
  const hasAnyAmt = prev.some(r => r.amt !== '');
  const bal = Math.max(0, Number(balancePaise) || 0);
  if (!hasAnyAmt && bal > 0) {
    const base = Math.floor(bal / n);
    let rem = bal;
    for (let i = 0; i < n; i++) {
      const part = i === n - 1 ? rem : base;
      rem -= part;
      prev[i].amt = (part / 100).toFixed(2);
    }
  }
  container.innerHTML = '<div class="commit-grid">' + prev.map((r, i) => {
    const idx = i + 1;
    const dLabel = esc(t('Settlement date') + ' ' + idx);
    const aLabel = esc(t('Amount (₹)') + ' ' + idx);
    return '<div class="commit-row"><span class="commit-idx">#' + idx + '</span>' +
      '<input type="date" name="commitDate_' + idx + '" value="' + esc(r.date) + '" aria-label="' + dLabel + '" required>' +
      '<input type="number" name="commitAmt_' + idx + '" value="' + esc(r.amt) + '" min="0.01" step="0.01" placeholder="' + esc(t('Amount (₹)')) + '" aria-label="' + aLabel + '" required>' +
      '</div>';
  }).join('') + '</div>';
}
function readCommitmentsFromForm(form) {
  const n = Math.max(0, Math.min(10, Number(form.elements.commitCount?.value || 0)));
  const list = [];
  for (let i = 1; i <= n; i++) {
    const dVal = form.elements['commitDate_' + i]?.value;
    const aVal = form.elements['commitAmt_' + i]?.value;
    if (!dVal) throw Error(t('Settlement date') + ' #' + i);
    const amt = Number(aVal);
    if (!Number.isFinite(amt) || amt <= 0) throw Error(t('Amount (₹)') + ' #' + i);
    list.push({ dueAt: new Date(dVal + 'T23:59:59').toISOString(), amount: amt });
  }
  return list;
}
function commitChips(p) {
  const insts = Array.isArray(p.installments) ? p.installments : [];
  if (insts.length) {
    return '<div class="commit-list">' + insts.map(i => {
      const done = i.status === 'PAID';
      const late = !done && Date.parse(i.scheduledAt) < Date.now();
      return '<span class="commit-chip ' + (done ? 'done' : late ? 'late' : '') + '">#' + i.seq + ' · ' + esc(t(i.status)) + ' · ' +
        esc(formatDateTime24(i.scheduledAt)) + ' · ' + money(i.netAmount) + (i.ccApplicable ? ' (CC ' + count(i.ccPercent) + '%)' : '') + '</span>';
    }).join('') + '</div>';
  }
  const list = Array.isArray(p.commitments) ? p.commitments : [];
  if (list.length) {
    let remPaid = Number(p.paid || 0);
    return '<div class="commit-list">' + list.map((c, i) => {
      const done = remPaid >= c.amount;
      if (done) remPaid -= c.amount;
      const late = !done && Date.parse(c.dueAt) < Date.now();
      return '<span class="commit-chip ' + (done ? 'done' : late ? 'late' : '') + '" title="' + esc(t('Settlement #{n}', { n: i + 1 })) + '">' +
        esc(dateText(c.dueAt)) + ' · ' + money(c.amount) + '</span>';
    }).join('') + '</div>';
  }
  if (p.dueAt && p.due > 0) return '<p class="small muted" style="margin-top:8px">' + esc(t('Committed: {time}', { time: timeText(p.dueAt) })) + '</p>';
  return '';
}
function purchaseCalcBalancePaise(f) {
  const el = f.elements;
  const cfg = S.company?.settings || {};
  const mfEnabled = Boolean(el.feesApplicable?.checked);
  const ccOnGpv = Boolean(el.ccOnGpv ? el.ccOnGpv.checked : el.cashApplicable?.checked);
  const bags = +(el.bags?.value ?? 0) || 0, extraKg = +(el.extraKg?.value ?? 0) || 0;
  const bagWeight = +(el.bagWeight?.value ?? 0) || 0, price = +(el.price?.value ?? 0) || 0;
  const marketFeeRate = +(el.marketFeeRate?.value ?? 0) || 0, cashPercent = +(el.cashPercent?.value ?? 0) || 0;
  const extraFeeEnabled = Boolean(cfg.extraKgFeeEnabled);
  const extraThreshold = Number(cfg.extraKgThreshold ?? 15);
  const extraFeeBag = (extraFeeEnabled && extraThreshold > 0 && extraKg >= extraThreshold) ? 1 : 0;
  const feeBags = bags + extraFeeBag;
  const kg = bags * bagWeight + extraKg, gross = Math.round(kg / 100 * price * 100);
  const marketFee = mfEnabled ? Math.round(feeBags * marketFeeRate * 100) : 0;
  const gpvCash = ccOnGpv ? Math.round(gross * cashPercent / 100) : 0;
  const cash = gpvCash;
  const net = gross - marketFee - cash;
  return { bags, extraKg, extraFeeBag, feeBags, kg, gross, marketFee, gpvCash, ccOnGpv, cash, net, paid: 0, balance: Math.max(0, net) };
}
function firstMissingInstallmentPrereq(f) {
  const el = f?.elements;
  if (!el) return null;
  if (!el.farmer?.value?.trim()) return el.farmer;
  if (!el.location?.value?.trim()) return el.location;
  if (!farmerIdFromPhone(el.phone?.value)) return el.phone;
  if (!el.variety?.value?.trim()) return el.variety;
  if (!el.purchaseAt?.value?.trim()) return el.purchaseAt;
  if (el.bagWeight?.value?.trim() === '' || !(Number(el.bagWeight?.value) > 0)) return el.bagWeight;
  if (el.price?.value?.trim() === '' || !(Number(el.price?.value) > 0)) return el.price;
  if (el.bags?.value?.trim() === '' || !Number.isFinite(Number(el.bags?.value)) || Number(el.bags?.value) < 0) return el.bags;
  const totalKg = Number(el.bags.value) * Number(el.bagWeight.value) + (+el.extraKg?.value || 0);
  if (!(totalKg > 0)) return el.bags;
  return null;
}
function installmentPrerequisitesMet(f) {
  return Boolean(f?.elements) && !firstMissingInstallmentPrereq(f);
}
function farmerIdBadge(p) {
  const fid = p?.farmerId || farmerIdFromPhone(p?.phone || '');
  return fid ? '<span class="farmer-id-pill">' + esc(fid) + '</span>' : '';
}
function card(p) {
  const amountLabel = t(p.overpaid ? 'Overpaid' : 'Outstanding');
  return '<article class="purchase-card"><div class="card-top"><div><div class="eyebrow">' + esc(t('Purchase #{id}', { id: p.id })) + ' ' + farmerIdBadge(p) + '</div><h3>' +
    esc(p.farmer) + '</h3><div class="muted small">' + esc(p.location) + (p.phone ? ' · ' + esc(p.phone) : '') + ' · ' + esc(timeText(p.purchaseAt)) + '</div></div>' + badge(p) +
    '</div><div class="detail-grid"><div><small>' + esc(t('Quantity')) + '</small><b>' + esc(t('{bags} bags + {extra} kg', { bags: count(p.bags), extra: count(p.extraKg) })) + '</b></div>' +
    '<div><small>' + esc(t('Variety')) + '</small><b>' + esc(p.variety) + '</b></div><div><small>' + esc(t('Price / quintal')) + '</small><b>' + money(p.price * 100) +
    '</b></div><div><small>' + esc(t('Gross Purchase Value (GPV)')) + '</small><b>' + money(p.gross) + '</b><div class="cell-sub">' + esc(t('Net payable')) + ': <b>' + money(p.net) + '</b></div></div><div><small>' + esc(t('Market fees')) + '</small><b>' +
    money(p.fees) + '</b></div><div><small>' + esc(t('Recorded by')) + '</small><b>' + esc(p.employee) + '</b></div></div>' +
    '<div class="balance-box"><span class="muted small">' + esc(amountLabel) + '</span><b>' + money(p.overpaid || p.due) + '</b></div>' +
    (p.due > 0 ? commitChips(p) : '') +
    '<div class="card-actions">' + btn(t('Update Payment'), 'payment', 'wallet', 'primary', 'data-id="' + p.id + '"') +
    btn(t('Receipt'), 'receipt', 'printer', 'secondary', 'data-id="' + p.id + '"') +
    btn(t('Edit Details'), 'edit', 'edit', 'secondary', 'data-id="' + p.id + '"') +
    btn(t('Edits'), 'audit', 'history', 'ghost', 'data-id="' + p.id + '"') +
    btn(t('Delete'), 'delete-purchase', 'trash', 'ghost danger-link', 'data-id="' + p.id + '"') + '</div></article>';
}
function purchaseListRow(p) {
  const fid = p.farmerId || farmerIdFromPhone(p.phone || '');
  return '<tr>' +
    '<td class="cell-main">#' + p.id + '<div class="cell-sub">' + esc(timeText(p.purchaseAt)) + '</div></td>' +
    '<td class="rt-primary"><div class="cell-main">' + esc(p.farmer) + '</div><div class="cell-sub">' + (fid ? '<span class="farmer-id-pill">' + esc(fid) + '</span> ' : '') + esc(p.location) + (p.phone ? ' · ' + esc(p.phone) : '') + '</div></td>' +
    '<td data-label="' + esc(t('Variety')) + '"><div>' + esc(p.variety) + '</div><div class="cell-sub">' + esc(t('{bags} bags + {extra} kg', { bags: count(p.bags), extra: count(p.extraKg) })) + '</div></td>' +
    '<td data-label="' + esc(t('Price / quintal')) + '">' + money(p.price * 100) + '</td>' +
    '<td data-label="' + esc(t('Gross Purchase Value (GPV)')) + '"><div class="cell-main">' + money(p.gross) + '</div><div class="cell-sub">' + esc(t('Net payable')) + ': <b>' + money(p.net) + '</b></div></td>' +
    '<td data-label="' + esc(t('Paid')) + ' / ' + esc(t('Due')) + '"><div>' + money(p.paid) + '</div><div class="cell-sub">' + esc(t('Due')) + ': <b>' + money(p.overpaid || p.due) + '</b></div></td>' +
    '<td data-label="' + esc(t('Status')) + '">' + badge(p) + '</td>' +
    '<td class="rt-action"><div class="row-actions">' +
      '<button type="button" class="primary" data-action="payment" data-id="' + p.id + '">' + esc(t('Update Payment')) + '</button>' +
      '<button type="button" class="secondary" data-action="receipt" data-id="' + p.id + '">' + esc(t('Receipt')) + '</button>' +
      '<button type="button" class="secondary" data-action="edit" data-id="' + p.id + '">' + esc(t('Edit')) + '</button>' +
      '<button type="button" class="ghost" data-action="audit" data-id="' + p.id + '">' + esc(t('Edits')) + '</button>' +
      '<button type="button" class="ghost danger-link" data-action="delete-purchase" data-id="' + p.id + '">' + esc(t('Delete')) + '</button>' +
    '</div></td>' +
  '</tr>';
}
function cardResults() {
  const rows = filteredRows().filter(p => S.page !== 'Payments' || S.status !== 'All statuses' || p.due > 0);
  if (!rows.length) return '<div class="panel">' + empty(t('No matching purchases'), t('Try changing your filters.')) + '</div>';
  if (S.purchaseView === 'list') {
    return '<section class="panel"><div class="table-wrap"><table class="responsive-table purchase-list-table"><thead><tr>' +
      '<th>' + esc(t('Purchase #')) + '</th><th>' + esc(t('Farmer')) + '</th><th>' + esc(t('Variety')) + ' / ' + esc(t('Quantity')) + '</th>' +
      '<th>' + esc(t('Price / quintal')) + '</th><th>' + esc(t('GPV / Net payable')) + '</th><th>' + esc(t('Paid')) + ' / ' + esc(t('Due')) + '</th>' +
      '<th>' + esc(t('Status')) + '</th><th>' + esc(t('Actions')) + '</th>' +
    '</tr></thead><tbody>' + rows.map(purchaseListRow).join('') + '</tbody></table></div></section>';
  }
  const cols = S.purchaseGridCols === 3 ? 3 : 2;
  return '<div class="cards cols-' + cols + '">' + rows.map(card).join('') + '</div>';
}
function statusOptions() {
  return ['All statuses', 'Unpaid', 'Partially Paid', 'Paid', 'Overdue', 'Overpaid'].map(x => '<option value="' + esc(x) + '" ' + (S.status === x ? 'selected' : '') + '>' + esc(t(x)) + '</option>').join('');
}
function purchasesPage() {
  const isPay = S.page === 'Payments';
  const viewControls = '<div class="view-controls">' +
    '<div class="segments" role="group" aria-label="' + esc(t('View mode')) + '">' +
      '<button type="button" data-action="set-purchase-view" data-value="grid" class="' + (S.purchaseView === 'grid' ? 'selected' : '') + '">' + esc(t('Grid View')) + '</button>' +
      '<button type="button" data-action="set-purchase-view" data-value="list" class="' + (S.purchaseView === 'list' ? 'selected' : '') + '">' + esc(t('List View')) + '</button>' +
    '</div>' +
    (S.purchaseView === 'grid'
      ? '<div class="segments" role="group" aria-label="' + esc(t('Cards per row')) + '">' +
          '<button type="button" data-action="set-grid-cols" data-value="2" class="' + (S.purchaseGridCols === 2 ? 'selected' : '') + '">' + esc(t('2 / row')) + '</button>' +
          '<button type="button" data-action="set-grid-cols" data-value="3" class="' + (S.purchaseGridCols === 3 ? 'selected' : '') + '">' + esc(t('3 / row')) + '</button>' +
        '</div>'
      : '') +
  '</div>';
  return head(t(isPay ? 'Payment register' : 'Purchase register'), t(isPay ? 'Track farmer payments and committed balances.' : 'Review and manage individual paddy purchases.'),
    '<div class="head-actions">' + btn(t('Export CSV'), 'export-purchases', 'download', 'secondary') + (isPay ? '' : btn(t('New purchase'), 'new')) + '</div>') +
    '<div class="toolbar"><input class="search" id="search" placeholder="' + esc(t('Search farmer, ID, phone, village or employee')) + '" value="' + esc(S.query) +
    '"><select id="status-filter" aria-label="' + esc(t('Payment status')) + '">' + statusOptions() + '</select>' +
    '<input type="date" id="filter-from" aria-label="' + esc(t('From date')) + '" value="' + esc(S.from) + '">' +
    '<input type="date" id="filter-to" aria-label="' + esc(t('To date')) + '" value="' + esc(S.to) + '">' +
    btn(t('Clear'), 'clear-filters', '', 'ghost') + viewControls + '</div><div id="card-results">' + cardResults() + '</div>';
}
function farmerLedgerRows() {
  const map = new Map();
  for (const p of S.purchases) {
    const fid = p.farmerId || farmerIdFromPhone(p.phone || '');
    const key = fid || (p.farmer.toLowerCase() + '|' + p.location.toLowerCase());
    const cur = map.get(key) || { farmerId: fid, farmer: p.farmer, location: p.location, phone: p.phone || '', count: 0, bags: 0, quintals: 0, net: 0, paid: 0, due: 0, lastAt: p.purchaseAt };
    cur.count++; cur.bags += p.bags; cur.quintals += p.quintals; cur.net += p.net; cur.paid += p.paid; cur.due += p.due;
    if (p.phone && !cur.phone) cur.phone = p.phone;
    if (fid && !cur.farmerId) cur.farmerId = fid;
    if (Date.parse(p.purchaseAt) > Date.parse(cur.lastAt)) cur.lastAt = p.purchaseAt;
    map.set(key, cur);
  }
  const q = S.query.toLowerCase();
  return [...map.values()].filter(f => !q || [f.farmerId, f.farmer, f.location, f.phone].join(' ').toLowerCase().includes(q))
    .sort((a, b) => b.due - a.due || b.net - a.net);
}
function farmersTable() {
  const rows = farmerLedgerRows();
  if (!rows.length) return empty(t('No farmers found'), t('Record a purchase to build your farmer ledger.'));
  return '<div class="table-wrap"><table class="responsive-table"><thead><tr><th>' + esc(t('Farmer')) + '</th><th>' + esc(t('Farmer ID')) + '</th><th>' + esc(t('Mobile number')) + '</th><th>' + esc(t('Purchases')) + '</th><th>' + esc(t('Quantity')) + '</th><th>' + esc(t('Net payable')) + '</th><th>' + esc(t('Paid')) + '</th><th>' + esc(t('Outstanding')) + '</th><th></th></tr></thead><tbody>' +
    rows.map(f => '<tr><td class="rt-primary"><div class="farmer-cell"><span class="initial">' + esc(initials(f.farmer)) +
      '</span><div><div class="cell-main">' + esc(f.farmer) + '</div><div class="cell-sub">' + esc(f.location) + '</div></div></div></td>' +
      '<td data-label="' + esc(t('Farmer ID')) + '">' + (f.farmerId ? '<span class="farmer-id-pill">' + esc(f.farmerId) + '</span>' : '—') + '</td>' +
      '<td data-label="' + esc(t('Mobile number')) + '">' + esc(f.phone || '—') + '</td><td data-label="' + esc(t('Purchases')) + '">' + count(f.count) + '</td><td data-label="' + esc(t('Quantity')) + '">' + esc(t('{n} qtl', { n: count(f.quintals) })) + '<div class="cell-sub">' + esc(t('{n} bags', { n: count(f.bags) })) + '</div></td>' +
      '<td class="cell-main" data-label="' + esc(t('Net payable')) + '">' + money(f.net) + '</td><td data-label="' + esc(t('Paid')) + '">' + money(f.paid) + '</td><td class="cell-main" data-label="' + esc(t('Outstanding')) + '">' +
      (f.due > 0 ? '<span class="badge partial">' + money(f.due) + '</span>' : '<span class="badge">' + esc(t('Settled')) + '</span>') +
      '</td><td class="rt-action"><button class="link-btn" data-action="view-farmer" data-value="' + esc(f.farmer) + '">' + esc(t('Ledger')) + ' ' + icon('chevron') + '</button></td></tr>').join('') +
    '</tbody></table></div>';
}
function farmersPage() {
  const rows = farmerLedgerRows();
  return head(t('Farmer ledger (Khata)'), t('Account balances and purchase history per farmer.'),
    '<div class="head-actions">' + btn(t('Export CSV'), 'export-farmers', 'download', 'secondary') + btn(t('New purchase'), 'new') + '</div>') +
    '<div class="stats">' +
    stat(t('Total farmers'), count(rows.length), t('Active suppliers'), 'users', 'green') +
    stat(t('With pending dues'), count(rows.filter(f => f.due > 0).length), t('Need settlement'), 'clock', 'rose') +
    stat(t('Total payable'), compact(sum(rows, 'net')), t('Across all purchases'), 'coins', 'blue') +
    stat(t('Total outstanding'), compact(sum(rows, 'due')), t('Remaining farmer balance'), 'wallet', 'gold') + '</div>' +
    '<div class="toolbar"><input class="search" id="search" placeholder="' + esc(t('Search farmer name, village or phone')) + '" value="' + esc(S.query) + '"></div>' +
    '<section class="panel" id="farmers-results">' + farmersTable() + '</section>';
}
function stockByVariety() {
  const map = new Map();
  for (const p of S.purchases) {
    const cur = map.get(p.variety) || { variety: p.variety, boughtKg: 0, boughtBags: 0, soldKg: 0, soldBags: 0 };
    cur.boughtKg += p.totalKg; cur.boughtBags += p.bags; map.set(p.variety, cur);
  }
  for (const s of S.sales) {
    const cur = map.get(s.variety) || { variety: s.variety, boughtKg: 0, boughtBags: 0, soldKg: 0, soldBags: 0 };
    cur.soldKg += s.totalKg; cur.soldBags += s.bags; map.set(s.variety, cur);
  }
  return [...map.values()].map(x => ({ ...x, stockKg: x.boughtKg - x.soldKg, stockBags: x.boughtBags - x.soldBags }));
}
function saleBadge(s) {
  const cls = s.status === 'Overpaid' ? 'overdue' : s.status === 'Partially Received' ? 'partial' : s.status === 'Pending' ? 'unpaid' : '';
  return '<span class="badge ' + cls + '">' + esc(t(s.status)) + '</span>';
}
function saleMatchQuery(s, q) {
  if (!q) return true;
  const parts = [
    s.buyer, s.location, s.phone, s.vehicle, s.variety, s.notes, '#' + s.id,
    ...(s.dispatches || []).flatMap(d => [d.vehicleNumber, d.dropLocation, d.driverMobile1, d.driverMobile2, d.paymentReceivedBy, d.notes])
  ];
  return parts.join(' ').toLowerCase().includes(q);
}
function dispatchSummaryItemHtml(saleId, d) {
  const isPaid = d.paymentStatus === 'PAID';
  return '<div class="dispatch-list-item">' +
    '<div class="dispatch-list-top"><div><b>' + esc(t('Dispatch #{id}', { id: d.seq })) + ' · ' + esc(d.vehicleNumber) + '</b>' +
      '<div class="small muted">' + esc(d.dropLocation) + ' · ' + esc(formatDateTime24(d.dispatchedAt)) + '</div></div>' +
      '<span class="badge ' + (isPaid ? 'approved' : 'pending') + '">' + esc(d.paymentStatus) + '</span></div>' +
    '<div class="dispatch-meta small">' +
      '<span><b>' + esc(t('Driver')) + ':</b> ' + esc(d.driverMobile1) + (d.driverMobile2 ? ', ' + esc(d.driverMobile2) : '') + '</span>' +
      '<span><b>' + esc(t('Qty')) + ':</b> ' + count(d.bags) + ' ' + esc(t('bags')) + ' · ' + count(d.weightKg) + ' kg</span>' +
      '<span><b>' + esc(t('Travel exp.')) + ':</b> ' + money(d.travelExpenses) + '</span>' +
      '<span><b>' + esc(t('Value')) + ':</b> ' + money(d.dispatchValue) + '</span>' +
      '<span><b>' + esc(t('Method')) + ':</b> ' + esc(t(d.paymentMethod)) + '</span>' +
      (d.paymentReceivedBy ? '<span><b>' + esc(t('Received by')) + ':</b> ' + esc(d.paymentReceivedBy) + '</span>' : '') +
    '</div>' +
    (d.notes ? '<div class="small muted" style="margin-top:4px">' + esc(d.notes) + '</div>' : '') +
    '<div class="dispatch-item-actions">' +
      '<button type="button" class="link-btn" data-action="print-disp-receipt" data-id="' + saleId + '" data-disp-id="' + d.id + '">' + esc(t('Print')) + '</button>' +
      ' · <button type="button" class="link-btn" data-action="edit-dispatch" data-id="' + saleId + '" data-disp-id="' + d.id + '">' + esc(t('Edit')) + '</button>' +
      (!isPaid ? ' · <button type="button" class="link-btn" style="color:var(--rose)" data-action="delete-dispatch" data-id="' + saleId + '" data-disp-id="' + d.id + '">' + esc(t('Delete')) + '</button>' : '') +
    '</div></div>';
}
function filteredSalesRows() {
  const q = String(S.query || '').toLowerCase();
  const st = S.status && S.status !== 'All statuses' ? S.status : '';
  return S.sales.filter(s => {
    if (!saleMatchQuery(s, q)) return false;
    if (st && s.status !== st) return false;
    const dKey = dayKey(new Date(s.saleAt));
    if (S.from && dKey < S.from) return false;
    if (S.to && dKey > S.to) return false;
    return true;
  }).sort((a, b) => Date.parse(b.saleAt) - Date.parse(a.saleAt));
}
function saleCard(s) {
  const disps = s.dispatches || [];
  return '<article class="purchase-card"><div class="card-top"><div><div class="eyebrow">' + esc(t('Buyer #{id}', { id: s.id })) + (s.phone ? ' · ' + esc(s.phone) : '') + (s.vehicle ? ' · ' + esc(s.vehicle) : '') + '</div><h3>' +
    esc(s.buyer) + '</h3><div class="muted small">' + esc(s.location || t('Buyer record')) + ' · ' + esc(timeText(s.saleAt)) + '</div></div>' + saleBadge(s) +
    '</div><div class="detail-grid"><div><small>' + esc(t('No. of Bags')) + '</small><b>' + esc(t('{bags} bags + {extra} kg', { bags: count(s.bags), extra: count(s.extraKg) })) + '</b></div>' +
    '<div><small>' + esc(t('Variety')) + '</small><b>' + esc(s.variety) + '</b></div><div><small>' + esc(t('Selling Price')) + '</small><b>' + money(s.price * 100) +
    '</b></div><div><small>' + esc(t('Sale value')) + '</small><b>' + money(s.gross) + '</b><div class="cell-sub">' + esc(t('Net receivable')) + ': <b>' + money(s.net) + '</b></div></div><div><small>' + esc(t('Transport Charges/Expenses')) + '</small><b>' +
    money(s.expenses) + '</b></div><div><small>' + esc(t('Recorded by')) + '</small><b>' + esc(s.employee || '—') + '</b></div></div>' +
    '<div class="balance-box"><span class="muted small">' + esc(t('Pending receivable')) + '</span><b>' + money(s.due) + '</b></div>' +
    (s.notes ? '<p class="small muted" style="margin-top:8px">' + esc(s.notes) + '</p>' : '') +
    (disps.length ? '<div class="dispatch-list"><div class="eyebrow" style="margin-bottom:6px">' + esc(t('Dispatch Details')) + ' (' + disps.length + ')</div>' +
      disps.map(d => dispatchSummaryItemHtml(s.id, d)).join('') + '</div>' : '') +
    '<div class="card-actions">' + btn(t('Create Dispatch'), 'add-dispatch', 'truck', 'primary', 'data-id="' + s.id + '"') +
    btn(t('Record Receipt'), 'sale-payment', 'wallet', 'secondary', 'data-id="' + s.id + '"') +
    btn(t('Receipt'), 'sale-receipt', 'printer', 'secondary', 'data-id="' + s.id + '"') +
    btn(t('Edit Details'), 'edit-sale', 'edit', 'secondary', 'data-id="' + s.id + '"') +
    btn(t('Edits'), 'sale-audit', 'history', 'ghost', 'data-id="' + s.id + '"') +
    btn(t('Delete'), 'delete-sale', 'trash', 'ghost danger-link', 'data-id="' + s.id + '"') + '</div></article>';
}
function saleListRow(s) {
  const dispCount = s.dispatches?.length || 0;
  return '<tr>' +
    '<td class="cell-main">#' + s.id + '<div class="cell-sub">' + esc(timeText(s.saleAt)) + '</div></td>' +
    '<td class="rt-primary"><div class="cell-main">' + esc(s.buyer) + '</div><div class="cell-sub">' + esc(s.location || '—') + (s.phone ? ' · ' + esc(s.phone) : '') + (dispCount ? ' · ' + dispCount + ' ' + esc(t('Dispatches')) : '') + '</div></td>' +
    '<td data-label="' + esc(t('Variety')) + '"><div>' + esc(s.variety) + '</div><div class="cell-sub">' + esc(t('{bags} bags + {extra} kg', { bags: count(s.bags), extra: count(s.extraKg) })) + '</div></td>' +
    '<td data-label="' + esc(t('Selling Price')) + '">' + money(s.price * 100) + '</td>' +
    '<td data-label="' + esc(t('Sale value')) + '"><div class="cell-main">' + money(s.gross) + '</div><div class="cell-sub">' + esc(t('Net receivable')) + ': <b>' + money(s.net) + '</b></div></td>' +
    '<td data-label="' + esc(t('Received')) + ' / ' + esc(t('Pending')) + '"><div>' + money(s.received) + '</div><div class="cell-sub">' + esc(t('Pending')) + ': <b>' + money(s.overpaid || s.due) + '</b></div></td>' +
    '<td data-label="' + esc(t('Status')) + '">' + saleBadge(s) + '</td>' +
    '<td class="rt-action"><div class="row-actions">' +
      '<button type="button" class="primary" data-action="add-dispatch" data-id="' + s.id + '">' + esc(t('Create Dispatch')) + '</button>' +
      '<button type="button" class="secondary" data-action="sale-payment" data-id="' + s.id + '">' + esc(t('Record Receipt')) + '</button>' +
      '<button type="button" class="secondary" data-action="sale-receipt" data-id="' + s.id + '">' + esc(t('Receipt')) + '</button>' +
      '<button type="button" class="secondary" data-action="edit-sale" data-id="' + s.id + '">' + esc(t('Edit')) + '</button>' +
      '<button type="button" class="ghost" data-action="sale-audit" data-id="' + s.id + '">' + esc(t('Edits')) + '</button>' +
      '<button type="button" class="ghost danger-link" data-action="delete-sale" data-id="' + s.id + '">' + esc(t('Delete')) + '</button>' +
    '</div></td>' +
  '</tr>';
}
function saleCardResults() {
  const rows = filteredSalesRows();
  if (!rows.length) {
    return '<div class="panel">' + empty(S.sales.length ? t('No matching buyers') : t('No buyers added yet'), S.sales.length ? t('Try changing your filters.') : t('Click Add Buyer to record a sale and optionally add dispatch details.')) + '</div>';
  }
  if (S.salesView === 'list') {
    return '<section class="panel"><div class="table-wrap"><table class="responsive-table sale-list-table"><thead><tr>' +
      '<th>' + esc(t('Buyer #')) + '</th><th>' + esc(t('Buyer')) + '</th><th>' + esc(t('Variety')) + ' / ' + esc(t('Quantity')) + '</th>' +
      '<th>' + esc(t('Selling Price')) + '</th><th>' + esc(t('Sale value')) + '</th><th>' + esc(t('Received')) + ' / ' + esc(t('Pending')) + '</th>' +
      '<th>' + esc(t('Status')) + '</th><th>' + esc(t('Actions')) + '</th>' +
    '</tr></thead><tbody>' + rows.map(saleListRow).join('') + '</tbody></table></div></section>';
  }
  const cols = S.salesGridCols === 3 ? 3 : 2;
  return '<div class="cards cols-' + cols + '">' + rows.map(saleCard).join('') + '</div>';
}
function salesStatusOptions() {
  return ['All statuses', 'Pending', 'Partially Received', 'Received', 'Overpaid'].map(x => '<option value="' + esc(x) + '" ' + (S.status === x ? 'selected' : '') + '>' + esc(t(x)) + '</option>').join('');
}
function salesPage() {
  const stock = stockByVariety();
  const totalStockKg = stock.reduce((a, x) => a + x.stockKg, 0);
  const totalSalesNet = sum(S.sales, 'net'), totalReceivable = sum(S.sales, 'due');
  const avgBuy = sum(S.purchases, 'quintals') ? sum(S.purchases, 'net') / sum(S.purchases, 'quintals') : 0;
  const estMargin = Math.round(totalSalesNet - sum(S.sales, 'quintals') * avgBuy);
  const viewControls = '<div class="view-controls">' +
    '<div class="segments" role="group" aria-label="' + esc(t('View mode')) + '">' +
      '<button type="button" data-action="set-sales-view" data-value="grid" class="' + (S.salesView === 'grid' ? 'selected' : '') + '">' + esc(t('Grid View')) + '</button>' +
      '<button type="button" data-action="set-sales-view" data-value="list" class="' + (S.salesView === 'list' ? 'selected' : '') + '">' + esc(t('List View')) + '</button>' +
    '</div>' +
    (S.salesView === 'grid'
      ? '<div class="segments" role="group" aria-label="' + esc(t('Cards per row')) + '">' +
          '<button type="button" data-action="set-sales-grid-cols" data-value="2" class="' + (S.salesGridCols === 2 ? 'selected' : '') + '">' + esc(t('2 / row')) + '</button>' +
          '<button type="button" data-action="set-sales-grid-cols" data-value="3" class="' + (S.salesGridCols === 3 ? 'selected' : '') + '">' + esc(t('3 / row')) + '</button>' +
        '</div>'
      : '') +
  '</div>';
  return head(t('Sales & stock'), t('Track rice mill buyers, dispatches, godown stock and receivables.'),
    '<div class="head-actions">' + btn(t('Export CSV'), 'export-sales', 'download', 'secondary') + btn(t('Add Buyer'), 'new-sale', 'plus') + '</div>') +
    '<div class="stats">' +
    stat(t('Stock on hand'), t('{n} qtl', { n: count(totalStockKg / 100) }), t('{n} bags in godown', { n: count(stock.reduce((a, x) => a + x.stockBags, 0)) }), 'grain', 'green') +
    stat(t('Total dispatches'), compact(totalSalesNet), t('{n} buyers · {d} dispatches', { n: S.sales.length, d: S.sales.reduce((a, s) => a + (s.dispatches?.length || 0), 0) }), 'truck', 'blue') +
    stat(t('Mill receivables'), compact(totalReceivable), t('{n} pending bills', { n: S.sales.filter(s => s.due > 0).length }), 'wallet', 'rose') +
    stat(t('Est. trading margin'), compact(estMargin), t('Net sales vs avg buy cost'), 'coins', 'gold') + '</div>' +
    '<section class="panel" style="margin-bottom:18px"><div class="panel-head" style="padding-bottom:12px"><h2>' + esc(t('Stock by variety')) + '</h2></div>' +
    '<div class="table-wrap"><table class="responsive-table"><thead><tr><th>' + esc(t('Variety')) + '</th><th>' + esc(t('Purchased')) + '</th><th>' + esc(t('Dispatched')) + '</th><th>' + esc(t('In stock')) + '</th></tr></thead><tbody>' +
    (stock.map(x => '<tr><td class="cell-main rt-primary">' + esc(x.variety) + '</td><td data-label="' + esc(t('Purchased')) + '">' + esc(t('{qtl} qtl ({bags} bags)', { qtl: count(x.boughtKg / 100), bags: count(x.boughtBags) })) + '</td><td data-label="' + esc(t('Dispatched')) + '">' +
      esc(t('{qtl} qtl ({bags} bags)', { qtl: count(x.soldKg / 100), bags: count(x.soldBags) })) + '</td><td class="cell-main" data-label="' + esc(t('In stock')) + '">' + esc(t('{qtl} qtl ({bags} bags)', { qtl: count(x.stockKg / 100), bags: count(x.stockBags) })) + '</td></tr>').join('') ||
      '<tr><td colspan="4" class="muted">' + esc(t('No stock records yet.')) + '</td></tr>') + '</tbody></table></div></section>' +
    '<div class="toolbar"><input class="search" id="search" placeholder="' + esc(t('Search buyer, vehicle number, driver mobile or variety')) + '" value="' + esc(S.query) +
    '"><select id="status-filter" aria-label="' + esc(t('Payment status')) + '">' + salesStatusOptions() + '</select>' +
    '<input type="date" id="filter-from" aria-label="' + esc(t('From date')) + '" value="' + esc(S.from) + '">' +
    '<input type="date" id="filter-to" aria-label="' + esc(t('To date')) + '" value="' + esc(S.to) + '">' +
    btn(t('Clear'), 'clear-filters', '', 'ghost') + viewControls + '</div>' +
    '<div id="sales-results">' + saleCardResults() + '</div>';
}
function selectFilter(id, label, values, current) {
  return '<select id="' + id + '" aria-label="' + esc(label) + '"><option value="">' + esc(label) + '</option>' +
    [...new Set(values)].sort().map(v => '<option value="' + esc(v) + '" ' + (v === current ? 'selected' : '') + '>' + esc(v) + '</option>').join('') + '</select>';
}
function analyticsRows() { return filteredRows(); }
function analyticsResult() {
  const rows = analyticsRows(), gross = sum(rows, 'gross'), q = sum(rows, 'quintals');
  const groups = (key) => {
    const map = new Map();
    rows.forEach(p => map.set(p[key], (map.get(p[key]) || 0) + p.gross));
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  };
  const groupPanel = (title, key) => '<section class="panel"><div class="panel-head"><h2>' + esc(title) + '</h2></div><div class="panel-body">' +
    (groups(key).map(([n, v]) => '<div class="calc-row"><span>' + esc(n) + '</span><b>' + money(v) + '</b></div>').join('') || empty(t('No data'), t('Adjust the filters.'))) +
    '</div></section>';
  return '<div class="stats">' + stat(t('Gross Purchase Value (GPV)'), compact(gross), t('{n} purchases', { n: rows.length }), 'coins', 'green') +
    stat(t('Paddy purchased'), t('{n} qtl', { n: count(q) }), t('{n} kg', { n: count(sum(rows, 'totalKg')) }), 'grain', 'blue') +
    stat(t('Average price'), money(q ? Math.round(gross / q) : 0), t('Per quintal, weighted'), 'chart', 'gold') +
    stat(t('Outstanding'), compact(sum(rows, 'due')), t('{amount} market fees', { amount: money(sum(rows, 'fees')) }), 'wallet', 'rose') + '</div>' +
    '<div class="panels">' + groupPanel(t('By variety'), 'variety') + groupPanel(t('By employee'), 'employee') + '</div>' +
    '<section class="panel"><div class="panel-head" style="padding-bottom:15px"><h2>' + esc(t('Purchase summary')) + '</h2></div>' +
    '<div class="panel-body"><div class="calc-row"><span>' + esc(t('Farmers')) + '</span><b>' + new Set(rows.map(p => p.farmer + '|' + p.location)).size +
    '</b></div><div class="calc-row"><span>' + esc(t('Bags')) + '</span><b>' + count(sum(rows, 'bags')) + '</b></div>' +
    '<div class="calc-row"><span>' + esc(t('Net payable')) + '</span><b>' + money(sum(rows, 'net')) + '</b></div>' +
    '<div class="calc-row"><span>' + esc(t('Paid')) + '</span><b>' + money(sum(rows, 'paid')) + '</b></div></div></section>';
}
function analyticsPage() {
  return head(t('Analytics'), t('Explore purchase and payment performance across date ranges.')) +
    '<div class="panel form-panel" style="max-width:none;margin-bottom:16px"><div class="toolbar" style="margin-bottom:10px">' +
    '<button class="secondary" data-action="range" data-value="today">' + esc(t('Today')) + '</button>' +
    '<button class="secondary" data-action="range" data-value="week">' + esc(t('This week')) + '</button>' +
    '<button class="secondary" data-action="range" data-value="month">' + esc(t('This month')) + '</button>' +
    '<input type="month" id="filter-month" aria-label="' + esc(t('Select month')) + '">' +
    '<input type="number" id="filter-year" class="year-input" placeholder="' + esc(t('Year')) + '" min="2000" max="2100" aria-label="' + esc(t('Select year')) + '">' +
    btn(t('Apply year'), 'apply-year', '', 'ghost') + '</div><div class="toolbar" style="margin:0">' +
    '<input type="date" id="filter-from" aria-label="' + esc(t('Start date')) + '" value="' + esc(S.from) + '">' +
    '<input type="date" id="filter-to" aria-label="' + esc(t('End date')) + '" value="' + esc(S.to) + '">' +
    selectFilter('filter-farmer', t('All farmers'), S.purchases.map(p => p.farmer), S.farmer) +
    selectFilter('filter-location', t('All locations'), S.purchases.map(p => p.location), S.location) +
    selectFilter('filter-employee', t('All employees'), S.purchases.map(p => p.employee), S.employee) +
    selectFilter('filter-variety', t('All varieties'), S.purchases.map(p => p.variety), S.variety) +
    '<select id="status-filter" aria-label="' + esc(t('Payment status')) + '">' + statusOptions() + '</select>' +
    btn(t('Clear'), 'clear-filters', '', 'ghost') + '</div></div><div id="analytics-results">' + analyticsResult() + '</div>';
}
function field(label, name, value = '', type = 'text', attrs = '') {
  const req = /\brequired\b/i.test(attrs) ? '<span class="req" aria-hidden="true">*</span>' : '';
  return '<div class="field"><label for="f-' + name + '">' + esc(label) + req + '</label><input id="f-' + name + '" name="' + name +
    '" type="' + type + '" value="' + esc(value) + '" ' + attrs + '></div>';
}
function selectField(label, name, values, current, translateOptions = false, opts = {}) {
  const req = opts.required ? '<span class="req" aria-hidden="true">*</span>' : '';
  const placeholderOpt = opts.placeholder
    ? '<option value="" disabled' + (!current ? ' selected' : '') + '>' + esc(opts.placeholder) + '</option>'
    : '';
  return '<div class="field"><label for="f-' + name + '">' + esc(label) + req + '</label><select id="f-' + name + '" name="' + name + '"' + (opts.required ? ' required' : '') + '>' +
    placeholderOpt +
    values.map(v => '<option value="' + esc(v) + '" ' + (v === current ? 'selected' : '') + '>' + esc(translateOptions ? t(v) : v) + '</option>').join('') + '</select></div>';
}
function modal(title, content, wide = false, extraClass = '') {
  if (dialog.classList) {
    dialog.classList.toggle('wide', !!wide);
    dialog.classList.toggle('purchase-modal', extraClass === 'purchase-modal');
  }
  modalContent.innerHTML = '<div class="modal-head"><h2>' + esc(title) + '</h2><button class="icon-btn" data-action="close" aria-label="' + esc(t('Close')) + '">' +
    icon('close') + '</button></div>' + content;
  if (!dialog.open) dialog.showModal();
}
function formEnd(label) {
  return '<div class="form-error" role="alert"></div><div class="form-actions"><button type="button" class="ghost" data-action="close">' + esc(t('Cancel')) + '</button>' +
    '<button type="submit" class="primary">' + esc(label) + '</button></div></form>';
}
function activeOperators() {
  const list = (S.team || []).filter(u => u.active);
  if (list.length) return list;
  return S.user ? [{ id: S.user.id, name: S.user.name, role: S.user.role, hasPin: Boolean(S.company?.hasSettingsPin && S.user.role === 'owner') }] : [];
}
function operatorPopupFormHtml({ id = 'modal-op-form', title = '', showClear = false } = {}) {
  const list = activeOperators();
  const curId = S.operator?.id || '';
  const opts = '<option value="" disabled' + (!curId ? ' selected' : '') + '>' + esc(t('Select employee')) + '</option>' +
    list.map(u => {
      const tag = u.role === 'owner' ? ' (' + t('Owner') + ')' : u.role === 'co_owner' ? ' (' + t('Co-owner') + ')' : (!u.hasPin && u.id !== S.user?.id ? ' (' + t('Not set') + ')' : '');
      return '<option value="' + u.id + '" data-has-pin="' + (u.hasPin ? '1' : '0') + '"' + (u.id === curId ? ' selected' : '') + '>' + esc(u.name + tag) + '</option>';
    }).join('');
  return '<div class="op-popover-head"><b>' + esc(title || t('Handled by & PIN')) + '</b>' +
    '<button type="button" class="icon-btn" style="width:28px;height:28px" data-action="close-op-popup" aria-label="' + esc(t('Close')) + '">' + icon('close') + '</button></div>' +
    '<form id="' + id + '" class="op-popup-form">' +
      '<div class="field"><label for="' + id + '-actedBy">' + esc(t('Handled by')) + '<span class="req" aria-hidden="true">*</span></label>' +
      '<select id="' + id + '-actedBy" name="actedBy" required>' + opts + '</select></div>' +
      '<div class="field"><label for="' + id + '-actorPin">' + esc(t('Employee PIN')) + '<span class="req op-pin-req" aria-hidden="true">*</span></label>' +
      '<input id="' + id + '-actorPin" name="actorPin" type="password" inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" autocomplete="off" class="pin-input op-pin" placeholder="••••"></div>' +
      '<div class="op-lock-hint" style="display:none"></div>' +
      '<div class="form-error" role="alert"></div>' +
      '<div class="op-popup-actions">' +
        (showClear ? '<button type="button" class="ghost" data-action="clear-operator">' + esc(t('Clear')) + '</button>' : '') +
        '<button type="button" class="ghost" data-action="close-op-popup">' + esc(t('Cancel')) + '</button>' +
        '<button type="submit" class="primary">' + esc(t('Verify')) + '</button>' +
      '</div>' +
    '</form>';
}
function syncPopupPinInput(form) {
  if (!form || !form.elements || !form.elements.actedBy || !form.elements.actorPin) return;
  const id = Number(form.elements.actedBy.value);
  const member = id ? activeOperators().find(x => x.id === id) : null;
  const hasSelected = Boolean(member);
  const needsPin = hasSelected && (Boolean(member.hasPin) || member.id !== S.user?.id);
  const missingPin = hasSelected && !member.hasPin && member.id !== S.user?.id;
  const pinInput = form.elements.actorPin;
  pinInput.disabled = !hasSelected || !needsPin || missingPin;
  pinInput.required = needsPin && !missingPin;
  pinInput.placeholder = missingPin ? t('Not set') : (hasSelected && !needsPin ? t('No PIN required') : '••••');
  const reqEl = form.querySelector ? form.querySelector('.op-pin-req') : null;
  if (reqEl) reqEl.style.display = (!hasSelected || needsPin) ? 'inline' : 'none';
  const hintEl = form.querySelector ? form.querySelector('.op-lock-hint') : null;
  if (hintEl) {
    if (missingPin) {
      hintEl.style.display = 'block';
      hintEl.classList?.add('err');
      hintEl.textContent = t('No PIN set for this employee. Set it in Settings → Team members.');
    } else {
      hintEl.style.display = 'none';
      hintEl.classList?.remove('err');
    }
  }
}
function closeOperatorPopup() {
  if (opModalHost) {
    opModalHost.innerHTML = '';
    opModalHost.classList?.remove('open');
  }
  S.opPopoverOpen = false;
  const pop = document.querySelector('#op-popover');
  if (pop) pop.remove();
  opPopupCallback = null;
  opPopupCancel = null;
}
function openOperatorPopup({ title = '', forcePrompt = false, onVerified = null, onCancel = null } = {}) {
  if (!forcePrompt && S.operator) {
    if (onVerified) onVerified(S.operator);
    return;
  }
  opPopupCallback = onVerified;
  opPopupCancel = onCancel;
  if (dialog.open && opModalHost) {
    opModalHost.innerHTML = '<div class="op-modal-scrim"><div class="op-popup-card">' +
      operatorPopupFormHtml({ id: 'modal-op-form', title: title || t('Verify Handled By to continue'), showClear: false }) +
      '</div></div>';
    opModalHost.classList?.add('open');
    const form = opModalHost.querySelector ? opModalHost.querySelector('#modal-op-form') : null;
    syncPopupPinInput(form);
    if (form?.elements?.actedBy?.value && form.elements.actorPin && !form.elements.actorPin.disabled) form.elements.actorPin.focus();
    else if (form?.elements?.actedBy?.focus) form.elements.actedBy.focus();
    return;
  }
  S.opPopoverOpen = true;
  render();
  const form = document.querySelector('#topbar-op-form');
  syncPopupPinInput(form);
  if (form?.elements?.actedBy?.value && form.elements.actorPin && !form.elements.actorPin.disabled) form.elements.actorPin.focus();
  else if (form?.elements?.actedBy?.focus) form.elements.actedBy.focus();
}
function syncPurchaseLock(form) {
  if (!form || !form.elements) return;
  const opLocked = !S.operator;
  for (const el of Array.from(form.elements)) {
    if (el.getAttribute && ['close', 'modal-op-login'].includes(el.getAttribute('data-action'))) { el.disabled = false; continue; }
    el.disabled = opLocked;
  }
  form.classList?.toggle('form-locked', opLocked);
  const badgeBtn = form.querySelector ? form.querySelector('.purchase-op-pill') : null;
  if (badgeBtn) {
    badgeBtn.disabled = false;
    badgeBtn.classList?.toggle('verified', Boolean(S.operator));
    badgeBtn.innerHTML = S.operator
      ? '<span class="op-dot" aria-hidden="true"></span><span>' + esc(S.operator.name) + '</span>'
      : icon('users') + '<span>' + esc(t('Handled by (Login)')) + '</span>';
  }
  const banner = form.querySelector ? form.querySelector('.op-unlock-banner') : null;
  if (banner) banner.style.display = opLocked ? 'flex' : 'none';
  if (!opLocked) updateCalc();
}
function installmentCardHtml(idx, data = {}) {
  const rawStatus = String(data.status ?? '').trim().toUpperCase();
  const status = rawStatus === 'PAID' ? 'PAID' : rawStatus === 'DUE' ? 'DUE' : '';
  const isPaid = status === 'PAID', isDue = status === 'DUE';
  const method = data.method || '';
  const ccPct = data.ccPercent ?? (S.company?.settings?.cashPercent ?? 1);
  const ccChecked = Boolean(data.ccApplicable);
  const dt = data.scheduledAt ? new Date(data.scheduledAt) : new Date();
  const dmy = data.dmy || formatDateDMY(dt);
  const ymd = dmyToYmd(dmy) || localInput(dt).slice(0, 10);
  const hm = data.hm || formatTime24(dt);
  const methods = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Other'];
  const dtLabelText = isPaid ? 'Paid On Date & Time' : isDue ? 'Due Date & Time' : 'Date & Time';
  const cardCls = isPaid ? 'inst-paid' : isDue ? 'inst-due' : 'inst-unset';
  const pillCls = isPaid ? '' : isDue ? 'partial' : 'unpaid';
  const pillText = status || t('Select status');
  return '<div class="inst-card ' + cardCls + '" data-inst-card>' +
    '<div class="inst-card-head">' +
      '<div class="inst-card-title"><span class="inst-title">' + esc(t('Installment #{n}', { n: idx })) + '</span>' +
      '<span class="badge inst-status-pill ' + pillCls + '">' + esc(status ? t(status) : pillText) + '</span></div>' +
      '<div class="inst-card-right"><span class="inst-mini-calc small muted"></span>' +
      '<button type="button" class="icon-btn inst-remove" data-action="remove-installment" aria-label="' + esc(t('Remove')) + '">' + icon('close') + '</button></div>' +
    '</div>' +
    '<div class="inst-grid">' +
      '<div class="field"><label>' + esc(t('Amount (₹)')) + '<span class="req" aria-hidden="true">*</span></label>' +
      '<input type="number" class="inst-amount" value="' + esc(data.amount ?? '') + '" min="0.01" step="0.01" placeholder="0.00" required></div>' +
      '<div class="field"><label>' + esc(t('Payment method')) + '<span class="req" aria-hidden="true">*</span></label>' +
      '<select class="inst-method" required><option value="" disabled' + (!method ? ' selected' : '') + '>' + esc(t('Select')) + '</option>' +
      methods.map(m => '<option value="' + esc(m) + '"' + (m === method ? ' selected' : '') + '>' + esc(t(m)) + '</option>').join('') + '</select></div>' +
      '<div class="field"><label>' + esc(t('Payment status')) + '<span class="req" aria-hidden="true">*</span></label>' +
      '<input type="hidden" class="inst-status" value="' + status + '">' +
      '<div class="status-toggle">' +
        '<button type="button" data-inst-status="PAID" class="' + (isPaid ? 'active-paid' : '') + '">' + esc(t('PAID')) + '</button>' +
        '<button type="button" data-inst-status="DUE" class="' + (isDue ? 'active-due' : '') + '">' + esc(t('DUE')) + '</button>' +
      '</div></div>' +
      '<div class="field inst-dt-field"><label class="inst-dt-label">' + esc(t(dtLabelText)) + '<span class="req" aria-hidden="true">*</span></label>' +
      '<div class="dt-combined">' +
        '<div class="dt-input-wrap"><input type="text" class="inst-date" value="' + esc(dmy) + '" placeholder="DD/MM/YYYY" maxlength="10" inputmode="numeric" required>' +
        '<input type="date" class="inst-date-picker" value="' + esc(ymd) + '" tabindex="-1" aria-label="' + esc(t('Pick date')) + '"></div>' +
        '<span class="dt-sep" aria-hidden="true">|</span>' +
        '<input type="text" class="inst-time" value="' + esc(hm) + '" placeholder="HH:MM" maxlength="5" inputmode="numeric" aria-label="' + esc(t('Time (HH:MM)')) + '" required>' +
      '</div></div>' +
      '<div class="field"><label>' + esc(t('CC')) + '</label>' +
      '<div class="inst-cc-box">' +
        '<label class="checkline inst-cc-label"><input type="checkbox" class="inst-cc" data-user-cc="' + (ccChecked ? '1' : '0') + '"' + (ccChecked ? ' checked' : '') + '><span>' + esc(t('CC')) + '</span></label>' +
        '<div class="fee-inline"><input type="number" class="inst-cc-pct" value="' + esc(ccPct) + '" min="0" max="100" step="0.01"><span class="fee-unit">%</span></div>' +
      '</div><div class="inst-cc-note small muted"></div></div>' +
    '</div>' +
  '</div>';
}
function syncInstallmentsUI(form) {
  if (!form || !form.querySelectorAll) return { totalInstGross: 0, totalInstNet: 0, instCC: 0, paidNet: 0, paidGross: 0, paidCC: 0, dueNet: 0, count: 0 };
  const opLocked = !S.operator && Boolean(form.id === 'purchase-form');
  const ccOnGpv = Boolean(form.elements.ccOnGpv?.checked);
  const cards = [...form.querySelectorAll('[data-inst-card]')];
  const emptyEl = form.querySelector ? form.querySelector('#inst-empty') : null;
  if (emptyEl) emptyEl.style.display = cards.length ? 'none' : 'block';
  let totalInstGross = 0, totalInstNet = 0, instCC = 0, paidNet = 0, paidGross = 0, paidCC = 0, dueNet = 0;
  cards.forEach((card, i) => {
    const titleEl = card.querySelector('.inst-title');
    if (titleEl) titleEl.textContent = t('Installment #{n}', { n: i + 1 });
    const rawStatus = (card.querySelector('.inst-status')?.value || '').trim().toUpperCase();
    const isPaid = rawStatus === 'PAID', isDue = rawStatus === 'DUE';
    card.classList?.toggle('inst-paid', isPaid);
    card.classList?.toggle('inst-due', isDue);
    card.classList?.toggle('inst-unset', !isPaid && !isDue);
    const pill = card.querySelector('.inst-status-pill');
    if (pill) {
      pill.textContent = rawStatus ? t(rawStatus) : t('Select status');
      pill.classList?.toggle('partial', isDue);
      pill.classList?.toggle('unpaid', !isPaid && !isDue);
    }
    card.querySelectorAll('[data-inst-status]').forEach(b => {
      const sv = b.getAttribute('data-inst-status');
      b.classList?.toggle('active-paid', sv === 'PAID' && isPaid);
      b.classList?.toggle('active-due', sv === 'DUE' && isDue);
      b.disabled = opLocked;
    });
    const rmBtn = card.querySelector('.inst-remove');
    if (rmBtn) rmBtn.disabled = opLocked;
    const dtLabel = card.querySelector('.inst-dt-label');
    if (dtLabel) {
      const lbl = isPaid ? 'Paid On Date & Time' : isDue ? 'Due Date & Time' : 'Date & Time';
      dtLabel.innerHTML = esc(t(lbl)) + '<span class="req" aria-hidden="true">*</span>';
    }
    const ccBox = card.querySelector('.inst-cc');
    const ccPctEl = card.querySelector('.inst-cc-pct');
    const ccNote = card.querySelector('.inst-cc-note');
    if (ccBox && ccPctEl) {
      if (ccOnGpv) {
        ccBox.checked = false;
        ccBox.disabled = true;
        ccPctEl.disabled = true;
        if (ccNote) ccNote.textContent = t('Disabled (CC on GPV)');
      } else {
        if (ccBox.disabled && ccBox.dataset.userCc === '1') ccBox.checked = true;
        ccBox.disabled = opLocked;
        ccPctEl.disabled = opLocked || !ccBox.checked;
        if (ccNote) ccNote.textContent = '';
      }
    }
    const amtPaise = Math.round((+card.querySelector('.inst-amount')?.value || 0) * 100);
    const pct = Number(ccPctEl?.value ?? 1);
    const applyCc = !ccOnGpv && Boolean(ccBox?.checked);
    const ccAmt = applyCc ? Math.round(amtPaise * pct / 100) : 0;
    const netAmt = amtPaise - ccAmt;
    totalInstGross += amtPaise;
    totalInstNet += netAmt;
    instCC += ccAmt;
    if (isPaid) { paidNet += netAmt; paidGross += amtPaise; paidCC += ccAmt; }
    else if (isDue) dueNet += netAmt;
    const mini = card.querySelector('.inst-mini-calc');
    if (mini) {
      mini.textContent = amtPaise > 0
        ? (ccAmt > 0 ? t('CC') + ': −' + money(ccAmt) + ' · ' : '') + t('Net') + ': ' + money(netAmt)
        : '';
    }
  });
  return { totalInstGross, totalInstNet, instCC, paidNet, paidGross, paidCC, dueNet, count: cards.length };
}
function readInstallmentsFromForm(form) {
  const cards = form.querySelectorAll ? [...form.querySelectorAll('[data-inst-card]')] : [];
  return cards.map((card, i) => {
    const seq = i + 1;
    const amount = Number(card.querySelector('.inst-amount')?.value);
    if (!Number.isFinite(amount) || amount <= 0) throw Error(t('Installment #{n}', { n: seq }) + ': ' + t('Amount (₹)'));
    const method = card.querySelector('.inst-method')?.value || '';
    if (!method) throw Error(t('Installment #{n}', { n: seq }) + ': ' + t('Select Payment Method.'));
    const status = (card.querySelector('.inst-status')?.value || '').trim().toUpperCase();
    if (status !== 'PAID' && status !== 'DUE') throw Error(t('Installment #{n}', { n: seq }) + ': ' + t('Select Payment Status (PAID or DUE).'));
    const dmy = card.querySelector('.inst-date')?.value || '';
    const hm = card.querySelector('.inst-time')?.value || '';
    const dtLbl = status === 'PAID' ? t('Paid On Date & Time') : t('Due Date & Time');
    const scheduledAt = parseDMYTimeToIso(dmy, hm, t('Installment #{n}', { n: seq }) + ' ' + dtLbl);
    const ccOnGpv = Boolean(form.elements.ccOnGpv?.checked);
    const ccApplicable = !ccOnGpv && Boolean(card.querySelector('.inst-cc')?.checked);
    const ccPercent = Number(card.querySelector('.inst-cc-pct')?.value ?? 1);
    return { amount, method, status, scheduledAt, ccApplicable, ccPercent };
  });
}
function purchaseForm(p) {
  const s = S.company.settings, d = p || {
    farmer: '', location: '', phone: '', farmerEmail: '', notes: '', price: '', bags: '', bagWeight: s.bagWeight, extraKg: 0,
    variety: '', feesApplicable: true, marketFeeRate: s.marketFee ?? 23, ccOnGpv: false, cashPercent: s.cashPercent ?? 1,
    purchaseAt: new Date()
  };
  const marketFeeRate = d.marketFeeRate ?? (s.marketFee ?? 23);
  const ccOnGpv = p ? Boolean(d.ccOnGpv ?? d.cashApplicable) : false;
  const cashPercent = d.cashPercent ?? (s.cashPercent ?? 1);
  const mfRuleNote = s.extraKgFeeEnabled
    ? t('Extra kg ≥ {n} kg counts as +1 fee bag.', { n: count(s.extraKgThreshold ?? 15) })
    : t('Per-bag fees exclude extra kg.');
  const editInstSummary = p && Array.isArray(p.installments) && p.installments.length
    ? '<div class="form-section"><div class="inst-section-head"><h3>' + esc(t('Installments')) + '</h3><span class="muted small">' + esc(t('Manage installments in Update Payment.')) + '</span></div>' +
      commitChips(p) + '</div>'
    : '';
  const initFarmerId = d.farmerId || farmerIdFromPhone(d.phone || '');
  modal(t(p ? 'Edit purchase details' : 'New purchase'),
    '<form id="purchase-form" data-id="' + (p?.id || '') + '"><div class="purchase-layout"><div class="purchase-main">' +
    '<div class="form-section"><div class="fee-head"><h3>' + esc(t('Farmer details')) + '</h3><span id="farmer-id-preview" class="farmer-id-pill" style="display:' + (initFarmerId ? 'inline-flex' : 'none') + '">' + esc(t('Farmer ID')) + ': ' + esc(initFarmerId) + '</span></div><div class="form-grid cols-4">' +
    field(t('Farmer name'), 'farmer', d.farmer, 'text', 'required list="farmer-list" maxlength="160" placeholder="' + esc(t('Enter name')) + '"') +
    field(t('Location'), 'location', d.location, 'text', 'required list="location-list" maxlength="160" placeholder="' + esc(t('Village / town')) + '"') +
    field(t('Mobile number'), 'phone', d.phone || '', 'tel', 'required maxlength="20" inputmode="tel" pattern="[0-9+\\-\\s]{10,20}" placeholder="' + esc(t('10-digit mobile number')) + '"') +
    field(t('Remarks'), 'notes', d.notes || '', 'text', 'maxlength="500" placeholder="' + esc(t('Optional')) + '"') +
    '</div><datalist id="farmer-list">' + [...new Set(S.purchases.map(x => x.farmer))].map(v => '<option value="' + esc(v) + '">').join('') +
    '</datalist><datalist id="location-list">' + [...new Set(S.purchases.map(x => x.location))].map(v => '<option value="' + esc(v) + '">').join('') +
    '</datalist></div><div class="form-section"><h3>' + esc(t('Purchase details')) + '</h3><div class="form-grid cols-3">' +
    selectField(t('Paddy variety'), 'variety', [...new Set([...s.varieties, ...(d.variety ? [d.variety] : [])])], d.variety, false, { placeholder: t('Select'), required: true }) +
    field(t('Purchase date & time'), 'purchaseAt', localInput(d.purchaseAt), 'datetime-local', 'required') +
    field(t('Weight / bag (kg)'), 'bagWeight', d.bagWeight, 'number', 'required min="0.01" step="0.01"') +
    field(t('Price / quintal (₹)'), 'price', d.price, 'number', 'required min="0.01" step="0.01" placeholder="0.00"') +
    field(t('No. of bags'), 'bags', d.bags, 'number', 'required min="0" step="1" placeholder="0"') +
    field(t('Extra kgs'), 'extraKg', d.extraKg, 'number', 'min="0" step="0.001" placeholder="0"') +
    '</div></div><div class="form-section"><div class="fee-head"><h3>' + esc(t('Deductions')) + '</h3><span class="muted small">' + esc(mfRuleNote) + '</span></div>' +
    '<div class="fee-boxes deductions-row">' +
      '<div class="fee-box"><label class="checkline"><input type="checkbox" name="feesApplicable" ' + (d.feesApplicable ? 'checked' : '') + '><span>' + esc(t('Market fees')) + '</span></label>' +
      '<div id="mf-field" class="fee-inline"><input id="f-marketFeeRate" name="marketFeeRate" type="number" value="' + esc(marketFeeRate) + '" min="0" step="0.01" required aria-label="' + esc(t('MF per bag (₹)')) + '"><span class="fee-unit">₹/bag</span></div></div>' +
      '<div class="fee-box"><label class="checkline"><input type="checkbox" name="ccOnGpv" ' + (ccOnGpv ? 'checked' : '') + '><span>' + esc(t('CC on GPV')) + '</span></label>' +
      '<div id="cc-gpv-field" class="fee-inline"><input id="f-cashPercent" name="cashPercent" type="number" value="' + esc(cashPercent) + '" min="0" max="100" step="0.01" required aria-label="' + esc(t('CC (%)')) + '"><span class="fee-unit">%</span></div></div>' +
    '</div><div id="cc-mode-hint" class="cc-mode-hint small" style="margin-top:7px;display:inline-block"></div></div>' +
    (!p ? '<div class="form-section"><div class="inst-section-head"><h3>' + esc(t('Installments')) + '</h3>' +
      '<button type="button" class="secondary inst-add-btn" data-action="add-installment">' + icon('plus') + esc(t('Create Installment')) + '</button></div>' +
      '<p id="inst-farmer-hint" class="inst-farmer-hint small" style="display:none">' + esc(t('Fill all required Farmer details and Purchase details before creating installments.')) + '</p>' +
      '<p id="inst-empty" class="small muted" style="margin:6px 0 0">' + esc(t('No installments added yet. Click + Create Installment to record Paid or Due payments.')) + '</p>' +
      '<div id="installments-list" class="inst-list"></div></div>' : editInstSummary) +
    '</div><div class="purchase-side">' +
      '<div class="billing-head" style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap"><h3>' + esc(t('Purchase billing')) + '</h3>' +
        '<button type="button" class="op-trigger-btn purchase-op-pill' + (S.operator ? ' verified' : '') + '" data-action="modal-op-login">' +
          (S.operator ? '<span class="op-dot" aria-hidden="true"></span><span>' + esc(S.operator.name) + '</span>' : icon('users') + '<span>' + esc(t('Handled by (Login)')) + '</span>') +
        '</button></div>' +
      '<button type="button" class="op-unlock-banner" data-action="modal-op-login" style="display:' + (S.operator ? 'none' : 'flex') + '"><span>' + esc(t('Verify Handled By & PIN to unlock')) + '</span><span>→</span></button>' +
      '<div id="live-calc" class="calc"></div>' +
    '<div class="form-error" role="alert"></div><div class="form-actions"><button type="button" class="ghost" data-action="close">' + esc(t('Cancel')) + '</button>' +
    '<button type="submit" class="primary">' + esc(t(p ? 'Save changes' : 'Save purchase')) + '</button></div></div></div></form>', true, 'purchase-modal');
  updateCalc();
  syncPurchaseLock(document.querySelector('#purchase-form'));
  if (!S.operator && dialog.open) {
    openOperatorPopup({
      title: t('Handled by & PIN'),
      forcePrompt: true,
      onVerified: () => syncPurchaseLock(document.querySelector('#purchase-form'))
    });
  }
}
function formValues(form) { return Object.fromEntries(new FormData(form)); }
function updateCalc() {
  const f = document.querySelector('#purchase-form'); if (!f) return;
  const mfEnabled = f.elements.feesApplicable.checked;
  const ccOnGpv = Boolean(f.elements.ccOnGpv?.checked);
  const opLocked = !S.operator;
  const mfField = document.querySelector('#mf-field');
  if (mfField) mfField.style.display = mfEnabled ? 'inline-flex' : 'none';
  if (f.elements.marketFeeRate) f.elements.marketFeeRate.disabled = opLocked || !mfEnabled;
  if (f.elements.cashPercent) f.elements.cashPercent.disabled = opLocked;
  const hint = document.querySelector('#cc-mode-hint');
  if (hint) {
    hint.textContent = ccOnGpv
      ? t('CC applies on full GPV. Individual installment CC is disabled.')
      : t('Individual CC applies per installment.');
    hint.classList?.toggle('active', ccOnGpv);
  }
  const prereqsReady = installmentPrerequisitesMet(f);
  const addBtn = f.querySelector ? f.querySelector('[data-action="add-installment"]') : null;
  if (addBtn) addBtn.disabled = opLocked || !prereqsReady;
  const farmerHint = f.querySelector ? f.querySelector('#inst-farmer-hint') : null;
  if (farmerHint) farmerHint.style.display = (!opLocked && !prereqsReady) ? 'block' : 'none';
  const instStats = syncInstallmentsUI(f);
  const editId = Number(f.dataset?.id || 0);
  const editPurchase = editId ? S.purchases.find(x => x.id === editId) : null;
  const { bags, extraKg, extraFeeBag, feeBags, kg, gross, marketFee, gpvCash } = purchaseCalcBalancePaise(f);
  const existingPaidCC = (!ccOnGpv && editPurchase && Array.isArray(editPurchase.installments))
    ? editPurchase.installments.reduce((s, x) => s + Number(x.ccAmount || 0), 0)
    : 0;
  const totalCC = ccOnGpv ? gpvCash : (editPurchase ? existingPaidCC : instStats.instCC);
  const net = gross - marketFee - totalCC;
  const paidNet = editPurchase ? Number(editPurchase.paid || 0) : instStats.paidNet;
  const dueNet = editPurchase ? Math.max(0, net - paidNet) : Math.max(0, net - paidNet);
  const ccLabel = ccOnGpv
    ? t('CC') + ' (GPV ' + count(f.elements.cashPercent?.value || 0) + '%)'
    : t('CC') + ' (' + t('Installments') + ')';
  const mfLabel = mfEnabled && feeBags > 0
    ? t('Total market fees (MF)') + ' (' + count(feeBags) + ' ' + t('bags') + ')'
    : t('Total market fees (MF)');
  let rowsHtml = '<div class="calc-row"><span>' + esc(t('Actual bags')) + '</span><b>' + esc(count(bags)) + '</b></div>' +
    '<div class="calc-row"><span>' + esc(t('Extra kg')) + '</span><b>' + esc(t('{n} kg', { n: count(extraKg) })) + '</b></div>' +
    (mfEnabled && extraFeeBag > 0 ? '<div class="calc-row calc-info"><span>' + esc(t('Additional fee bag')) + '</span><b>' + esc(t('+1 ({n} fee bags)', { n: count(feeBags) })) + '</b></div>' : '') +
    '<div class="calc-row"><span>' + esc(t('Total weight')) + '</span><b>' + esc(t('{n} kg', { n: count(kg) })) + ' · ' +
    esc(t('{n} qtl', { n: count(kg / 100) })) + '</b></div>' +
    '<div class="calc-row gpv-row"><span>' + esc(t('Gross Purchase Value (GPV)')) + '</span><b>' + money(gross) + '</b></div>' +
    '<div class="calc-row"><span>' + esc(mfLabel) + '</span><b>' + money(marketFee) + '</b></div>' +
    '<div class="calc-row"><span>' + esc(ccLabel) + '</span><b>' + money(totalCC) + '</b></div>' +
    '<div class="calc-row total"><span>' + esc(t('Net payable')) + '</span><b>' + money(net) + '</b></div>' +
    '<div class="calc-row"><span>' + esc(t('Total paid')) + '</span><b>' + money(paidNet) + '</b></div>';
  if (!editPurchase && instStats.dueNet > 0) {
    rowsHtml += '<div class="calc-row"><span>' + esc(t('Scheduled due')) + '</span><b>' + money(instStats.dueNet) + '</b></div>';
  }
  rowsHtml += '<div class="calc-row"><span>' + esc(t('Outstanding due')) + '</span><b>' + money(dueNet) + '</b></div>';
  if (!editPurchase) {
    const unallocated = Math.max(0, net - instStats.totalInstNet);
    if (instStats.count > 0 && instStats.totalInstGross > gross) {
      rowsHtml += '<div class="calc-row calc-warn"><span>' + esc(t('Exceeds GPV')) + '</span><b>' + money(instStats.totalInstGross - gross) + '</b></div>';
    } else if (instStats.count > 0 && instStats.totalInstNet > net) {
      rowsHtml += '<div class="calc-row calc-warn"><span>' + esc(t('Exceeds Net payable')) + '</span><b>' + money(instStats.totalInstNet - net) + '</b></div>';
    }
    rowsHtml += '<div class="calc-row ' + (unallocated === 0 && gross > 0 ? 'calc-info' : 'calc-muted') + '"><span>' + esc(t('Unallocated')) + '</span><b>' + money(unallocated) + '</b></div>';
  }
  const calcEl = document.querySelector('#live-calc');
  if (calcEl) calcEl.innerHTML = rowsHtml;
}
function syncSingleInstallmentForm(form) {
  if (!form || !form.elements) return;
  const p = S.purchases.find(x => x.id === Number(form.dataset?.id));
  if (!p) return;
  const statusEl = form.elements.status;
  const rawStatus = statusEl ? String(statusEl.value || '').trim().toUpperCase() : 'PAID';
  const isPaid = rawStatus === 'PAID', isDue = rawStatus === 'DUE';
  const dtLabel = form.querySelector ? form.querySelector('.inst-dt-label') : null;
  if (dtLabel) dtLabel.innerHTML = esc(t(isPaid ? 'Paid On Date & Time' : isDue ? 'Due Date & Time' : 'Date & Time')) + '<span class="req" aria-hidden="true">*</span>';
  if (form.querySelectorAll) {
    form.querySelectorAll('[data-single-status]').forEach(b => {
      const sv = b.getAttribute('data-single-status');
      b.classList?.toggle('active-paid', sv === 'PAID' && isPaid);
      b.classList?.toggle('active-due', sv === 'DUE' && isDue);
    });
  }
  const ccBox = form.elements.ccApplicable;
  const ccPctEl = form.elements.ccPercent;
  const ccNote = form.querySelector ? form.querySelector('.inst-cc-note') : null;
  if (ccBox && ccPctEl) {
    if (p.ccOnGpv) {
      ccBox.checked = false; ccBox.disabled = true; ccPctEl.disabled = true;
      if (ccNote) ccNote.textContent = t('Disabled (CC on GPV)');
    } else {
      ccBox.disabled = false;
      ccPctEl.disabled = !ccBox.checked;
      if (ccNote) ccNote.textContent = '';
    }
  }
  const preview = form.querySelector ? form.querySelector('.inst-single-preview') : null;
  if (preview) {
    const amt = Math.round((+form.elements.amount?.value || 0) * 100);
    const ccAmt = (!p.ccOnGpv && ccBox?.checked) ? Math.round(amt * Number(ccPctEl?.value || 0) / 100) : 0;
    const netAmt = amt - ccAmt;
    const instId = Number(form.dataset?.instId || 0);
    const insts = Array.isArray(p.installments) ? p.installments : [];
    const otherInsts = instId ? insts.filter(x => x.id !== instId) : insts;
    const standalone = (p.payments || []).filter(x => !x.installmentId);
    const mf = Number(p.marketFee ?? ((p.daduvai || 0) + (p.labour || 0)));
    const totalCc = p.ccOnGpv
      ? Number(p.cash || 0)
      : (otherInsts.reduce((s, x) => s + Number(x.ccAmount || 0), 0) + standalone.reduce((s, x) => s + Number(x.ccAmount || 0), 0) + ccAmt);
    const projectedNet = Number(p.gross || 0) - mf - totalCc;
    const otherNet = otherInsts.reduce((s, x) => s + Number(x.netAmount || 0), 0) + standalone.reduce((s, x) => s + Number(x.amount || 0), 0);
    const unallocated = projectedNet - (otherNet + netAmt);
    preview.innerHTML = amt > 0
      ? esc(t('CC') + ': ' + money(ccAmt) + ' · ' + t('Net') + ': ' + money(netAmt) + ' · ' + t(unallocated < 0 ? 'Exceeds Net payable' : 'Unallocated') + ': ') +
        '<b style="color:' + (unallocated < 0 ? 'var(--red)' : unallocated > 0 ? '#80571c' : '#2f5c2c') + '">' + money(Math.abs(unallocated)) + '</b>'
      : '';
  }
}
function singleInstallmentFields(p, opts = {}) {
  const isPayOnly = Boolean(opts.payOnly);
  const rawStatus = String(opts.status ?? '').trim().toUpperCase();
  const status = isPayOnly ? 'PAID' : (rawStatus === 'PAID' ? 'PAID' : rawStatus === 'DUE' ? 'DUE' : '');
  const isPaid = status === 'PAID', isDue = status === 'DUE';
  const dt = opts.scheduledAt ? new Date(opts.scheduledAt) : new Date();
  const dmy = formatDateDMY(dt), ymd = localInput(dt).slice(0, 10), hm = formatTime24(dt);
  const ccPct = opts.ccPercent ?? (p.cashPercent ?? 1);
  const ccChecked = !p.ccOnGpv && Boolean(opts.ccApplicable);
  const methods = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Other'];
  const curMethod = opts.method || '';
  const dtLbl = isPaid ? 'Paid On Date & Time' : isDue ? 'Due Date & Time' : 'Date & Time';
  return '<div class="inst-grid" style="margin-top:10px">' +
    '<div class="field"><label>' + esc(t('Amount (₹)')) + '<span class="req" aria-hidden="true">*</span></label>' +
    '<input type="number" name="amount" value="' + esc(opts.amount ?? '') + '" min="0.01" step="0.01" placeholder="0.00" required></div>' +
    '<div class="field"><label>' + esc(t('Payment method')) + '<span class="req" aria-hidden="true">*</span></label>' +
    '<select name="method" required><option value="" disabled' + (!curMethod ? ' selected' : '') + '>' + esc(t('Select')) + '</option>' +
    methods.map(m => '<option value="' + esc(m) + '"' + (m === curMethod ? ' selected' : '') + '>' + esc(t(m)) + '</option>').join('') + '</select></div>' +
    (isPayOnly
      ? '<input type="hidden" name="status" value="PAID">'
      : '<div class="field"><label>' + esc(t('Payment status')) + '<span class="req" aria-hidden="true">*</span></label><input type="hidden" name="status" value="' + status + '">' +
        '<div class="status-toggle">' +
        '<button type="button" data-single-status="PAID" class="' + (isPaid ? 'active-paid' : '') + '">' + esc(t('PAID')) + '</button>' +
        '<button type="button" data-single-status="DUE" class="' + (isDue ? 'active-due' : '') + '">' + esc(t('DUE')) + '</button></div></div>') +
    '<div class="field inst-dt-field"><label class="inst-dt-label">' + esc(t(dtLbl)) + '<span class="req" aria-hidden="true">*</span></label>' +
    '<div class="dt-combined">' +
      '<div class="dt-input-wrap"><input type="text" name="dateDmy" value="' + esc(dmy) + '" placeholder="DD/MM/YYYY" maxlength="10" inputmode="numeric" required>' +
      '<input type="date" class="inst-date-picker" value="' + esc(ymd) + '" tabindex="-1" aria-label="' + esc(t('Pick date')) + '"></div>' +
      '<span class="dt-sep" aria-hidden="true">|</span>' +
      '<input type="text" name="timeHm" value="' + esc(hm) + '" placeholder="HH:MM" maxlength="5" inputmode="numeric" aria-label="' + esc(t('Time (HH:MM)')) + '" required>' +
    '</div></div>' +
    '<div class="field"><label>' + esc(t('CC')) + '</label>' +
    '<div class="inst-cc-box"><label class="checkline inst-cc-label"><input type="checkbox" name="ccApplicable"' + (ccChecked ? ' checked' : '') + '><span>' + esc(t('CC')) + '</span></label>' +
    '<div class="fee-inline"><input type="number" name="ccPercent" value="' + esc(ccPct) + '" min="0" max="100" step="0.01"><span class="fee-unit">%</span></div></div>' +
    '<div class="inst-cc-note small muted"></div></div>' +
    '<div class="field full"><label>' + esc(t('Notes (optional)')) + '</label><input type="text" name="notes" value="' + esc(opts.notes || '') + '" maxlength="500"></div>' +
    '</div><div class="inst-single-preview small muted" style="margin-top:8px"></div>';
}
function purchaseUnallocatedPaise(p) {
  const insts = Array.isArray(p.installments) ? p.installments : [];
  const standalone = (p.payments || []).filter(x => !x.installmentId);
  const allocated = insts.reduce((s, i) => s + Number(i.netAmount || 0), 0) + standalone.reduce((s, x) => s + Number(x.amount || 0), 0);
  return Math.max(0, Number(p.net || 0) - allocated);
}
function paymentForm(p, activeInstAction = null) {
  const mfPaise = p.marketFee ?? ((p.daduvai || 0) + (p.labour || 0));
  const insts = Array.isArray(p.installments) ? p.installments : [];
  const unallocated = purchaseUnallocatedPaise(p);
  const instTableHtml = insts.length
    ? '<div class="table-wrap"><table class="responsive-table inst-table"><thead><tr>' +
        '<th>#</th><th>' + esc(t('Status')) + '</th><th>' + esc(t('Method')) + '</th><th>' + esc(t('Amount')) + '</th>' +
        '<th>' + esc(t('CC')) + '</th><th>' + esc(t('Net amount')) + '</th><th>' + esc(t('Date & Time')) + '</th><th>' + esc(t('Actions')) + '</th>' +
      '</tr></thead><tbody>' +
      insts.map(i => {
        const done = i.status === 'PAID';
        const late = !done && Date.parse(i.scheduledAt) < Date.now();
        const rowCls = done ? 'inst-row-paid' : late ? 'inst-row-overdue' : '';
        return '<tr class="' + rowCls + '">' +
          '<td class="cell-main rt-primary">#' + i.seq + '</td>' +
          '<td data-label="' + esc(t('Status')) + '"><span class="badge ' + (done ? '' : late ? 'overdue' : 'partial') + '">' + esc(t(done ? 'PAID' : late ? 'Overdue' : 'DUE')) + '</span></td>' +
          '<td data-label="' + esc(t('Method')) + '">' + esc(t(i.method)) + '</td>' +
          '<td class="cell-main" data-label="' + esc(t('Amount')) + '">' + money(i.amount) + '</td>' +
          '<td data-label="' + esc(t('CC')) + '">' + (i.ccApplicable ? '−' + money(i.ccAmount) + ' (' + count(i.ccPercent) + '%)' : esc(t('No CC'))) + '</td>' +
          '<td class="cell-main" data-label="' + esc(t('Net amount')) + '">' + money(i.netAmount) + '</td>' +
          '<td data-label="' + esc(t(done ? 'Paid On Date & Time' : 'Due Date & Time')) + '">' + esc(formatDateTime24(i.scheduledAt)) + '</td>' +
          '<td class="rt-action"><div class="row-actions">' +
            '<button type="button" class="secondary" data-action="open-edit-inst" data-id="' + p.id + '" data-inst-id="' + i.id + '">' + esc(t('Edit')) + '</button>' +
            '<button type="button" class="ghost" data-action="print-inst-receipt" data-id="' + p.id + '" data-inst-id="' + i.id + '">' + icon('printer') + esc(t('Print')) + '</button>' +
            (!done ? '<button type="button" class="primary" data-action="open-pay-inst" data-id="' + p.id + '" data-inst-id="' + i.id + '">' + esc(t('Mark as Paid')) + '</button>' +
              '<button type="button" class="ghost" data-action="open-del-inst" data-id="' + p.id + '" data-inst-id="' + i.id + '">' + esc(t('Delete')) + '</button>' : '') +
          '</div></td>' +
        '</tr>';
      }).join('') + '</tbody></table></div>'
    : '<p class="muted small">' + esc(t('No installments recorded yet.')) + '</p>';
  let actionPanelHtml = '';
  const actorBadge = S.modalActor ? '<span class="op-verified-badge"><span class="op-dot"></span>' + esc(S.modalActor.name) + '</span>' : '';
  if (activeInstAction?.type === 'add') {
    actionPanelHtml = '<div class="inst-action-panel"><form id="add-inst-form" data-id="' + p.id + '">' +
      '<div class="inst-action-head"><h4>' + esc(t('Add Installment')) + '</h4>' + actorBadge + '</div>' +
      singleInstallmentFields(p, { status: '', method: '', ccApplicable: false }) +
      '<div class="form-error" role="alert"></div><div class="form-actions"><button type="button" class="ghost" data-action="cancel-inst-action" data-id="' + p.id + '">' + esc(t('Cancel')) + '</button>' +
      '<button type="submit" class="primary">' + esc(t('Save installment')) + '</button></div></form></div>';
  } else if (activeInstAction?.type === 'edit') {
    const target = insts.find(x => x.id === activeInstAction.instId);
    if (target) {
      actionPanelHtml = '<div class="inst-action-panel"><form id="edit-inst-form" data-id="' + p.id + '" data-inst-id="' + target.id + '">' +
        '<div class="inst-action-head"><h4>' + esc(t('Edit Installment #{n}', { n: target.seq })) + '</h4>' + actorBadge + '</div>' +
        singleInstallmentFields(p, { amount: (target.amount / 100).toFixed(2), method: target.method, status: target.status, ccApplicable: target.ccApplicable, ccPercent: target.ccPercent, scheduledAt: target.scheduledAt, notes: target.notes }) +
        '<div class="form-error" role="alert"></div><div class="form-actions"><button type="button" class="ghost" data-action="cancel-inst-action" data-id="' + p.id + '">' + esc(t('Cancel')) + '</button>' +
        '<button type="submit" class="primary">' + esc(t('Save changes')) + '</button></div></form></div>';
    }
  } else if (activeInstAction?.type === 'pay') {
    const target = insts.find(x => x.id === activeInstAction.instId);
    if (target) {
      actionPanelHtml = '<div class="inst-action-panel"><form id="pay-inst-form" data-id="' + p.id + '" data-inst-id="' + target.id + '">' +
        '<div class="inst-action-head"><h4>' + esc(t('Mark Installment #{n} as Paid', { n: target.seq })) + '</h4>' + actorBadge + '</div>' +
        singleInstallmentFields(p, { payOnly: true, amount: (target.amount / 100).toFixed(2), method: target.method, ccApplicable: target.ccApplicable, ccPercent: target.ccPercent, scheduledAt: new Date(), notes: target.notes }) +
        '<div class="form-error" role="alert"></div><div class="form-actions"><button type="button" class="ghost" data-action="cancel-inst-action" data-id="' + p.id + '">' + esc(t('Cancel')) + '</button>' +
        '<button type="submit" class="primary">' + esc(t('Confirm payment')) + '</button></div></form></div>';
    }
  } else if (activeInstAction?.type === 'delete') {
    const target = insts.find(x => x.id === activeInstAction.instId);
    if (target) {
      actionPanelHtml = '<div class="inst-action-panel"><form id="delete-inst-form" data-id="' + p.id + '" data-inst-id="' + target.id + '">' +
        '<div class="inst-action-head"><h4>' + esc(t('Delete Installment #{n}', { n: target.seq })) + '</h4>' + actorBadge + '</div>' +
        '<p class="muted small">' + esc(money(target.amount) + ' · ' + t(target.method) + ' · ' + formatDateTime24(target.scheduledAt)) + '</p>' +
        '<div class="form-error" role="alert"></div><div class="form-actions"><button type="button" class="ghost" data-action="cancel-inst-action" data-id="' + p.id + '">' + esc(t('Cancel')) + '</button>' +
        '<button type="submit" class="danger">' + esc(t('Delete')) + '</button></div></form></div>';
    }
  }
  const ccModeLabel = p.ccOnGpv ? t('CC') + ' (GPV ' + count(p.cashPercent ?? 1) + '%)' : t('CC') + ' (' + t('Installments') + ')';
  modal(t('Update payment'),
    '<p class="muted">' + esc(t('Purchase #{id}', { id: p.id })) + ' · ' + esc(p.farmer) + ' ' + farmerIdBadge(p) + '</p>' +
    '<div class="calc">' +
      '<div class="calc-row gpv-row"><span>' + esc(t('Gross Purchase Value (GPV)')) + '</span><b>' + money(p.gross) + '</b></div>' +
      '<div class="calc-row"><span>' + esc(t('Market fees (MF)')) + '</span><b>' + money(mfPaise) + '</b></div>' +
      '<div class="calc-row"><span>' + esc(ccModeLabel) + '</span><b>' + money(p.cash) + '</b></div>' +
      '<div class="calc-row total"><span>' + esc(t('Net payable')) + '</span><b>' + money(p.net) + '</b></div>' +
      '<div class="calc-row"><span>' + esc(t('Total paid')) + '</span><b>' + money(p.paid) + '</b></div>' +
      '<div class="calc-row"><span>' + esc(t('Outstanding due')) + '</span><b>' + money(p.due) + '</b></div>' +
      '<div class="calc-row ' + (unallocated > 0 ? 'calc-info' : 'calc-muted') + '"><span>' + esc(t('Unallocated')) + '</span><b>' + money(unallocated) + '</b></div>' +
    '</div>' +
    '<div class="form-section"><div class="inst-section-head"><h3>' + esc(t('Installments')) + ' (' + insts.length + ')</h3>' +
      '<div class="head-actions">' +
      btn(t('Print Receipt'), 'receipt', 'printer', 'secondary', 'data-id="' + p.id + '"') +
      ((p.due > 0 || unallocated > 0) ? '<button type="button" class="primary inst-add-btn" data-action="open-add-inst" data-id="' + p.id + '">' + icon('plus') + esc(t('Add Installment')) + '</button>' : '') +
      '</div></div>' + instTableHtml + actionPanelHtml + '</div>' +
    '<div class="form-section"><h3>' + esc(t('Payment history')) + '</h3>' + (p.payments.length ? p.payments.map(x =>
      '<div class="history-item"><b>' + money(x.amount) + '</b> · ' + esc(t(x.method)) +
      (x.ccAmount > 0 ? ' <span class="small muted">(' + esc(t('Gross')) + ': ' + money(x.grossAmount) + ', ' + esc(t('CC')) + ': −' + money(x.ccAmount) + ')</span>' : '') +
      '<div class="muted small">' + esc(formatDateTime24(x.paid_at)) + ' · ' + esc(x.userName) + (x.notes ? ' · ' + esc(x.notes) : '') + '</div></div>').join('') :
      '<p class="muted small">' + esc(t('No payments recorded.')) + '</p>') + '</div>', true);
  const activeForm = document.querySelector('#add-inst-form') || document.querySelector('#edit-inst-form') || document.querySelector('#pay-inst-form');
  if (activeForm) syncSingleInstallmentForm(activeForm);
}
const fieldNames = {
  farmer: 'Farmer name', location: 'Farmer location', phone: 'Phone', notes: 'Remarks', price: 'Price per quintal', bags: 'Bags', bagWeight: 'Weight per bag',
  extraKg: 'Extra kg', variety: 'Variety', feesApplicable: 'Market fees applicable', marketFeeRate: 'MF per bag', extraFeeBag: 'Additional fee bag', feeBags: 'Fee-counted bags', marketFee: 'Total market fees', ccOnGpv: 'CC on GPV', cashApplicable: 'CC applicable',
  cashPercent: 'CC %', purchaseAt: 'Purchase date',
  instAmount: 'Installment amount', instMethod: 'Payment method', instStatus: 'Payment status',
  instScheduledAt: 'Date & Time', instCcApplicable: 'CC', instCcPercent: 'CC %', instCcAmount: 'CC amount', instNetAmount: 'Net amount', instNotes: 'Notes',
  buyer: 'Buyer Name', transport: 'Transport Charges/Expenses', saleAt: 'Date & Time',
  vehicleNumber: 'Vehicle Number', dropLocation: 'Drop Location', driverMobile1: 'Mobile 1 (Required)', driverMobile2: 'Mobile 2 (Optional)',
  weightKg: 'Weight', travelExpenses: 'Travel Expenses for this Dispatch', dispatchValue: 'Value of the Dispatch', dispatchedAt: 'Date & Time',
  paymentMethod: 'Payment Method', paymentStatus: 'Payment Status', paymentReceivedBy: 'Payment Received By'
};
function changeValue(key, v) {
  if (v === null || v === undefined || v === '') return '—';
  if (key === 'purchaseAt' || key === 'dueAt' || key === 'saleAt') return timeText(v);
  if (key === 'instScheduledAt' || key === 'dispatchedAt') return formatDateTime24(v);
  if (['price', 'marketFeeRate', 'transport'].includes(key)) return money(Number(v) * 100);
  if (['marketFee', 'instAmount', 'instCcAmount', 'instNetAmount', 'travelExpenses', 'dispatchValue'].includes(key)) return money(Number(v));
  if (typeof v === 'boolean') return t(v ? 'Yes' : 'No');
  return String(v);
}
async function auditForm(p) {
  const data = await api('purchases/' + p.id + '/audit');
  modal(t('Edit history · #{id}', { id: p.id }), data.audit.map(a => {
    const changes = Array.isArray(a.changes) ? a.changes : a.action === 'Updated commitment' ? [{ field: 'dueAt', old: a.changes.old, new: a.changes.new }] : [];
    return '<div class="history-item"><b>' + esc(t(a.action)) + '</b><div class="muted small">' + esc(a.userName) + ' · ' + esc(timeText(a.at)) + '</div>' +
      changes.map(c => '<div class="change"><b>' + esc(t(fieldNames[c.field] || (c.field === 'dueAt' ? 'Committed date' : c.field))) + '</b> · ' +
        esc(changeValue(c.field, c.old)) + ' → ' + esc(changeValue(c.field, c.new)) + '</div>').join('') +
      (a.action === 'Recorded payment' ? '<div class="change">' + money(a.changes.amount) + ' · ' + esc(t(a.changes.method)) + '</div>' : '') + '</div>';
  }).join('') || empty(t('No history'), t('No changes have been recorded.')));
}
function detailForm(p) {
  const mfPaise = p.marketFee ?? ((p.daduvai || 0) + (p.labour || 0));
  const fid = p.farmerId || farmerIdFromPhone(p.phone || '');
  const entries = [...(fid ? [[t('Farmer ID'), fid]] : []), [t('Farmer location'), p.location], ...(p.phone ? [[t('Mobile number'), p.phone]] : []), ...(p.farmerEmail ? [[t('Farmer email'), p.farmerEmail]] : []), [t('Purchase date'), timeText(p.purchaseAt)], [t('Variety'), p.variety],
  [t('Bags'), count(p.bags)], [t('Weight per bag'), t('{n} kg', { n: count(p.bagWeight) })], [t('Extra weight'), t('{n} kg', { n: count(p.extraKg) })],
  ...(p.feesApplicable && Number(p.extraFeeBag || 0) > 0 ? [[t('Fee-counted bags'), t('{n} (+1 extra)', { n: count(p.feeBags ?? (p.bags + 1)) })]] : []),
  [t('Total weight'), t('{n} kg', { n: count(p.totalKg) })], [t('Price / quintal'), money(p.price * 100)], [t('Gross Purchase Value (GPV)'), money(p.gross)],
  [t('Market fees (MF)'), money(mfPaise)], [t('CC'), money(p.cash)], [t('Net payable'), money(p.net)],
  [t('Paid'), money(p.paid)], [t('Outstanding'), money(p.due)], [t('Recorded by'), p.employee], ...(p.notes ? [[t('Remarks'), p.notes]] : [])];
  const instList = Array.isArray(p.installments) ? p.installments : [];
  modal(p.farmer + ' · #' + p.id, '<div class="detail-grid">' + entries.map(([k, v]) => '<div><small>' + esc(k) + '</small><b>' + esc(v) +
    '</b></div>').join('') + '</div>' + badge(p) +
    (instList.length ? '<div class="form-section"><h3>' + esc(t('Installments')) + '</h3>' + commitChips(p) + '</div>'
      : p.commitments?.length ? '<div class="form-section"><h3>' + esc(t('Committed settlements')) + '</h3>' + commitChips(p) + '</div>' : '') +
    '<div class="card-actions">' +
    btn(t('Update Payment'), 'payment', 'wallet', 'primary', 'data-id="' + p.id + '"') +
    btn(t('Receipt'), 'receipt', 'printer', 'secondary', 'data-id="' + p.id + '"') +
    btn(t('Edit Details'), 'edit', 'edit', 'secondary', 'data-id="' + p.id + '"') +
    btn(t('Edits'), 'audit', 'history', 'ghost', 'data-id="' + p.id + '"') + '</div>');
}
function receiptForm(p, selectedInstId = null) {
  const fid = p.farmerId || farmerIdFromPhone(p.phone || '');
  const instList = Array.isArray(p.installments) ? [...p.installments].sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt) || a.seq - b.seq) : [];
  const selectedInst = selectedInstId ? instList.find(x => x.id === Number(selectedInstId)) : null;
  const standalonePays = (Array.isArray(p.payments) ? p.payments : []).filter(x => !x.installmentId);
  const modeBar = instList.length
    ? '<div class="receipt-mode-bar no-print">' +
        '<button type="button" class="' + (!selectedInst ? 'primary' : 'secondary') + '" data-action="receipt" data-id="' + p.id + '">' + esc(t('Full Purchase Receipt')) + '</button>' +
        instList.map(i => '<button type="button" class="' + (selectedInst && selectedInst.id === i.id ? 'primary' : 'secondary') + '" data-action="print-inst-receipt" data-id="' + p.id + '" data-inst-id="' + i.id + '">' + esc(t('Installment #{n}', { n: i.seq })) + '</button>').join('') +
      '</div>'
    : '';
  let upToInsts = instList;
  let upToStandalone = standalonePays;
  let paidSummaryLabel = t('Total paid');
  let dueSummaryLabel = t('Outstanding due');
  let paidSummaryAmount = Number(p.paid || 0);
  let dueSummaryAmount = Number(p.due || 0);
  let selectedInstBox = '';
  if (selectedInst) {
    const selMs = Date.parse(selectedInst.scheduledAt);
    upToInsts = instList.filter(i => {
      const iMs = Date.parse(i.scheduledAt);
      return iMs < selMs || (iMs === selMs && i.seq <= selectedInst.seq) || i.id === selectedInst.id;
    });
    upToStandalone = standalonePays.filter(x => Date.parse(x.paid_at) <= selMs);
    paidSummaryAmount = upToInsts.filter(i => i.status === 'PAID').reduce((s, i) => s + Number(i.netAmount || 0), 0) +
      upToStandalone.reduce((s, x) => s + Number(x.amount || 0), 0);
    dueSummaryAmount = Math.max(0, Number(p.net || 0) - paidSummaryAmount);
    paidSummaryLabel = t('Paid up to this date');
    dueSummaryLabel = t('Balance remaining as of this date');
    const cleanSelNote = stripCcText(selectedInst.notes || '');
    selectedInstBox = '<div class="inst-highlight-box">' +
      '<div class="eyebrow">' + esc(t('Installment #{n} Receipt', { n: selectedInst.seq })) + '</div>' +
      '<div class="detail-grid">' +
        '<div><small>' + esc(t('Installment #')) + '</small><b>#' + selectedInst.seq + '</b></div>' +
        '<div><small>' + esc(t('Payment status')) + '</small><b>' + esc(t(selectedInst.status)) + '</b></div>' +
        '<div><small>' + esc(t('Payment method')) + '</small><b>' + esc(t(selectedInst.method)) + '</b></div>' +
        '<div><small>' + esc(t(selectedInst.status === 'PAID' ? 'Paid On Date & Time' : 'Due Date & Time')) + '</small><b>' + esc(formatDateTime24(selectedInst.scheduledAt)) + '</b></div>' +
        '<div><small>' + esc(t('Amount')) + '</small><b>' + money(selectedInst.netAmount) + '</b></div>' +
        '<div><small>' + esc(t('Recorded by')) + '</small><b>' + esc(selectedInst.userName || p.employee || '—') + '</b></div>' +
        (cleanSelNote ? '<div><small>' + esc(t('Remarks')) + '</small><b>' + esc(cleanSelNote) + '</b></div>' : '') +
      '</div></div>';
  }
  const instTable = upToInsts.length
    ? '<div class="form-section"><h3>' + esc(t(selectedInst ? 'Installments & payments up to this date' : 'Installments')) + '</h3>' +
      '<div class="table-wrap"><table class="print-table"><thead><tr>' +
        '<th>#</th><th>' + esc(t('Status')) + '</th><th>' + esc(t('Method')) + '</th>' +
        '<th>' + esc(t('Date & Time')) + '</th><th>' + esc(t('Amount')) + '</th><th>' + esc(t('Recorded by')) + '</th><th>' + esc(t('Notes')) + '</th>' +
      '</tr></thead><tbody>' +
      upToInsts.map(i => '<tr><td>#' + i.seq + '</td><td>' + esc(t(i.status)) + '</td><td>' + esc(t(i.method)) + '</td><td>' + esc(formatDateTime24(i.scheduledAt)) + '</td><td>' + money(i.netAmount) + '</td><td>' + esc(i.userName || p.employee || '—') + '</td><td>' + esc(stripCcText(i.notes || '') || '—') + '</td></tr>').join('') +
      '</tbody></table></div></div>'
    : '';
  const standaloneTable = upToStandalone.length
    ? '<div class="form-section"><h3>' + esc(t('Payment history')) + '</h3>' +
      '<div class="table-wrap"><table class="print-table"><thead><tr>' +
        '<th>' + esc(t('Date & Time')) + '</th><th>' + esc(t('Method')) + '</th><th>' + esc(t('Amount')) + '</th><th>' + esc(t('Recorded by')) + '</th><th>' + esc(t('Notes')) + '</th>' +
      '</tr></thead><tbody>' +
      upToStandalone.map(x => '<tr><td>' + esc(formatDateTime24(x.paid_at)) + '</td><td>' + esc(t(x.method)) + '</td><td>' + money(x.amount) + '</td><td>' + esc(x.userName || '—') + '</td><td>' + esc(stripCcText(x.notes || '') || '—') + '</td></tr>').join('') +
      '</tbody></table></div></div>'
    : '';
  const cleanNotes = stripCcText(p.notes || '');
  const titleText = selectedInst ? t('Installment #{n} Receipt', { n: selectedInst.seq }) + ' · #' + p.id : t('Purchase slip · #{id}', { id: p.id });
  modal(titleText,
    modeBar +
    '<div class="receipt-sheet"><div class="receipt-head"><div><h3>' + esc(S.company.name) + '</h3><div class="small muted">' + esc(selectedInst ? t('Paddy Purchase #{id} · Installment #{n}', { id: p.id, n: selectedInst.seq }) : t('Paddy Purchase Slip #{id}', { id: p.id })) +
    '</div></div><div class="small muted" style="text-align:right"><div>' + esc(timeText(p.purchaseAt)) + '</div><div><b>' + esc(t(p.status)) + '</b></div></div></div>' +
    '<div class="detail-grid">' +
      (fid ? '<div><small>' + esc(t('Farmer ID')) + '</small><b>' + esc(fid) + '</b></div>' : '') +
      '<div><small>' + esc(t('Farmer')) + '</small><b>' + esc(p.farmer) + '</b></div>' +
      (p.phone ? '<div><small>' + esc(t('Mobile number')) + '</small><b>' + esc(p.phone) + '</b></div>' : '') +
      '<div><small>' + esc(t('Village / Location')) + '</small><b>' + esc(p.location) + '</b></div>' +
      '<div><small>' + esc(t('Variety')) + '</small><b>' + esc(p.variety) + '</b></div>' +
      '<div><small>' + esc(t('Bags')) + '</small><b>' + count(p.bags) + '</b></div>' +
      '<div><small>' + esc(t('Weight / bag (kg)')) + '</small><b>' + esc(t('{n} kg', { n: count(p.bagWeight) })) + '</b></div>' +
      '<div><small>' + esc(t('Extra kgs')) + '</small><b>' + esc(t('{n} kg', { n: count(p.extraKg) })) + '</b></div>' +
      '<div><small>' + esc(t('Total weight')) + '</small><b>' + esc(t('{n} kg', { n: count(p.totalKg) })) + ' (' + esc(t('{n} qtl', { n: count(p.quintals) })) + ')</b></div>' +
      '<div><small>' + esc(t('Rate / quintal')) + '</small><b>' + money(p.price * 100) + '</b></div>' +
      '<div><small>' + esc(t('Recorded by')) + '</small><b>' + esc(p.employee) + '</b></div>' +
      '<div><small>' + esc(t('Purchase date')) + '</small><b>' + esc(formatDateTime24(p.purchaseAt)) + '</b></div>' +
    '</div>' +
    '<div class="calc">' +
      '<div class="calc-row gpv-row"><span>' + esc(t('Gross Purchase Value (GPV)')) + '</span><b>' + money(p.gross) + '</b></div>' +
      '<div class="calc-row total"><span>' + esc(t('Net Payable Value')) + '</span><b>' + money(p.net) + '</b></div>' +
      '<div class="calc-row"><span>' + esc(paidSummaryLabel) + '</span><b>' + money(paidSummaryAmount) + '</b></div>' +
      '<div class="calc-row"><span>' + esc(dueSummaryLabel) + '</span><b>' + money(dueSummaryAmount) + '</b></div>' +
    '</div>' +
    selectedInstBox +
    instTable +
    standaloneTable +
    (cleanNotes ? '<p class="small muted" style="margin-top:8px">' + esc(t('Remarks')) + ': ' + esc(cleanNotes) + '</p>' : '') +
    '<div class="receipt-foot small muted"><span>' + esc(t('Recorded by: {name}', { name: p.employee })) + '</span><span>' + esc(t('Farmer signature: _______________')) + '</span></div></div>' +
    '<div class="form-actions no-print"><button type="button" class="ghost" data-action="close">' + esc(t('Close')) + '</button>' +
    btn(t('Print / Save PDF'), 'print-receipt', 'printer', 'primary') + '</div>', true);
}
function dispatchCardHtml(idx, d = {}) {
  const status = String(d.paymentStatus || 'DUE').toUpperCase() === 'PAID' ? 'PAID' : 'DUE';
  const method = d.paymentMethod || 'Bank Transfer';
  const methods = ['Bank Transfer', 'UPI', 'Cash', 'Cheque', 'Other'];
  const dtVal = d.dispatchedAt ? localInput(d.dispatchedAt) : localInput();
  const travVal = d.travelExpenses !== undefined && d.travelExpenses !== '' ? (Number(d.travelExpenses) / 100) : 0;
  const valVal = d.dispatchValue !== undefined && d.dispatchValue !== '' ? (Number(d.dispatchValue) / 100) : '';
  return '<div class="dispatch-card" data-disp-card="' + idx + '">' +
    '<div class="dispatch-card-head"><b>' + esc(t('Dispatch #{id}', { id: idx })) + '</b>' +
      '<button type="button" class="inst-remove" data-action="remove-dispatch" aria-label="' + esc(t('Remove dispatch')) + '">' + icon('close') + '</button></div>' +
    '<div class="form-grid cols-3">' +
      '<div class="field"><label>' + esc(t('Vehicle Number')) + '<span class="req">*</span></label><input class="disp-vehicle" type="text" required maxlength="60" value="' + esc(d.vehicleNumber || '') + '" placeholder="e.g. AP 37 TC 1234"></div>' +
      '<div class="field"><label>' + esc(t('Drop Location')) + '<span class="req">*</span></label><input class="disp-drop" type="text" required maxlength="160" value="' + esc(d.dropLocation || '') + '" placeholder="' + esc(t('Mill / destination')) + '"></div>' +
      '<div class="field"><label>' + esc(t('Date & Time')) + '<span class="req">*</span></label><input class="disp-date" type="datetime-local" required value="' + esc(dtVal) + '"></div>' +
    '</div>' +
    '<div class="driver-pair">' +
      '<div class="eyebrow" style="margin-bottom:6px">' + esc(t("Driver's Number")) + '</div>' +
      '<div class="form-grid">' +
        '<div class="field"><label>' + esc(t('Mobile 1 (Required)')) + '<span class="req">*</span></label><input class="disp-driver1" type="tel" required minlength="10" maxlength="30" inputmode="tel" value="' + esc(d.driverMobile1 || '') + '" placeholder="10-digit mobile"></div>' +
        '<div class="field"><label>' + esc(t('Mobile 2 (Optional)')) + '</label><input class="disp-driver2" type="tel" maxlength="30" inputmode="tel" value="' + esc(d.driverMobile2 || '') + '" placeholder="' + esc(t('Alternate mobile')) + '"></div>' +
      '</div>' +
    '</div>' +
    '<div class="form-grid cols-4">' +
      '<div class="field"><label>' + esc(t('No. of Bags')) + '<span class="req">*</span></label><input class="disp-bags" type="number" required min="0" step="1" value="' + esc(d.bags ?? '') + '"></div>' +
      '<div class="field"><label>' + esc(t('Weight')) + ' (kg)<span class="req">*</span></label><input class="disp-weight" type="number" required min="0.01" step="0.001" value="' + esc(d.weightKg ?? '') + '"' + (d.weightKg ? ' data-manual="1"' : '') + '></div>' +
      '<div class="field"><label>' + esc(t('Travel Expenses for this Dispatch')) + ' (₹)</label><input class="disp-travel" type="number" required min="0" step="0.01" value="' + esc(travVal) + '"></div>' +
      '<div class="field"><label>' + esc(t('Value of the Dispatch')) + ' (₹)<span class="req">*</span></label><input class="disp-value" type="number" required min="0" step="0.01" value="' + esc(valVal) + '"' + (d.dispatchValue !== undefined ? ' data-manual="1"' : '') + '></div>' +
    '</div>' +
    '<div class="form-grid cols-3">' +
      '<div class="field"><label>' + esc(t('Payment Method')) + '<span class="req">*</span></label><select class="disp-method" required>' +
        methods.map(m => '<option value="' + esc(m) + '"' + (m === method ? ' selected' : '') + '>' + esc(t(m)) + '</option>').join('') + '</select></div>' +
      '<div class="field"><label>' + esc(t('Payment Status')) + '<span class="req">*</span></label>' +
        '<input type="hidden" class="disp-status" value="' + status + '">' +
        '<div class="status-toggle">' +
          '<button type="button" data-disp-status="PAID" class="' + (status === 'PAID' ? 'selected paid' : '') + '">PAID</button>' +
          '<button type="button" data-disp-status="DUE" class="' + (status === 'DUE' ? 'selected due' : '') + '">DUE</button>' +
        '</div></div>' +
      '<div class="field"><label>' + esc(t('Payment Received By')) + '</label><input class="disp-received-by" type="text" maxlength="120" value="' + esc(d.paymentReceivedBy || '') + '" placeholder="' + esc(t('Name of person')) + '"></div>' +
    '</div>' +
    '<div class="field"><label>' + esc(t('Notes')) + '</label><input class="disp-notes" type="text" maxlength="500" value="' + esc(d.notes || '') + '" placeholder="' + esc(t('Optional dispatch notes')) + '"></div>' +
  '</div>';
}
function readDispatchCard(card) {
  return {
    vehicleNumber: card.querySelector('.disp-vehicle')?.value.trim() || '',
    dropLocation: card.querySelector('.disp-drop')?.value.trim() || '',
    driverMobile1: card.querySelector('.disp-driver1')?.value.trim() || '',
    driverMobile2: card.querySelector('.disp-driver2')?.value.trim() || '',
    bags: card.querySelector('.disp-bags')?.value || 0,
    weightKg: card.querySelector('.disp-weight')?.value || 0,
    travelExpenses: card.querySelector('.disp-travel')?.value || 0,
    dispatchValue: card.querySelector('.disp-value')?.value || 0,
    dispatchedAt: iso(card.querySelector('.disp-date')?.value || localInput()),
    notes: card.querySelector('.disp-notes')?.value.trim() || '',
    paymentMethod: card.querySelector('.disp-method')?.value || 'Bank Transfer',
    paymentStatus: (card.querySelector('.disp-status')?.value || 'DUE').toUpperCase(),
    paymentReceivedBy: card.querySelector('.disp-received-by')?.value.trim() || ''
  };
}
function dispatchForm(sale, disp = null) {
  const prefill = disp || { bags: '', weightKg: '', travelExpenses: 0, dispatchValue: '', paymentStatus: 'DUE', paymentMethod: 'Bank Transfer', dispatchedAt: new Date().toISOString() };
  modal(t(disp ? 'Edit Dispatch' : 'Create Dispatch') + ' · ' + sale.buyer,
    '<form id="dispatch-form" data-sale-id="' + sale.id + '" data-disp-id="' + (disp?.id || '') + '" data-bag-weight="' + (sale.bagWeight || S.company.settings.bagWeight || 65) + '" data-price="' + (sale.price || 0) + '">' +
    '<div class="form-section"><h3>' + esc(t('Dispatch Details')) + '</h3>' +
      dispatchCardHtml(disp ? disp.seq : ((sale.dispatches?.length || 0) + 1), prefill).replace(/<button type="button" class="inst-remove"[\s\S]*?<\/button>/, '') +
    '</div>' + formEnd(t(disp ? 'Update Dispatch' : 'Save Dispatch')), true);
}
function saleForm(s) {
  const cfg = S.company.settings, d = s || {
    buyer: '', location: '', phone: '', buyerEmail: '', vehicle: '', notes: '', price: '', bags: '', bagWeight: cfg.bagWeight, extraKg: 0,
    variety: cfg.varieties[0], transport: 0, saleAt: new Date()
  };
  modal(t(s ? 'Edit Buyer' : 'Add Buyer'),
    '<form id="sale-form" data-id="' + (s?.id || '') + '"><div class="purchase-layout"><div class="purchase-main">' +
    '<div class="form-section"><h3>' + esc(t('Buyer Details')) + '</h3><div class="form-grid cols-4">' +
    field(t('Buyer Name'), 'buyer', d.buyer, 'text', 'required list="buyer-list" maxlength="160"') +
    field(t('Location'), 'location', d.location || '', 'text', 'maxlength="160"') +
    field(t('Mobile No.'), 'phone', d.phone || '', 'tel', 'maxlength="30"') +
    field(t('Selling Price'), 'price', d.price, 'number', 'required min="0.01" step="0.01" placeholder="₹ / quintal"') +
    selectField(t('Variety'), 'variety', [...new Set([...cfg.varieties, d.variety])], d.variety, false, { required: true }) +
    field(t('No. of Bags'), 'bags', d.bags, 'number', 'required min="0" step="1"') +
    field(t('Extra Kg'), 'extraKg', d.extraKg, 'number', 'required min="0" step="0.001"') +
    field(t('Weight/Bag (Kg)'), 'bagWeight', d.bagWeight, 'number', 'required min="0.01" step="0.01"') +
    field(t('Transport Charges/Expenses'), 'transport', d.transport ?? 0, 'number', 'required min="0" step="0.01"') +
    '<div class="field span-2"><label for="f-notes">' + esc(t('Notes')) + '</label><input id="f-notes" name="notes" type="text" value="' + esc(d.notes || '') + '" maxlength="500"></div>' +
    field(t('Date & Time'), 'saleAt', localInput(d.saleAt), 'datetime-local', 'required') +
    '</div><datalist id="buyer-list">' + [...new Set(S.sales.map(x => x.buyer))].map(v => '<option value="' + esc(v) + '">').join('') +
    '</datalist></div>' +
    '<div class="dispatch-trigger-bar">' +
      '<button type="button" class="secondary" data-action="create-dispatch">' + icon('truck') + esc(t('Create Dispatch')) + '</button>' +
      '<span class="small muted">' + esc(t('Click Create Dispatch to add vehicle, driver & delivery details.')) + '</span>' +
    '</div>' +
    '<div id="dispatch-details-section" class="form-section" style="display:none"><h3>' + esc(t('Dispatch Details')) + '</h3><div id="dispatch-cards-list"></div></div>' +
    (!s ? '<div class="form-section"><h3>' + esc(t('Initial receipt (optional)')) + '</h3><div class="form-grid cols-3">' +
      field(t('Amount received now (₹)'), 'initialReceived', 0, 'number', 'min="0" step="0.01"') +
      field(t('Payment date & time'), 'paidAt', localInput(), 'datetime-local') +
      selectField(t('Payment method'), 'method', ['Bank Transfer', 'UPI', 'Cash', 'Cheque', 'Other'], 'Bank Transfer', true) + '</div></div>' : '') +
    '</div><div class="purchase-side"><div id="live-sale-calc" class="calc"></div>' +
    '<div class="form-error" role="alert"></div><div class="form-actions"><button type="button" class="ghost" data-action="close">' + esc(t('Cancel')) + '</button>' +
    '<button type="submit" class="primary">' + esc(t(s ? 'Update Buyer' : 'Save Buyer')) + '</button></div></div></div></form>', true);
  updateSaleCalc();
}
function updateSaleCalc() {
  const f = document.querySelector('#sale-form');
  const box = document.querySelector('#live-sale-calc');
  if (!f || !box) return;
  const v = formValues(f), kg = (+v.bags || 0) * (+v.bagWeight || 0) + (+v.extraKg || 0);
  const gross = Math.round(kg / 100 * (+v.price || 0) * 100), exp = Math.round((+v.transport || 0) * 100);
  const cards = f.querySelectorAll ? [...f.querySelectorAll('[data-disp-card]')] : [];
  let dispSummary = '';
  if (cards.length) {
    const dBags = cards.reduce((s, c) => s + (+c.querySelector('.disp-bags')?.value || 0), 0);
    const dKg = Math.round(cards.reduce((s, c) => s + (+c.querySelector('.disp-weight')?.value || 0), 0) * 1000) / 1000;
    const dTrav = cards.reduce((s, c) => s + Math.round((+c.querySelector('.disp-travel')?.value || 0) * 100), 0);
    const dVal = cards.reduce((s, c) => s + Math.round((+c.querySelector('.disp-value')?.value || 0) * 100), 0);
    dispSummary = '<div class="calc-row"><span>' + esc(t('Dispatches')) + '</span><b>' + cards.length + ' · ' + count(dBags) + ' ' + esc(t('bags')) + ' (' + count(dKg) + ' kg)</b></div>' +
      '<div class="calc-row"><span>' + esc(t('Dispatch travel exp.')) + '</span><b>' + money(dTrav) + '</b></div>' +
      '<div class="calc-row"><span>' + esc(t('Total dispatch value')) + '</span><b>' + money(dVal) + '</b></div>';
  }
  box.innerHTML = '<div class="calc-row"><span>' + esc(t('Total weight')) + '</span><b>' + esc(t('{n} kg', { n: count(kg) })) + ' · ' +
    esc(t('{n} qtl', { n: count(kg / 100) })) + '</b></div><div class="calc-row"><span>' + esc(t('Gross sale value')) + '</span><b>' + money(gross) +
    '</b></div><div class="calc-row"><span>' + esc(t('Transport Charges/Expenses')) + '</span><b>' + money(exp) +
    '</b></div><div class="calc-row total"><span>' + esc(t('Net receivable')) + '</span><b>' + money(gross - exp) + '</b></div>' + dispSummary;
}
function saleReceiptForm(s, selectedDispId = null) {
  const dispList = Array.isArray(s.dispatches) ? [...s.dispatches].sort((a, b) => Date.parse(a.dispatchedAt) - Date.parse(b.dispatchedAt) || a.seq - b.seq) : [];
  const selectedDisp = selectedDispId ? dispList.find(x => x.id === Number(selectedDispId)) : null;
  const standalonePays = (Array.isArray(s.payments) ? s.payments : []).filter(x => !String(x.request_key || '').startsWith('dispatch:'));
  const modeBar = dispList.length
    ? '<div class="receipt-mode-bar no-print">' +
        '<button type="button" class="' + (!selectedDisp ? 'primary' : 'secondary') + '" data-action="sale-receipt" data-id="' + s.id + '">' + esc(t('Full Buyer Receipt')) + '</button>' +
        dispList.map(d => '<button type="button" class="' + (selectedDisp && selectedDisp.id === d.id ? 'primary' : 'secondary') + '" data-action="print-disp-receipt" data-id="' + s.id + '" data-disp-id="' + d.id + '">' + esc(t('Dispatch #{id}', { id: d.seq })) + '</button>').join('') +
      '</div>'
    : '';
  let upToDisps = dispList;
  let upToStandalone = standalonePays;
  let recSummaryLabel = t('Total received');
  let dueSummaryLabel = t('Pending receivable');
  let recSummaryAmount = Number(s.received || 0);
  let dueSummaryAmount = Number(s.due || 0);
  let selectedDispBox = '';
  if (selectedDisp) {
    const selMs = Date.parse(selectedDisp.dispatchedAt);
    upToDisps = dispList.filter(d => {
      const dMs = Date.parse(d.dispatchedAt);
      return dMs < selMs || (dMs === selMs && d.seq <= selectedDisp.seq) || d.id === selectedDisp.id;
    });
    upToStandalone = standalonePays.filter(x => Date.parse(x.paid_at) <= selMs);
    recSummaryAmount = upToDisps.filter(d => d.paymentStatus === 'PAID').reduce((sum, d) => sum + Number(d.dispatchValue || 0), 0) +
      upToStandalone.reduce((sum, x) => sum + Number(x.amount || 0), 0);
    dueSummaryAmount = Math.max(0, Number(s.net || 0) - recSummaryAmount);
    recSummaryLabel = t('Received up to this date');
    dueSummaryLabel = t('Balance remaining as of this date');
    selectedDispBox = '<div class="inst-highlight-box">' +
      '<div class="eyebrow">' + esc(t('Dispatch #{n} Receipt', { n: selectedDisp.seq })) + '</div>' +
      '<div class="detail-grid">' +
        '<div><small>' + esc(t('Vehicle Number')) + '</small><b>' + esc(selectedDisp.vehicleNumber || '—') + '</b></div>' +
        '<div><small>' + esc(t('Drop Location')) + '</small><b>' + esc(selectedDisp.dropLocation || '—') + '</b></div>' +
        '<div><small>' + esc(t('Mobile 1 (Required)')) + '</small><b>' + esc(selectedDisp.driverMobile1 || '—') + '</b></div>' +
        (selectedDisp.driverMobile2 ? '<div><small>' + esc(t('Mobile 2 (Optional)')) + '</small><b>' + esc(selectedDisp.driverMobile2) + '</b></div>' : '') +
        '<div><small>' + esc(t('No. of Bags')) + '</small><b>' + count(selectedDisp.bags) + '</b></div>' +
        '<div><small>' + esc(t('Weight')) + '</small><b>' + count(selectedDisp.weightKg) + ' kg</b></div>' +
        '<div><small>' + esc(t('Travel Expenses for this Dispatch')) + '</small><b>' + money(selectedDisp.travelExpenses) + '</b></div>' +
        '<div><small>' + esc(t('Value of the Dispatch')) + '</small><b>' + money(selectedDisp.dispatchValue) + '</b></div>' +
        '<div><small>' + esc(t('Date & Time')) + '</small><b>' + esc(formatDateTime24(selectedDisp.dispatchedAt)) + '</b></div>' +
        '<div><small>' + esc(t('Payment Method')) + '</small><b>' + esc(t(selectedDisp.paymentMethod)) + '</b></div>' +
        '<div><small>' + esc(t('Payment Status')) + '</small><b>' + esc(selectedDisp.paymentStatus) + '</b></div>' +
        (selectedDisp.paymentReceivedBy ? '<div><small>' + esc(t('Payment Received By')) + '</small><b>' + esc(selectedDisp.paymentReceivedBy) + '</b></div>' : '') +
        (selectedDisp.notes ? '<div><small>' + esc(t('Notes')) + '</small><b>' + esc(selectedDisp.notes) + '</b></div>' : '') +
      '</div></div>';
  }
  const dispTable = upToDisps.length
    ? '<div class="form-section"><h3>' + esc(t('Dispatch Details')) + '</h3>' +
      '<div class="table-wrap"><table class="print-table"><thead><tr>' +
        '<th>#</th><th>' + esc(t('Vehicle Number')) + '</th><th>' + esc(t('Drop Location')) + '</th>' +
        '<th>' + esc(t("Driver's Number")) + '</th><th>' + esc(t('Quantity')) + '</th><th>' + esc(t('Travel exp.')) + '</th>' +
        '<th>' + esc(t('Value')) + '</th><th>' + esc(t('Date & Time')) + '</th><th>' + esc(t('Method')) + '</th>' +
        '<th>' + esc(t('Status')) + '</th><th>' + esc(t('Received by')) + '</th>' +
      '</tr></thead><tbody>' +
      upToDisps.map(d => '<tr><td>#' + d.seq + '</td><td>' + esc(d.vehicleNumber || '—') + '</td><td>' + esc(d.dropLocation || '—') + '</td>' +
        '<td>' + esc([d.driverMobile1, d.driverMobile2].filter(Boolean).join(', ') || '—') + '</td>' +
        '<td>' + count(d.bags) + ' / ' + count(d.weightKg) + ' kg</td><td>' + money(d.travelExpenses) + '</td><td>' + money(d.dispatchValue) + '</td>' +
        '<td>' + esc(formatDateTime24(d.dispatchedAt)) + '</td><td>' + esc(t(d.paymentMethod)) + '</td><td>' + esc(d.paymentStatus) + '</td>' +
        '<td>' + esc(d.paymentReceivedBy || '—') + '</td></tr>').join('') +
      '</tbody></table></div></div>'
    : '';
  const payTable = upToStandalone.length
    ? '<div class="form-section"><h3>' + esc(t('Receipt history')) + '</h3>' +
      '<div class="table-wrap"><table class="print-table"><thead><tr>' +
        '<th>' + esc(t('Date & Time')) + '</th><th>' + esc(t('Method')) + '</th><th>' + esc(t('Amount')) + '</th><th>' + esc(t('Recorded by')) + '</th><th>' + esc(t('Notes')) + '</th>' +
      '</tr></thead><tbody>' +
      upToStandalone.map(x => '<tr><td>' + esc(formatDateTime24(x.paid_at)) + '</td><td>' + esc(t(x.method)) + '</td><td>' + money(x.amount) + '</td><td>' + esc(x.userName || '—') + '</td><td>' + esc(x.notes || '—') + '</td></tr>').join('') +
      '</tbody></table></div></div>'
    : '';
  const titleText = selectedDisp ? t('Dispatch #{n} Receipt', { n: selectedDisp.seq }) + ' · #' + s.id : t('Buyer Slip #{id}', { id: s.id });
  modal(titleText,
    modeBar +
    '<div class="receipt-sheet"><div class="receipt-head"><div><h3>' + esc(S.company.name) + '</h3><div class="small muted">' +
    esc(selectedDisp ? t('Buyer #{id} · Dispatch #{n}', { id: s.id, n: selectedDisp.seq }) : t('Buyer Slip #{id}', { id: s.id })) +
    '</div></div><div class="small muted" style="text-align:right"><div>' + esc(timeText(s.saleAt)) + '</div><div><b>' + esc(t(s.status)) + '</b></div></div></div>' +
    '<div class="detail-grid">' +
      '<div><small>' + esc(t('Buyer Name')) + '</small><b>' + esc(s.buyer) + '</b></div>' +
      (s.phone ? '<div><small>' + esc(t('Mobile No.')) + '</small><b>' + esc(s.phone) + '</b></div>' : '') +
      '<div><small>' + esc(t('Location')) + '</small><b>' + esc(s.location || '—') + '</b></div>' +
      '<div><small>' + esc(t('Variety')) + '</small><b>' + esc(s.variety) + '</b></div>' +
      '<div><small>' + esc(t('No. of Bags')) + '</small><b>' + count(s.bags) + '</b></div>' +
      '<div><small>' + esc(t('Weight/Bag (Kg)')) + '</small><b>' + esc(t('{n} kg', { n: count(s.bagWeight) })) + '</b></div>' +
      '<div><small>' + esc(t('Extra Kg')) + '</small><b>' + esc(t('{n} kg', { n: count(s.extraKg) })) + '</b></div>' +
      '<div><small>' + esc(t('Total weight')) + '</small><b>' + esc(t('{n} kg', { n: count(s.totalKg) })) + ' (' + esc(t('{n} qtl', { n: count(s.quintals) })) + ')</b></div>' +
      '<div><small>' + esc(t('Selling Price')) + '</small><b>' + money(s.price * 100) + '</b></div>' +
      '<div><small>' + esc(t('Recorded by')) + '</small><b>' + esc(s.employee || '—') + '</b></div>' +
      '<div><small>' + esc(t('Date & Time')) + '</small><b>' + esc(formatDateTime24(s.saleAt)) + '</b></div>' +
    '</div>' +
    '<div class="calc">' +
      '<div class="calc-row gpv-row"><span>' + esc(t('Gross sale value')) + '</span><b>' + money(s.gross) + '</b></div>' +
      '<div class="calc-row"><span>' + esc(t('Transport Charges/Expenses')) + '</span><b>' + money(s.expenses) + '</b></div>' +
      '<div class="calc-row total"><span>' + esc(t('Net receivable')) + '</span><b>' + money(s.net) + '</b></div>' +
      '<div class="calc-row"><span>' + esc(recSummaryLabel) + '</span><b>' + money(recSummaryAmount) + '</b></div>' +
      '<div class="calc-row"><span>' + esc(dueSummaryLabel) + '</span><b>' + money(dueSummaryAmount) + '</b></div>' +
    '</div>' +
    selectedDispBox +
    dispTable +
    payTable +
    (s.notes ? '<p class="small muted" style="margin-top:8px">' + esc(t('Notes')) + ': ' + esc(s.notes) + '</p>' : '') +
    '<div class="receipt-foot small muted"><span>' + esc(t('Recorded by: {name}', { name: s.employee || '—' })) + '</span><span>' + esc(t('Buyer signature: _______________')) + '</span></div></div>' +
    '<div class="form-actions no-print"><button type="button" class="ghost" data-action="close">' + esc(t('Close')) + '</button>' +
    btn(t('Print / Save PDF'), 'print-receipt', 'printer', 'primary') + '</div>', true);
}
async function saleAuditForm(s) {
  const data = await api('sales/' + s.id + '/audit');
  modal(t('Edit history · #{id}', { id: s.id }), data.audit.map(a => {
    const changes = Array.isArray(a.changes) ? a.changes : [];
    const detailHtml = a.action === 'Recorded payment'
      ? '<div class="change">' + money(a.changes.amount) + ' · ' + esc(t(a.changes.method)) + '</div>'
      : a.action === 'Added dispatch'
        ? '<div class="change">#' + esc(a.changes.seq) + ' · ' + esc(a.changes.vehicleNumber) + ' · ' + money(a.changes.dispatchValue) + ' · ' + esc(a.changes.paymentStatus) + '</div>'
        : a.action === 'Deleted dispatch'
          ? '<div class="change">#' + esc(a.changes.seq) + ' · ' + esc(a.changes.vehicleNumber) + ' · ' + money(a.changes.dispatchValue) + '</div>'
          : changes.map(c => '<div class="change"><b>' + esc(t(fieldNames[c.field] || c.field)) + '</b> · ' +
              esc(changeValue(c.field, c.old)) + ' → ' + esc(changeValue(c.field, c.new)) + '</div>').join('');
    return '<div class="history-item"><b>' + esc(t(a.action)) + '</b><div class="muted small">' + esc(a.userName) + ' · ' + esc(timeText(a.at)) + '</div>' + detailHtml + '</div>';
  }).join('') || empty(t('No history'), t('No changes have been recorded.')));
}
function salePaymentForm(s) {
  modal(t('Record mill receipt'),
    '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px">' +
      '<p class="muted" style="margin:0">' + esc(t('Buyer #{id}', { id: s.id })) + ' · ' + esc(s.buyer) + '</p>' +
      btn(t('Print Receipt'), 'sale-receipt', 'printer', 'secondary', 'data-id="' + s.id + '"') +
    '</div><div class="calc"><div class="calc-row"><span>' + esc(t('Net receivable')) + '</span><b>' +
    money(s.net) + '</b></div><div class="calc-row"><span>' + esc(t('Received')) + '</span><b>' + money(s.received) +
    '</b></div><div class="calc-row total"><span>' + esc(t('Pending')) + '</span><b>' + money(s.due) + '</b></div></div>' +
    (s.due > 0 ? '<form id="sale-payment-form" data-id="' + s.id + '"><div class="form-section"><h3>' + esc(t('Record payment received')) + '</h3><div class="form-grid">' +
      field(t('Amount received (₹)'), 'amount', '', 'number', 'required min="0.01" max="' + s.due / 100 + '" step="0.01"') +
      field(t('Payment date & time'), 'paidAt', localInput(), 'datetime-local', 'required') +
      selectField(t('Payment method'), 'method', ['Bank Transfer', 'UPI', 'Cash', 'Cheque', 'Other'], 'Bank Transfer', true) +
      field(t('Notes (optional)'), 'notes', '', 'text', 'maxlength="500"') + '</div></div>' + formEnd(t('Record receipt')) : '') +
    '<div class="form-section"><h3>' + esc(t('Receipt history')) + '</h3>' + (s.payments.length ? s.payments.map(x =>
      '<div class="history-item"><b>' + money(x.amount) + '</b> · ' + esc(t(x.method)) +
      '<div class="muted small">' + esc(timeText(x.paid_at)) + ' · ' + esc(x.userName) + '</div></div>').join('') :
      '<p class="muted small">' + esc(t('No receipts recorded yet.')) + '</p>') + '</div>');
}
function exportCsv(filename, headers, rows) {
  const safeVal = v => {
    const s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s) && !/^-\d+(\.\d+)?$/.test(s)) return "'" + s;
    return s;
  };
  const cell = v => '"' + safeVal(v).replace(/"/g, '""') + '"';
  const csv = [headers.map(cell).join(','), ...rows.map(r => r.map(cell).join(','))].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function teamPage() {
  return head(t('Team members'), t('Manage the people buying on behalf of your company.'), btn(t('Add team member'), 'add-team', 'plus')) +
    '<section class="panel"><div class="table-wrap"><table><thead><tr><th>' + esc(t('Name')) + '</th><th>' + esc(t('Email')) + '</th><th>' + esc(t('Role')) + '</th><th>' + esc(t('Status')) + '</th><th>' + esc(t('Actions')) + '</th></tr></thead><tbody>' +
    S.team.map(u => {
      const canManage = u.role !== 'owner';
      const notSelf = u.id !== S.user?.id;
      const acts = [];
      if (canManage && notSelf) acts.push('<button class="link-btn" data-action="toggle-team-role" data-id="' + u.id + '" data-role="' + (u.role === 'co_owner' ? 'employee' : 'co_owner') + '">' + esc(u.role === 'co_owner' ? t('Set as Employee') : t('Make Co-owner')) + '</button>');
      if (canManage && notSelf) acts.push('<button class="link-btn" data-action="toggle-team" data-id="' + u.id + '">' + esc(t(u.active ? 'Disable' : 'Enable')) + '</button>');
      if (canManage) acts.push('<button class="link-btn" data-action="reset-team" data-id="' + u.id + '">' + esc(t('Reset password')) + '</button>');
      if (canManage && notSelf) acts.push('<button class="link-btn link-danger" data-action="delete-team" data-id="' + u.id + '">' + esc(t('Delete')) + '</button>');
      return '<tr><td class="cell-main">' + esc(u.name) + '</td><td>' + esc(u.email) + '</td><td><span class="badge ' + (u.role === 'owner' || u.role === 'co_owner' ? 'approved' : '') + '">' + esc(roleLabel(u.role)) +
        '</span></td><td><span class="badge ' + (u.active ? '' : 'unpaid') + '">' + esc(t(u.active ? 'Active' : 'Disabled')) + '</span></td><td>' +
        (acts.length ? acts.join(' · ') : '—') + '</td></tr>';
    }).join('') + '</tbody></table></div></section>';
}
function settingsCompanyPanel() {
  const s = S.company.settings;
  return '<form id="settings-form" class="panel form-panel"><div class="form-section"><h3>' + esc(t('Company details')) + '</h3><div class="form-grid">' +
    field(t('Company name'), 'name', S.company.name, 'text', 'required maxlength="160"') +
    field(t('Default weight per bag (kg)'), 'bagWeight', s.bagWeight, 'number', 'required min="0.01" step="0.01"') +
    '</div></div><div class="form-section"><h3>' + esc(t('Market fee defaults')) + '</h3><div class="form-grid">' +
    field(t('MF per bag (₹)'), 'marketFee', s.marketFee ?? 23, 'number', 'required min="0" step="0.01"') +
    field(t('CC (%)'), 'cashPercent', s.cashPercent ?? 1, 'number', 'required min="0" max="100" step="0.01"') +
    '<div class="field full threshold-setting">' +
      '<label class="checkline"><input type="checkbox" id="f-extraKgFeeEnabled" name="extraKgFeeEnabled"' + (s.extraKgFeeEnabled ? ' checked' : '') + '><span>' + esc(t("Extra KG's Limit for BAG")) + '</span></label>' +
      '<div id="extra-kg-threshold-wrap" class="threshold-wrap" style="display:' + (s.extraKgFeeEnabled ? 'block' : 'none') + '">' +
        field(t('Extra KG Threshold'), 'extraKgThreshold', s.extraKgThreshold ?? 15, 'number', (s.extraKgFeeEnabled ? 'required ' : 'disabled ') + 'min="0.01" max="1000" step="0.01"') +
      '</div>' +
    '</div>' +
    '</div></div><div class="form-section"><h3>' + esc(t('Paddy varieties')) + '</h3><div class="field"><label for="varieties">' + esc(t('One variety per line')) + '</label>' +
    '<textarea name="varieties" id="varieties" required>' + esc(s.varieties.join('\n')) + '</textarea></div></div>' +
    '<div class="form-error" role="alert"></div><div class="form-actions"><button class="primary" type="submit">' + esc(t('Save settings')) + '</button></div></form>' +
    '<form id="pin-change-form" class="panel form-panel" style="margin-top:16px"><div class="form-section"><h3>' + esc(t('Trader Settings PIN')) + '</h3><div class="form-grid cols-3">' +
    field(t('Current PIN'), 'currentPin', '', 'password', 'required inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" autocomplete="off" class="pin-input"') +
    field(t('New PIN (4–6 digits)'), 'pin', '', 'password', 'required inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" autocomplete="new-password" class="pin-input"') +
    field(t('Confirm PIN'), 'confirmPin', '', 'password', 'required inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" autocomplete="new-password" class="pin-input"') +
    '</div></div><div class="form-error" role="alert"></div><div class="form-actions"><button class="secondary" type="submit">' + esc(t('Update PIN')) + '</button></div></form>';
}
function settingsTeamPanel() {
  return '<div class="section-line"><h2>' + esc(t('Team members')) + '</h2>' + btn(t('Add team member'), 'add-team', 'plus') + '</div>' +
    '<section class="panel"><div class="table-wrap"><table class="responsive-table"><thead><tr><th>' + esc(t('Name')) + '</th><th>' + esc(t('Email')) + '</th><th>' + esc(t('Role')) + '</th><th>' + esc(t('PIN')) + '</th><th>' + esc(t('Status')) + '</th><th>' + esc(t('Actions')) + '</th></tr></thead><tbody>' +
    S.team.map(u => {
      const canManage = u.role !== 'owner';
      const notSelf = u.id !== S.user?.id;
      const acts = [];
      if (canManage) acts.push('<button class="link-btn" data-action="reset-team-pin" data-id="' + u.id + '">' + esc(t(u.hasPin ? 'Reset PIN' : 'Set PIN')) + '</button>');
      if (canManage && notSelf) acts.push('<button class="link-btn" data-action="toggle-team-role" data-id="' + u.id + '" data-role="' + (u.role === 'co_owner' ? 'employee' : 'co_owner') + '">' + esc(u.role === 'co_owner' ? t('Set as Employee') : t('Make Co-owner')) + '</button>');
      if (canManage && notSelf) acts.push('<button class="link-btn" data-action="toggle-team" data-id="' + u.id + '">' + esc(t(u.active ? 'Disable' : 'Enable')) + '</button>');
      if (canManage) acts.push('<button class="link-btn" data-action="reset-team" data-id="' + u.id + '">' + esc(t('Reset password')) + '</button>');
      if (canManage && notSelf) acts.push('<button class="link-btn link-danger" data-action="delete-team" data-id="' + u.id + '">' + esc(t('Delete')) + '</button>');
      return '<tr><td class="cell-main rt-primary">' + esc(u.name) + '</td><td data-label="' + esc(t('Email')) + '">' + esc(u.email) + '</td><td data-label="' + esc(t('Role')) + '"><span class="badge ' + (u.role === 'owner' || u.role === 'co_owner' ? 'approved' : '') + '">' + esc(roleLabel(u.role)) +
        '</span></td><td data-label="' + esc(t('PIN')) + '"><span class="badge ' + (u.hasPin ? '' : 'partial') + '">' + esc(t(u.hasPin ? 'Set' : 'Not set')) + '</span></td>' +
        '<td data-label="' + esc(t('Status')) + '"><span class="badge ' + (u.active ? '' : 'unpaid') + '">' + esc(t(u.active ? 'Active' : 'Disabled')) + '</span></td><td class="rt-action">' +
        (acts.length ? acts.join(' · ') : '—') + '</td></tr>';
    }).join('') + '</tbody></table></div></section>';
}
function subPayBadge(status) {
  const s = status || 'Pending';
  const cls = s === 'Approved' ? 'approved' : s === 'Rejected' ? 'rejected' : 'pending';
  return '<span class="badge ' + cls + '">' + esc(t(s)) + '</span>';
}
function bankDetailsCardHtml(bank, editable = false) {
  const b = bank || {};
  const rows = [
    ['Account Holder Name', b.accountHolder || '—'],
    ['Account Number', b.accountNumber || '—'],
    ['IFSC Code', b.ifsc || '—'],
    ['Bank Name', b.bankName || '—'],
    ['Branch', b.branch || '—'],
    ['UPI ID', b.upiId || '—']
  ];
  return '<div class="bank-card">' +
    '<div class="bank-card-head"><div><div class="eyebrow">' + esc(t('Direct bank transfer / UPI')) + '</div><h3>' + esc(t('Company bank details')) + '</h3></div>' +
    (editable ? btn(t('Edit bank details'), 'admin-bank-details', 'edit', 'secondary') : '') + '</div>' +
    '<div class="bank-grid">' + rows.map(([lbl, val]) =>
      '<div class="bank-item"><div><div class="small muted">' + esc(t(lbl)) + '</div><div class="bank-val">' + esc(val) + '</div></div>' +
      '<button type="button" class="copy-mini" data-action="copy-text" data-value="' + esc(val) + '">' + esc(t('Copy')) + '</button></div>'
    ).join('') + '</div></div>';
}
function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(Error(t('Could not read the selected file.')));
    reader.readAsDataURL(file);
  });
}
function settingsSubscriptionPanel() {
  const plans = subPlansList(S.subscriptionPricing);
  const trialDays = Number(S.subscriptionPricing?.trialDays || 14);
  const selectedPlan = plans.find(pl => pl.name === S.selectedSubPlan) || null;
  const expMs = Date.parse(S.company.expires);
  const daysLeft = Number.isFinite(expMs) ? Math.ceil((expMs - Date.now()) / 86400000) : 0;
  const subStatus = daysLeft < 0 ? 'Expired' : daysLeft <= 7 ? 'Expiring soon' : 'Active';
  const payments = S.manualPayments || [];
  const latest = payments[0] || null;
  const pendingPay = payments.find(p => p.status === 'Pending');
  const modes = ['UPI', 'NEFT', 'IMPS', 'RTGS', 'Bank Transfer'];
  const planCardsHtml = '<div class="sub-plan-grid">' + plans.map(pl => {
    const isSelected = S.selectedSubPlan === pl.name;
    const tag = pl.name === 'Annually' ? t('Best value') : pl.name === '6 Months' ? t('Popular') : t('Flexible');
    return '<button type="button" class="sub-plan-card' + (isSelected ? ' selected' : '') + '" data-action="select-sub-plan" data-value="' + esc(pl.name) + '">' +
      '<div class="sub-plan-top"><span class="eyebrow">' + esc(t(pl.name)) + '</span><span class="badge ' + (isSelected ? 'approved' : '') + '">' + esc(tag) + '</span></div>' +
      '<div class="sub-plan-price">' + money(pl.price).replace(/\.00$/, '') + '<span>/-</span></div>' +
      '<div class="small muted">' + esc(t('{days} days full access', { days: pl.durationDays || (pl.months * 30) })) + '</div>' +
      '<div class="sub-plan-cta">' + esc(isSelected ? t('Selected plan') : t('Choose plan')) + '</div>' +
    '</button>';
  }).join('') + '</div>';
  const historyRows = payments.map(p =>
    '<tr>' +
      '<td class="rt-primary"><div class="cell-main">' + esc(formatDateTime24(p.paidAt)) + '</div><div class="cell-sub">' + esc(p.invoiceNumber || ('#' + p.id)) + '</div></td>' +
      '<td data-label="' + esc(t('Plan')) + '"><div class="cell-main">' + esc(t(p.plan || 'Monthly')) + '</div><div class="cell-sub">' + esc(t('{days} days', { days: p.durationDays || 30 })) + '</div></td>' +
      '<td data-label="' + esc(t('Amount (₹)')) + '"><div class="cell-main">' + money(p.amount) + '</div>' + (Number(p.maintenanceFee || 0) > 0 ? '<div class="cell-sub">' + money(p.subscriptionFee) + ' + ' + money(p.maintenanceFee) + '</div>' : '') + '</td>' +
      '<td data-label="' + esc(t('Mode & UTR')) + '"><div>' + esc(p.paymentMode) + '</div><div class="cell-sub">' + esc(p.utrNumber) + '</div></td>' +
      '<td data-label="' + esc(t('Status')) + '">' + subPayBadge(p.status) + (p.adminNote ? '<div class="cell-sub">' + esc(p.adminNote) + '</div>' : '') + '</td>' +
      '<td data-label="' + esc(t('Validity')) + '">' + (p.periodEnd ? esc(dateText(p.periodStart)) + ' – ' + esc(dateText(p.periodEnd)) : '—') + '</td>' +
      '<td class="rt-action">' +
        (p.hasReceipt ? '<a class="link-btn" href="/api/subscription/payments/' + p.id + '/receipt" target="_blank" rel="noopener">' + esc(t('View receipt')) + '</a>' : '') +
        (p.status === 'Approved' ? (p.hasReceipt ? ' · ' : '') + '<a class="link-btn" href="/api/subscription/payments/' + p.id + '/invoice?download=1" target="_blank" rel="noopener">' + esc(t('Download invoice')) + '</a>' : '') +
      '</td>' +
    '</tr>'
  ).join('') || '<tr><td colspan="7" class="muted">' + esc(t('No manual payments submitted yet.')) + '</td></tr>';
  const auditHtml = (S.subscriptionAudit || []).map(a =>
    '<div class="history-item"><b>' + esc(t(a.action)) + '</b> · ' + esc(a.actor_name) +
    (a.details?.plan ? ' · <span class="small muted">' + esc(t(a.details.plan)) + '</span>' : '') +
    (a.details?.utrNumber ? ' · <span class="small muted">UTR: ' + esc(a.details.utrNumber) + '</span>' : '') +
    (a.details?.invoiceNumber ? ' · <span class="small muted">' + esc(a.details.invoiceNumber) + '</span>' : '') +
    '<div class="muted small">' + esc(timeText(a.at)) + (a.details?.adminNote ? ' · ' + esc(a.details.adminNote) : '') + '</div></div>'
  ).join('') || '<p class="muted small">' + esc(t('No payment activity recorded yet.')) + '</p>';
  return '<div class="sub-stack">' +
    '<section class="panel form-panel">' +
      '<div class="sub-status-head"><div><div class="eyebrow">' + esc(t('Current plan')) + '</div>' +
      '<h2>' + esc(t(S.company.plan)) + ' ' + companyStatusBadge(subStatus) + (pendingPay ? ' ' + subPayBadge('Pending') : '') + '</h2>' +
      '<p class="muted">' + esc(t('Access until {date}', { date: dateText(S.company.expires) })) + ' · ' +
      (daysLeft >= 0 ? esc(t('{n} day(s) remaining', { n: daysLeft })) : esc(t('Expired {n} day(s) ago', { n: Math.abs(daysLeft) }))) +
      ' · ' + esc(t('{n}-day free trial included for new accounts', { n: trialDays })) +
      (latest ? ' · ' + esc(t('Latest payment')) + ': ' + esc(t(latest.status)) : '') + '</p></div></div>' +
      '<div style="margin-top:8px"><h3 style="margin-bottom:10px">' + esc(t('Choose your subscription plan')) + '</h3>' + planCardsHtml + '</div>' +
    '</section>' +
    bankDetailsCardHtml(S.bankDetails, false) +
    '<section class="panel form-panel">' +
      '<h3>' + esc(t('Submit manual payment proof')) + '</h3>' +
      '<p class="small muted" style="margin-top:4px">' + (selectedPlan
        ? esc(t('Selected: {plan} — transfer {amount} to the company account above, then upload your screenshot or PDF receipt with the UTR / Transaction ID. Activates for {days} days after Admin verification.', { plan: t(selectedPlan.name), amount: money(selectedPlan.price), days: selectedPlan.durationDays }))
        : esc(t('Select a plan (Monthly ₹799, 6 Months ₹5,499, or Annually ₹9,999), transfer the amount to the company account above, and upload your receipt with UTR / Transaction ID.'))) + '</p>' +
      '<form id="manual-sub-pay-form" style="margin-top:14px">' +
        '<div class="form-grid">' +
          '<label class="field"><span>' + esc(t('Subscription Plan')) + '<span class="req">*</span></span><select id="f-sub-plan" name="plan" required>' +
            '<option value="" disabled' + (!S.selectedSubPlan ? ' selected' : '') + '>' + esc(t('Choose a plan (Monthly / 6 Months / Annually)')) + '</option>' +
            plans.map(pl => '<option value="' + esc(pl.name) + '"' + (S.selectedSubPlan === pl.name ? ' selected' : '') + '>' + esc(t(pl.name) + ' — ' + money(pl.price).replace(/\.00$/, '') + '/- (' + pl.durationDays + ' days)') + '</option>').join('') +
          '</select></label>' +
          '<label class="field"><span>' + esc(t('Payment mode')) + '<span class="req">*</span></span><select id="f-paymentMode" name="paymentMode" required>' +
            modes.map(m => '<option value="' + esc(m) + '">' + esc(t(m)) + '</option>').join('') + '</select></label>' +
          field(t('UTR / Transaction ID'), 'utrNumber', '', 'text', 'required minlength="6" maxlength="64" placeholder="e.g. 436123456789"') +
          field(t('Payment date & time'), 'paidAt', localInput(), 'datetime-local', 'required') +
          '<label class="field full"><span>' + esc(t('Upload payment receipt (PNG/JPG/WebP/PDF, max 2 MB)')) + '<span class="req">*</span></span>' +
            '<input id="sub-receipt-file" name="receiptFile" type="file" accept="image/png,image/jpeg,image/webp,application/pdf" required>' +
            '<div id="sub-receipt-preview" class="small muted" style="margin-top:4px"></div></label>' +
        '</div>' +
        field(t('Remarks (optional)'), 'notes', '', 'text', 'maxlength="300" placeholder="Sender name or bank reference"') +
        '<div class="form-error" role="alert"></div>' +
        '<div class="form-actions"><button type="submit" class="primary">' + esc(t('Submit payment for verification')) + (selectedPlan ? ' (' + money(selectedPlan.price) + ')' : '') + '</button></div>' +
      '</form>' +
    '</section>' +
    '<section class="panel"><div class="panel-head"><h2>' + esc(t('Subscription payment history')) + '</h2></div>' +
      '<div class="table-wrap"><table class="responsive-table"><thead><tr>' +
        '<th>' + esc(t('Payment date & time')) + '</th><th>' + esc(t('Plan')) + '</th><th>' + esc(t('Amount (₹)')) + '</th><th>' + esc(t('Mode & UTR')) + '</th>' +
        '<th>' + esc(t('Status')) + '</th><th>' + esc(t('Validity')) + '</th><th>' + esc(t('Actions')) + '</th>' +
      '</tr></thead><tbody>' + historyRows + '</tbody></table></div></section>' +
    '<section class="panel form-panel"><h3>' + esc(t('Verification audit log')) + '</h3>' + auditHtml + '</section>' +
  '</div>';
}
function settingsPage() {
  if (S.user?.role !== 'owner' && S.user?.role !== 'co_owner') {
    return head(t('Settings'), t('Owner access required.')) +
      '<section class="panel pin-card"><div class="pin-badge tone-rose">' + icon('shield') + '</div><h2>' + esc(t('Owner access required.')) + '</h2>' +
      '<p class="muted" style="margin-top:8px">' + esc(t('Management settings are restricted to the company owner.')) + '</p></section>';
  }
  if (!S.settingsUnlocked) {
    if (!S.company?.hasSettingsPin) {
      return head(t('Settings & Management'), t('Protect company settings, team members and subscription with an owner-only Trader PIN.')) +
        '<section class="panel pin-card"><div class="pin-badge tone-green">' + icon('shield') + '</div>' +
        '<h2>' + esc(t('Set your Trader PIN')) + '</h2><p class="muted small" style="margin-top:6px">' + esc(t('Choose a 4–6 digit PIN only you know. Employees cannot access Settings.')) + '</p>' +
        '<form id="pin-setup-form" style="margin-top:18px"><div class="form-grid" style="grid-template-columns:1fr">' +
        field(t('Create PIN (4–6 digits)'), 'pin', '', 'password', 'required inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" autocomplete="new-password" class="pin-input" placeholder="••••"') +
        field(t('Confirm PIN'), 'confirmPin', '', 'password', 'required inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" autocomplete="new-password" class="pin-input" placeholder="••••"') +
        '</div><div class="form-error" role="alert"></div><div class="form-actions" style="justify-content:stretch"><button class="primary" type="submit" style="width:100%">' + esc(t('Set PIN & open Settings')) + '</button></div></form></section>';
    }
    if (S.pinResetMode) {
      return head(t('Settings & Management'), t('Reset your Trader PIN using your owner account password.')) +
        '<section class="panel pin-card"><div class="pin-badge tone-gold">' + icon('shield') + '</div>' +
        '<h2>' + esc(t('Reset Trader PIN')) + '</h2><p class="muted small" style="margin-top:6px">' + esc(t('Confirm your owner account password to set a new PIN.')) + '</p>' +
        '<form id="pin-reset-form" style="margin-top:18px"><div class="form-grid" style="grid-template-columns:1fr">' +
        field(t('Account password'), 'accountPassword', '', 'password', 'required maxlength="200" autocomplete="current-password"') +
        field(t('New PIN (4–6 digits)'), 'pin', '', 'password', 'required inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" autocomplete="new-password" class="pin-input" placeholder="••••"') +
        field(t('Confirm PIN'), 'confirmPin', '', 'password', 'required inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" autocomplete="new-password" class="pin-input" placeholder="••••"') +
        '</div><div class="form-error" role="alert"></div><div class="form-actions" style="justify-content:stretch"><button class="primary" type="submit" style="width:100%">' + esc(t('Reset PIN & unlock')) + '</button></div></form>' +
        '<div style="margin-top:12px;text-align:center"><button type="button" class="link-btn" data-action="pin-back">' + esc(t('Back to PIN')) + '</button></div></section>';
    }
    return head(t('Settings & Management'), t('Enter your Trader PIN to access company settings, team members and subscription.')) +
      '<section class="panel pin-card"><div class="pin-badge tone-gold">' + icon('shield') + '</div>' +
      '<h2>' + esc(t('Trader PIN required')) + '</h2><p class="muted small" style="margin-top:6px">' + esc(t('This area is protected for the trader only.')) + '</p>' +
      '<form id="pin-verify-form" style="margin-top:18px"><div class="form-grid" style="grid-template-columns:1fr">' +
      field(t('Trader PIN'), 'pin', '', 'password', 'required inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" autocomplete="off" class="pin-input" placeholder="••••"') +
      '</div><div class="form-error" role="alert"></div><div class="form-actions" style="justify-content:stretch"><button class="primary" type="submit" style="width:100%">' + esc(t('Unlock Settings')) + '</button></div></form>' +
      '<div style="margin-top:12px;text-align:center"><button type="button" class="link-btn" data-action="pin-forgot">' + esc(t('Forgot PIN? Reset with password')) + '</button></div></section>';
  }
  const tabs = [['Company', 'Company & Fees'], ['Team', 'Team members'], ['Subscription', 'Subscription']];
  const tabBar = '<div class="segments" style="margin-bottom:18px">' + tabs.map(([key, label]) =>
    '<button type="button" data-action="settings-tab" data-value="' + key + '" class="' + (S.settingsTab === key ? 'selected' : '') + '">' + esc(t(label)) + '</button>').join('') + '</div>';
  const body = S.settingsTab === 'Team' ? settingsTeamPanel() : S.settingsTab === 'Subscription' ? settingsSubscriptionPanel() : settingsCompanyPanel();
  return head(t('Settings & Management'), t('Manage company defaults, team members, subscription and your Trader PIN.'),
    btn(t('Lock Settings'), 'lock-settings', 'shield', 'secondary')) + tabBar + body;
}
function companyStatusBadge(status) {
  const cls = status === 'Suspended' || status === 'Expired' ? 'overdue' : status === 'Expiring soon' ? 'partial' : '';
  return '<span class="badge ' + cls + '">' + esc(t(status || 'Active')) + '</span>';
}
function adminTraderRow(c) {
  const status = c.status || (c.active ? 'Active' : 'Suspended');
  return '<tr>' +
    '<td class="rt-primary"><div class="cell-main">' + esc(c.name) + '</div><div class="cell-sub">' + esc(c.ownerName || '—') + ' · ' + esc(c.ownerEmail || '—') + '</div></td>' +
    '<td data-label="' + esc(t('Team')) + '">' + esc(c.activeUsers ?? c.teamCount ?? 0) + ' / ' + esc(c.teamCount ?? 0) + '</td>' +
    '<td data-label="' + esc(t('Volume')) + '"><div class="cell-main">' + esc(t('{n} qtl', { n: count(c.totalQuintals || 0) })) + '</div><div class="cell-sub">' + esc(t('{n} purchases', { n: c.purchaseCount || 0 })) + '</div></td>' +
    '<td data-label="' + esc(t('Purchase value')) + '"><div class="cell-main">' + compact(c.totalGross || 0) + '</div><div class="cell-sub">' + esc(t('Stock')) + ': ' + esc(t('{n} qtl', { n: count(c.stockQuintals || 0) })) + '</div></td>' +
    '<td data-label="' + esc(t('Dues')) + '"><div class="cell-main">' + compact(c.totalDue || 0) + '</div>' + (c.overdueCount ? '<span class="badge overdue">' + esc(t('{n} overdue', { n: c.overdueCount })) + '</span>' : '') + '</td>' +
    '<td data-label="' + esc(t('Plan')) + '"><div>' + esc(c.plan) + '</div><div class="cell-sub">' + esc(dateText(c.expires)) + '</div></td>' +
    '<td data-label="' + esc(t('Status')) + '">' + companyStatusBadge(status) + '</td>' +
    '<td class="small muted" data-label="' + esc(t('Last activity')) + '">' + esc(c.lastActivityAt ? timeText(c.lastActivityAt) : t('No activity yet')) + '</td>' +
    '<td class="rt-action"><button class="link-btn" data-action="admin-company-detail" data-id="' + c.id + '">' + esc(t('Details')) + '</button> · <button class="link-btn" data-action="admin-company" data-id="' + c.id + '">' + esc(t('Manage')) + '</button></td>' +
  '</tr>';
}
function adminTradersTable(rows) {
  if (!rows.length) return empty(t('No matching purchases'), t('Try changing your filters.'));
  return '<div class="table-wrap"><table class="responsive-table"><thead><tr>' +
    '<th>' + esc(t('Company')) + ' / ' + esc(t('Owner')) + '</th>' +
    '<th>' + esc(t('Team')) + '</th>' +
    '<th>' + esc(t('Volume')) + '</th>' +
    '<th>' + esc(t('Purchase value')) + '</th>' +
    '<th>' + esc(t('Dues')) + '</th>' +
    '<th>' + esc(t('Plan')) + '</th>' +
    '<th>' + esc(t('Status')) + '</th>' +
    '<th>' + esc(t('Last activity')) + '</th>' +
    '<th>' + esc(t('Actions')) + '</th>' +
  '</tr></thead><tbody>' + rows.map(adminTraderRow).join('') + '</tbody></table></div>';
}
function filteredAdminCompanies() {
  const q = (S.query || '').toLowerCase();
  return (S.admin?.companies || []).filter(c => {
    const st = c.status || (c.active ? 'Active' : 'Suspended');
    return (!q || [c.name, c.ownerName, c.ownerEmail, c.plan].join(' ').toLowerCase().includes(q)) &&
      (S.status === 'All statuses' || st === S.status);
  });
}
function adminPage() {
  const a = S.admin;
  const st = a.platformStats || {
    totalCompanies: a.companies.length,
    activeCompanies: a.companies.filter(c => c.active && Date.parse(c.expires) > Date.now()).length,
    expiringSoon: 0, expiredCompanies: 0,
    totalUsers: 0, totalPurchases: 0, totalQuintals: 0, totalGross: 0, totalDue: 0, totalOverdue: 0
  };
  const pendingReqs = (a.requests || []).filter(r => !r.resolved);
  const pendingManual = (a.manualPayments || []).filter(p => p.status === 'Pending');
  const urgentCos = (a.companies || []).filter(c => c.status === 'Expired' || c.status === 'Expiring soon');
  const attentionHtml = (pendingManual.map(p =>
    '<div class="attention-item urgent"><div><div class="cell-main">' + esc(p.companyName) + ' · ' + money(p.amount) + '</div><div class="small muted">' + esc(t('Pending payment verification')) + ' · ' + esc(p.paymentMode) + ' · UTR: ' + esc(p.utrNumber) + '</div></div>' +
    btn(t('Review & verify'), 'admin-review-payment', 'shield', 'primary', 'data-id="' + p.id + '"') + '</div>').join('') +
    pendingReqs.map(r =>
    '<div class="attention-item"><div><div class="cell-main">' + esc(r.companyName) + '</div><div class="small muted">' + esc(t('Pending plan request')) + ' · ' + esc(r.plan) + '</div></div>' +
    btn(t('Approve'), 'admin-company', 'card', 'secondary', 'data-id="' + r.company_id + '"') + '</div>').join('') +
    urgentCos.map(c =>
      '<div class="attention-item ' + (c.status === 'Expired' ? 'urgent' : '') + '"><div><div class="cell-main">' + esc(c.name) + '</div><div class="small muted">' +
      esc(t(c.status === 'Expired' ? 'Subscription expired' : 'Subscription expiring soon')) + ' · ' + esc(dateText(c.expires)) + '</div></div>' +
      btn(t('Manage'), 'admin-company', 'settings', 'secondary', 'data-id="' + c.id + '"') + '</div>').join(''));
  return head(t('Platform overview'), t('Complete snapshot of all trading companies, volume and billing.'),
    '<div class="head-actions">' + btn(t('Export CSV'), 'export-traders', 'download', 'secondary') + btn(t('Send notice'), 'admin-notify', 'bell', 'primary') + btn(t('Email & Automation'), 'admin-email', 'settings', 'secondary') + '</div>') +
    '<div class="stats">' +
    stat(t('Companies'), count(st.totalCompanies), t('{active} active · {expiring} expiring · {expired} expired', { active: st.activeCompanies, expiring: st.expiringSoon, expired: st.expiredCompanies }), 'users', 'green') +
    stat(t('Platform volume'), compact(st.totalGross), t('{qtl} qtl · {n} purchases', { qtl: count(st.totalQuintals), n: st.totalPurchases }), 'grain', 'blue') +
    stat(t('Total dues'), compact(st.totalDue), t('{n} overdue', { n: st.totalOverdue }), 'wallet', 'rose') +
    stat(t('Recorded revenue'), compact(a.revenue), t('{n} pending verifications', { n: pendingManual.length }), 'coins', 'gold') + '</div>' +
    '<section class="panel" style="margin-bottom:16px"><div class="panel-head"><h2>' + esc(t('Needs attention')) + '</h2></div><div class="panel-body">' +
    (attentionHtml ? '<div class="attention-grid">' + attentionHtml + '</div>' : empty(t('No urgent items'), t('All accounts and requests are in good standing.'))) +
    '</div></section>' +
    '<section class="panel"><div class="panel-head" style="padding-bottom:15px"><h2>' + esc(t('Trading companies')) + '</h2><button class="link-btn" data-nav="Traders">' + esc(t('View all')) + ' ' + icon('arrow') + '</button></div>' +
    adminTradersTable((a.companies || []).slice(0, 8)) + '</section>';
}
function adminTradersPage() {
  const statusOpts = ['All statuses', 'Active', 'Expiring soon', 'Expired', 'Suspended'].map(x =>
    '<option value="' + esc(x) + '" ' + (S.status === x ? 'selected' : '') + '>' + esc(t(x)) + '</option>').join('');
  return head(t('Trader directory'), t("Inspect every registered trader's team, purchases, stock and payments."),
    '<div class="head-actions">' + btn(t('Export CSV'), 'export-traders', 'download', 'secondary') + btn(t('Send notice'), 'admin-notify', 'bell', 'primary') + '</div>') +
    '<div class="toolbar"><input class="search" id="search" placeholder="' + esc(t('Search company, owner name or email')) + '" value="' + esc(S.query) + '">' +
    '<select id="status-filter" aria-label="' + esc(t('Status')) + '">' + statusOpts + '</select>' +
    btn(t('Clear'), 'clear-filters', '', 'ghost') + '</div>' +
    '<section class="panel" id="admin-traders-results">' + adminTradersTable(filteredAdminCompanies()) + '</section>';
}
function adminBankDetailsModal() {
  const b = S.admin?.bankDetails || {};
  modal(t('Edit company bank details'),
    '<form id="admin-bank-form"><div class="form-grid">' +
      field(t('Account Holder Name'), 'accountHolder', b.accountHolder || '', 'text', 'required maxlength="160"') +
      field(t('Account Number'), 'accountNumber', b.accountNumber || '', 'text', 'required maxlength="60"') +
      field(t('IFSC Code'), 'ifsc', b.ifsc || '', 'text', 'required maxlength="20"') +
      field(t('Bank Name'), 'bankName', b.bankName || '', 'text', 'required maxlength="120"') +
      field(t('Branch'), 'branch', b.branch || '', 'text', 'required maxlength="120"') +
      field(t('UPI ID'), 'upiId', b.upiId || '', 'text', 'required maxlength="120"') +
    '</div>' + formEnd(t('Save bank details')));
}
function adminReviewPaymentModal(id) {
  const p = (S.admin?.manualPayments || []).find(x => x.id === id);
  if (!p) return;
  const isPdf = String(p.receiptMime || '').includes('pdf');
  const receiptUrl = '/api/subscription/payments/' + p.id + '/receipt';
  const receiptHtml = p.hasReceipt
    ? (isPdf
      ? '<div class="receipt-box"><p class="small muted">' + esc(p.receiptName) + '</p><a class="primary" style="text-decoration:none" href="' + receiptUrl + '" target="_blank" rel="noopener">' + esc(t('Open PDF receipt')) + '</a></div>'
      : '<div class="receipt-box"><a href="' + receiptUrl + '" target="_blank" rel="noopener"><img src="' + receiptUrl + '" alt="' + esc(t('Payment receipt')) + '" class="receipt-img"></a><div class="small muted" style="margin-top:6px">' + esc(p.receiptName) + '</div></div>')
    : '<p class="muted small">' + esc(t('No receipt attached.')) + '</p>';
  const durDays = Number(p.durationDays || (p.plan === 'Annually' ? 365 : p.plan === '6 Months' ? 180 : 30));
  const actionsHtml = p.status === 'Pending'
    ? '<form id="admin-approve-pay-form" data-id="' + p.id + '" data-days="' + durDays + '" class="verify-action-box approve">' +
        '<h4>' + esc(t('Approve payment')) + '</h4>' +
        field(t('Verification note (optional)'), 'adminNote', '', 'text', 'maxlength="300" placeholder="Verified in bank statement"') +
        '<div class="form-error" role="alert"></div>' +
        '<button type="submit" class="primary" style="width:100%">' + esc(t('Approve & activate {days} days', { days: durDays })) + '</button>' +
      '</form>' +
      '<form id="admin-reject-pay-form" data-id="' + p.id + '" class="verify-action-box reject">' +
        '<h4>' + esc(t('Reject payment')) + '</h4>' +
        field(t('Rejection reason'), 'adminNote', '', 'text', 'required maxlength="300" placeholder="UTR not found / amount mismatch"') +
        '<div class="form-error" role="alert"></div>' +
        '<button type="submit" class="secondary" style="width:100%;color:var(--rose);border-color:#e9c7c7">' + esc(t('Reject payment')) + '</button>' +
      '</form>'
    : '<div class="verify-action-box">' +
        '<div>' + subPayBadge(p.status) + ' · ' + esc(p.reviewedByName || 'Admin') + ' · ' + esc(timeText(p.reviewedAt)) + '</div>' +
        (p.invoiceNumber ? '<div class="small" style="margin-top:6px"><b>' + esc(p.invoiceNumber) + '</b> · ' + esc(dateText(p.periodStart)) + ' – ' + esc(dateText(p.periodEnd)) + '</div>' : '') +
        (p.adminNote ? '<div class="small muted" style="margin-top:4px">' + esc(p.adminNote) + '</div>' : '') +
        (p.status === 'Approved' ? '<div style="margin-top:10px"><a class="primary" style="text-decoration:none" href="/api/subscription/payments/' + p.id + '/invoice?download=1" target="_blank" rel="noopener">' + esc(t('Download invoice')) + '</a></div>' : '') +
      '</div>';
  modal(t('Payment verification') + ' · ' + p.companyName,
    '<div class="verify-split">' +
      '<div>' +
        '<div class="detail-grid" style="margin-bottom:14px">' +
          '<div><span class="small muted">' + esc(t('Company')) + '</span><strong>' + esc(p.companyName) + '</strong></div>' +
          '<div><span class="small muted">' + esc(t('Owner')) + '</span><strong>' + esc(p.submittedByName || p.ownerName || '—') + '</strong></div>' +
          '<div><span class="small muted">' + esc(t('Plan')) + '</span><strong>' + esc(t(p.plan || 'Monthly')) + ' (' + durDays + 'd)</strong></div>' +
          '<div><span class="small muted">' + esc(t('Payment mode')) + '</span><strong>' + esc(p.paymentMode) + '</strong></div>' +
          '<div><span class="small muted">' + esc(t('UTR / Transaction ID')) + '</span><strong>' + esc(p.utrNumber) + '</strong></div>' +
          '<div><span class="small muted">' + esc(t('Payment date & time')) + '</span><strong>' + esc(formatDateTime24(p.paidAt)) + '</strong></div>' +
          '<div><span class="small muted">' + esc(t('Status')) + '</span><strong>' + subPayBadge(p.status) + '</strong></div>' +
        '</div>' +
        '<div class="fee-breakdown" style="margin-bottom:14px">' +
          (Number(p.maintenanceFee || 0) > 0
            ? '<div class="calc-row"><span>' + esc(t('Subscription fee')) + '</span><strong>' + money(p.subscriptionFee) + '</strong></div>' +
              '<div class="calc-row"><span>' + esc(t('Maintenance charges')) + '</span><strong>' + money(p.maintenanceFee) + '</strong></div>'
            : '<div class="calc-row"><span>' + esc(t(p.plan || 'Monthly')) + '</span><strong>' + money(p.amount) + '</strong></div>') +
          '<div class="calc-row total"><span>' + esc(t('Total payable ({days} days)', { days: durDays })) + '</span><strong>' + money(p.amount) + '</strong></div>' +
        '</div>' +
        (p.notes ? '<p class="small muted" style="margin-bottom:12px"><b>' + esc(t('Trader note')) + ':</b> ' + esc(p.notes) + '</p>' : '') +
        actionsHtml +
      '</div>' +
      '<div><div class="eyebrow" style="margin-bottom:8px">' + esc(t('Uploaded receipt')) + '</div>' + receiptHtml + '</div>' +
    '</div>', true);
}
function adminBillingPage() {
  const a = S.admin;
  const allManual = a.manualPayments || [];
  const pendingCount = allManual.filter(p => p.status === 'Pending').length;
  const approvedCount = allManual.filter(p => p.status === 'Approved').length;
  const rejectedCount = allManual.filter(p => p.status === 'Rejected').length;
  const filter = S.adminPayFilter || 'All';
  const filtered = filter === 'All' ? allManual : allManual.filter(p => p.status === filter);
  const pr = a.subscriptionPricing || { subscriptionFee: 150000, maintenanceFee: 50000, totalAmount: 200000 };
  const filterTabs = ['All', 'Pending', 'Approved', 'Rejected'].map(st =>
    '<button type="button" data-action="admin-pay-filter" data-value="' + st + '" class="' + (filter === st ? 'selected' : '') + '">' + esc(t(st)) + '</button>'
  ).join('');
  const verifyRows = filtered.map(p =>
    '<tr>' +
      '<td class="rt-primary"><div class="cell-main">' + esc(p.companyName) + '</div><div class="cell-sub">' + esc(p.submittedByName || p.ownerName || '—') + ' · ' + esc(p.ownerEmail || '') + '</div></td>' +
      '<td data-label="' + esc(t('Plan')) + '"><div class="cell-main">' + esc(t(p.plan || 'Monthly')) + '</div><div class="cell-sub">' + esc(t('{days} days', { days: p.durationDays || 30 })) + '</div></td>' +
      '<td data-label="' + esc(t('Amount (₹)')) + '"><div class="cell-main">' + money(p.amount) + '</div>' + (Number(p.maintenanceFee || 0) > 0 ? '<div class="cell-sub">' + money(p.subscriptionFee) + ' + ' + money(p.maintenanceFee) + '</div>' : '') + '</td>' +
      '<td data-label="' + esc(t('Mode & UTR')) + '"><div>' + esc(p.paymentMode) + '</div><div class="cell-sub">' + esc(p.utrNumber) + '</div></td>' +
      '<td data-label="' + esc(t('Payment date & time')) + '">' + esc(formatDateTime24(p.paidAt)) + '</td>' +
      '<td data-label="' + esc(t('Status')) + '">' + subPayBadge(p.status) + (p.adminNote ? '<div class="cell-sub">' + esc(p.adminNote) + '</div>' : '') + '</td>' +
      '<td data-label="' + esc(t('Validity & Invoice')) + '">' + (p.invoiceNumber ? '<div><b>' + esc(p.invoiceNumber) + '</b></div><div class="cell-sub">' + esc(dateText(p.periodStart)) + ' – ' + esc(dateText(p.periodEnd)) + '</div>' : '—') + '</td>' +
      '<td class="rt-action">' +
        '<button class="link-btn" data-action="admin-review-payment" data-id="' + p.id + '">' + esc(t(p.status === 'Pending' ? 'Review & verify' : 'Details')) + '</button>' +
        (p.status === 'Approved' ? ' · <a class="link-btn" href="/api/subscription/payments/' + p.id + '/invoice?download=1" target="_blank" rel="noopener">' + esc(t('Invoice')) + '</a>' : '') +
      '</td>' +
    '</tr>'
  ).join('') || '<tr><td colspan="8" class="muted">' + esc(t('No manual payments found.')) + '</td></tr>';
  const auditRows = (a.subscriptionAudit || []).map(x =>
    '<tr>' +
      '<td class="small muted">' + esc(timeText(x.at)) + '</td>' +
      '<td class="cell-main rt-primary">' + esc(x.companyName) + '</td>' +
      '<td data-label="' + esc(t('Action')) + '">' + esc(t(x.action)) + '</td>' +
      '<td data-label="' + esc(t('Actor')) + '">' + esc(x.actor_name) + '</td>' +
      '<td data-label="' + esc(t('Reference')) + '">' + esc(x.details?.invoiceNumber || x.details?.utrNumber || '—') + '</td>' +
      '<td class="small muted" data-label="' + esc(t('Notes')) + '">' + esc(x.details?.adminNote || x.details?.receiptName || '—') + '</td>' +
    '</tr>'
  ).join('') || '<tr><td colspan="6" class="muted">' + esc(t('No audit records yet.')) + '</td></tr>';
  return head(t('Payment verification & billing'), t('Verify manual bank transfers, activate plan subscriptions, and manage bank details.'),
    '<div class="head-actions">' + btn(t('Edit bank details'), 'admin-bank-details', 'edit', 'secondary') + btn(t('Set plan pricing'), 'plan', 'settings', 'ghost') + '</div>') +
    '<div class="stats">' +
      stat(t('Pending verifications'), count(pendingCount), t('Awaiting bank check'), 'clock', 'gold') +
      stat(t('Approved payments'), count(approvedCount), t('Subscriptions activated'), 'shield', 'green') +
      stat(t('Rejected payments'), count(rejectedCount), t('Declined / mismatched'), 'close', 'rose') +
      stat(t('Subscription plans'), '₹799 / ₹5,499', t('Annually: ₹9,999 · 14d trial'), 'coins', 'blue') +
    '</div>' +
    bankDetailsCardHtml(a.bankDetails, true) +
    '<section class="panel" style="margin:16px 0"><div class="panel-head"><h2>' + esc(t('Manual payment verification queue')) + '</h2><div class="segments">' + filterTabs + '</div></div>' +
      '<div class="table-wrap"><table class="responsive-table"><thead><tr>' +
        '<th>' + esc(t('Company')) + ' / ' + esc(t('Owner')) + '</th><th>' + esc(t('Plan')) + '</th><th>' + esc(t('Amount (₹)')) + '</th><th>' + esc(t('Mode & UTR')) + '</th>' +
        '<th>' + esc(t('Payment date & time')) + '</th><th>' + esc(t('Status')) + '</th><th>' + esc(t('Validity & Invoice')) + '</th><th>' + esc(t('Actions')) + '</th>' +
      '</tr></thead><tbody>' + verifyRows + '</tbody></table></div></section>' +
    '<section class="panel" style="margin-bottom:16px"><div class="panel-head"><h2>' + esc(t('Verification audit logs')) + '</h2></div>' +
      '<div class="table-wrap"><table class="responsive-table"><thead><tr>' +
        '<th>' + esc(t('Date & Time')) + '</th><th>' + esc(t('Company')) + '</th><th>' + esc(t('Action')) + '</th><th>' + esc(t('Actor')) + '</th><th>' + esc(t('Reference')) + '</th><th>' + esc(t('Notes')) + '</th>' +
      '</tr></thead><tbody>' + auditRows + '</tbody></table></div></section>' +
    '<div class="plan-cards" style="margin-bottom:16px">' + (a.plans || []).map(p =>
      '<div class="plan-card"><div class="eyebrow">' + esc(p.name) + '</div><div class="plan-price">' + (p.price ? money(p.price) : t('Price set by administrator')) +
      '</div><div class="small muted">' + esc(t('{months} month(s) · {price}', { months: p.months, price: p.price ? money(p.price) : '₹0' })) + '</div></div>').join('') + '</div>' +
    '<section class="panel"><div class="panel-head" style="padding-bottom:12px"><h2>' + esc(t('Subscription revenue ledger')) + '</h2></div>' +
    '<div class="table-wrap"><table class="responsive-table"><thead><tr><th>' + esc(t('Company')) + '</th><th>' + esc(t('Plan')) + '</th><th>' + esc(t('Amount (₹)')) + '</th><th>' + esc(t('Payment date & time')) + '</th></tr></thead><tbody>' +
    ((a.payments || []).map(p => '<tr><td class="cell-main rt-primary">' + esc(p.companyName) + '</td><td data-label="' + esc(t('Plan')) + '">' + esc(p.plan) + '</td><td class="cell-main" data-label="' + esc(t('Amount (₹)')) + '">' + money(p.amount) + '</td><td data-label="' + esc(t('Payment date & time')) + '">' + esc(timeText(p.at)) + '</td></tr>').join('') ||
      '<tr><td colspan="4" class="muted">' + esc(t('No payments recorded.')) + '</td></tr>') + '</tbody></table></div></section>';
}
function adminAutomationPage() {
  const a = S.admin;
  const cfg = a.emailSettings || { companyEmail: 'traderledgeradmin@gmail.com', hasSmtpPass: false, autoPaymentAlerts: true, autoFestivalGreetings: true };
  const st = a.platformStats || { emailsSent: 0, emailsFailed: 0 };
  return head(t('Automated email service'), t('Configure company Gmail SMTP, auto alerts, festival greetings and logs.'),
    '<div class="head-actions">' + btn(t('Email & Automation'), 'admin-email', 'settings', 'primary') + btn(t('Send notice'), 'admin-notify', 'bell', 'secondary') + '</div>') +
    '<div class="status-banner ' + (cfg.hasSmtpPass ? '' : 'warn') + '"><div><div class="cell-main">' + esc(cfg.companyEmail) +
    '</div><div class="small muted">' + esc(t(cfg.hasSmtpPass ? 'SMTP connected' : 'SMTP not configured')) + ' · ' + esc(t('Sent')) + ': ' + count(st.emailsSent || 0) + ' · ' + esc(t('Failed')) + ': ' + count(st.emailsFailed || 0) + '</div></div>' +
    '<div class="head-actions">' + btn(t('Send test email'), 'email-test', 'bell', 'secondary') + btn(t('Run payment alerts'), 'run-reminders', 'clock', 'secondary') + '</div></div>' +
    '<section class="panel"><div class="panel-head"><h2>' + esc(t('Automated email log')) + '</h2></div><div class="panel-body"><div class="notif-list">' +
    emailLogHtml(a.emails || []) + '</div></div></section>';
}
async function adminCompanyDetail(id) {
  const data = await api('admin/companies/' + id);
  const c = data.company;
  const teamHtml = (data.team || []).map(u => '<tr><td class="cell-main">' + esc(u.name) + '</td><td>' + esc(u.email) + '</td><td>' + esc(t(u.role)) + '</td><td>' + esc(t(u.active ? 'Active' : 'Disabled')) + '</td></tr>').join('') || '<tr><td colspan="4" class="muted">—</td></tr>';
  const purchHtml = (data.recentPurchases || []).map(p => '<tr><td>' + esc(dateText(p.purchaseAt)) + '</td><td class="cell-main">' + esc(p.farmer) + '</td><td>' + esc(p.variety) + '</td><td>' + esc(t('{n} qtl', { n: count(p.quintals) })) + '</td><td>' + money(p.net) + '</td><td>' + money(p.paid) + '</td><td>' + money(p.due) + '</td><td>' + badge(p) + '</td><td>' + esc(p.employee) + '</td></tr>').join('') || '<tr><td colspan="9" class="muted">' + esc(t('No purchases yet')) + '</td></tr>';
  const salesHtml = (data.recentSales || []).map(s => '<tr><td>' + esc(dateText(s.saleAt)) + '</td><td class="cell-main">' + esc(s.buyer) + '</td><td>' + esc(s.variety) + '</td><td>' + esc(t('{n} qtl', { n: count(s.quintals) })) + '</td><td>' + money(s.net) + '</td><td>' + money(s.due) + '</td><td>' + saleBadge(s) + '</td></tr>').join('') || '<tr><td colspan="7" class="muted">' + esc(t('No mill dispatches yet')) + '</td></tr>';
  modal(t('Trader details') + ' · ' + c.name,
    '<div class="stats">' +
      stat(t('Purchases'), count(c.purchaseCount), t('{n} qtl', { n: count(c.totalQuintals) }), 'grain', 'green') +
      stat(t('Dues'), compact(c.totalDue), t('{n} overdue', { n: c.overdueCount }), 'wallet', 'rose') +
      stat(t('Sales & Stock'), compact(c.totalSalesNet), t('Stock') + ': ' + t('{n} qtl', { n: count(c.stockQuintals) }), 'truck', 'blue') +
      stat(t('Plan'), c.plan, dateText(c.expires) + ' · ' + t(c.status), 'card', 'gold') +
    '</div>' +
    '<div class="head-actions" style="margin-bottom:14px">' +
      btn(t('Manage subscription'), 'admin-company', 'card', 'primary', 'data-id="' + c.id + '"') +
      btn(t('Send notice'), 'admin-notify', 'bell', 'secondary') +
      btn(t('Reset owner password'), 'admin-reset-owner', 'edit', 'ghost', 'data-id="' + c.id + '"') +
    '</div>' +
    '<div class="form-section"><h3>' + esc(t('Team members ({n})', { n: (data.team || []).length })) + '</h3><div class="table-wrap"><table><thead><tr><th>' + esc(t('Name')) + '</th><th>' + esc(t('Email')) + '</th><th>' + esc(t('Role')) + '</th><th>' + esc(t('Status')) + '</th></tr></thead><tbody>' + teamHtml + '</tbody></table></div></div>' +
    '<div class="form-section"><h3>' + esc(t('Recent purchases')) + '</h3><div class="table-wrap"><table><thead><tr><th>' + esc(t('Purchase date')) + '</th><th>' + esc(t('Farmer')) + '</th><th>' + esc(t('Variety')) + '</th><th>' + esc(t('Quantity')) + '</th><th>' + esc(t('Net payable')) + '</th><th>' + esc(t('Paid')) + '</th><th>' + esc(t('Outstanding')) + '</th><th>' + esc(t('Status')) + '</th><th>' + esc(t('Recorded by')) + '</th></tr></thead><tbody>' + purchHtml + '</tbody></table></div></div>' +
    '<div class="form-section"><h3>' + esc(t('Recent sales')) + '</h3><div class="table-wrap"><table><thead><tr><th>' + esc(t('Dispatch date & time')) + '</th><th>' + esc(t('Mill / buyer name')) + '</th><th>' + esc(t('Variety')) + '</th><th>' + esc(t('Quantity')) + '</th><th>' + esc(t('Net receivable')) + '</th><th>' + esc(t('Pending')) + '</th><th>' + esc(t('Status')) + '</th></tr></thead><tbody>' + salesHtml + '</tbody></table></div></div>' +
    '<div class="form-section"><h3>' + esc(t('Automated email log')) + '</h3><div class="notif-list">' + emailLogHtml(data.emails || []) + '</div></div>', true);
}
function adminResetOwnerForm(id) {
  const c = S.admin.companies.find(x => x.id === id);
  modal(t('Reset owner password'), '<p class="muted">' + esc(c ? c.name + ' · ' + c.ownerEmail : '') + '</p><form id="admin-reset-owner-form" data-id="' + id + '"><div class="form-grid">' +
    field(t('New password'), 'password', '', 'password', 'required minlength="8" maxlength="200" autocomplete="new-password"') + '</div>' + formEnd(t('Reset password')));
}
function binTypeLabel(type) {
  switch (String(type || '').toLowerCase()) {
    case 'purchase': return t('Purchase');
    case 'installment': return t('Installment');
    case 'employee': return t('Employee');
    case 'sale': return t('Buyer');
    case 'dispatch': return t('Dispatch');
    default: return t(type || 'Record');
  }
}
function binFilteredRows() {
  const q = String(S.query || '').toLowerCase();
  const type = String(S.binType || 'all').toLowerCase();
  return (S.bin || []).filter(r => {
    if (type !== 'all' && r.entityType !== type) return false;
    if (!q) return true;
    return [r.title, r.summary, r.entityType, r.deletedByName, r.deletedAt].join(' ').toLowerCase().includes(q);
  });
}
function binTableHtml() {
  const rows = binFilteredRows();
  if (!rows.length) {
    return '<div class="panel">' + empty(t('No deleted records found'), t('Deleted purchases, installments, buyers, dispatches, and employees will appear here permanently.')) + '</div>';
  }
  const body = rows.map(r => {
    const cls = r.entityType === 'employee' ? 'rejected' : r.entityType === 'purchase' || r.entityType === 'sale' ? 'overdue' : 'partial';
    return '<tr>' +
      '<td data-label="' + esc(t('Type')) + '"><span class="badge ' + cls + '">' + esc(binTypeLabel(r.entityType)) + '</span></td>' +
      '<td class="rt-primary"><div class="cell-main">' + esc(r.title) + '</div><div class="cell-sub">' + esc(r.summary || '—') + '</div></td>' +
      '<td data-label="' + esc(t('Deleted By')) + '"><div class="cell-main">' + esc(r.deletedByName || '—') + '</div><div class="cell-sub">' + esc(roleLabel(r.deletedByRole)) + '</div></td>' +
      '<td data-label="' + esc(t('Date & Time')) + '">' + esc(formatDateTime24(r.deletedAt)) + '</td>' +
      '<td class="rt-action"><button type="button" class="link-btn" data-action="bin-detail" data-id="' + r.id + '">' + esc(t('View snapshot')) + '</button></td>' +
    '</tr>';
  }).join('');
  return '<section class="panel"><div class="table-wrap"><table class="responsive-table"><thead><tr>' +
    '<th>' + esc(t('Type')) + '</th><th>' + esc(t('Deleted Item')) + '</th><th>' + esc(t('Deleted By')) + '</th><th>' + esc(t('Date & Time')) + '</th><th>' + esc(t('Details')) + '</th>' +
  '</tr></thead><tbody>' + body + '</tbody></table></div></section>';
}
function binPage() {
  const all = S.bin || [];
  const pCount = all.filter(r => r.entityType === 'purchase' || r.entityType === 'installment').length;
  const sCount = all.filter(r => r.entityType === 'sale' || r.entityType === 'dispatch').length;
  const eCount = all.filter(r => r.entityType === 'employee').length;
  const tabs = [['all', 'All'], ['purchase', 'Purchase'], ['installment', 'Installment'], ['employee', 'Employee'], ['sale', 'Buyer'], ['dispatch', 'Dispatch']];
  return head(t('BIN'), t('Permanent history of all deleted purchases, installments, buyers, dispatches, and employees. Records in BIN are stored permanently.')) +
    '<div class="bin-banner">' + icon('shield') + '<span>' + esc(t('Permanent archive: records inside BIN cannot be cleared or erased. Every deletion is stored with the user who deleted it and the exact date & time.')) + '</span></div>' +
    '<div class="stats">' +
      stat(t('Total deleted records'), count(all.length), t('Stored permanently'), 'trash', 'rose') +
      stat(t('Purchases & installments'), count(pCount), t('Purchase history archive'), 'receipt', 'gold') +
      stat(t('Buyers & dispatches'), count(sCount), t('Sales history archive'), 'truck', 'blue') +
      stat(t('Employees'), count(eCount), t('Removed team members'), 'users', 'green') +
    '</div>' +
    '<div class="toolbar">' +
      '<input class="search" id="search" placeholder="' + esc(t('Search deleted item, user, or type')) + '" value="' + esc(S.query) + '">' +
      '<div class="segments">' + tabs.map(([k, lbl]) =>
        '<button type="button" data-action="bin-type" data-value="' + k + '" class="' + (S.binType === k ? 'selected' : '') + '">' + esc(t(lbl)) + '</button>').join('') +
      '</div>' +
    '</div>' +
    '<div id="bin-results">' + binTableHtml() + '</div>';
}
function binDetailModal(r) {
  const sn = r.snapshot || {};
  const pairs = [];
  if (r.entityType === 'employee') {
    pairs.push([t('Name'), sn.name || '—'], [t('Email'), sn.email || '—'], [t('Role'), roleLabel(sn.role)]);
  } else if (r.entityType === 'purchase') {
    pairs.push(
      [t('Farmer'), sn.farmer || '—'], [t('Farmer ID'), sn.farmerId || '—'],
      [t('Location'), sn.location || '—'], [t('Mobile No.'), sn.phone || '—'],
      [t('Variety'), sn.variety || '—'], [t('Quantity'), count(sn.bags) + ' bags + ' + count(sn.extraKg) + ' kg'],
      [t('Gross Purchase Value (GPV)'), money(sn.gross)], [t('Net Payable Value'), money(sn.net)],
      [t('Paid'), money(sn.paid)], [t('Due'), money(sn.due)]
    );
  } else if (r.entityType === 'installment') {
    pairs.push(
      [t('Farmer'), sn.farmer || '—'], [t('Purchase #'), '#' + (sn.purchaseId || '—')],
      [t('Installment #'), '#' + (sn.seq || '—')], [t('Amount'), money(sn.netAmount ?? sn.amount)],
      [t('Method'), t(sn.method || '—')], [t('Status'), sn.status || '—'],
      [t('Date & Time'), formatDateTime24(sn.scheduledAt)], [t('Notes'), sn.notes || '—']
    );
  } else if (r.entityType === 'sale') {
    pairs.push(
      [t('Buyer Name'), sn.buyer || '—'], [t('Location'), sn.location || '—'],
      [t('Mobile No.'), sn.phone || '—'], [t('Variety'), sn.variety || '—'],
      [t('Quantity'), count(sn.bags) + ' bags + ' + count(sn.extraKg) + ' kg'],
      [t('Gross sale value'), money(sn.gross)], [t('Net receivable'), money(sn.net)],
      [t('Received'), money(sn.received)], [t('Due'), money(sn.due)]
    );
  } else if (r.entityType === 'dispatch') {
    pairs.push(
      [t('Buyer Name'), sn.buyer || '—'], [t('Vehicle Number'), sn.vehicleNumber || '—'],
      [t('Drop Location'), sn.dropLocation || '—'], [t("Driver's Number"), [sn.driverMobile1, sn.driverMobile2].filter(Boolean).join(', ') || '—'],
      [t('Quantity'), count(sn.bags) + ' bags · ' + count(sn.weightKg) + ' kg'],
      [t('Travel Expenses for this Dispatch'), money(sn.travelExpenses)],
      [t('Value of the Dispatch'), money(sn.dispatchValue)],
      [t('Payment Status'), sn.paymentStatus || '—'], [t('Payment Received By'), sn.paymentReceivedBy || '—']
    );
  }
  const instList = Array.isArray(sn.installments) && sn.installments.length
    ? '<div class="form-section" style="margin-top:14px"><h3>' + esc(t('Deleted installments')) + ' (' + sn.installments.length + ')</h3>' +
      sn.installments.map(i => '<div class="history-item"><b>#' + i.seq + ' · ' + money(i.netAmount ?? i.amount) + '</b> · ' + esc(t(i.method)) + ' · ' + esc(i.status) + '<div class="small muted">' + esc(formatDateTime24(i.scheduledAt)) + (i.notes ? ' · ' + esc(i.notes) : '') + '</div></div>').join('') + '</div>'
    : '';
  const dispList = Array.isArray(sn.dispatches) && sn.dispatches.length
    ? '<div class="form-section" style="margin-top:14px"><h3>' + esc(t('Deleted dispatches')) + ' (' + sn.dispatches.length + ')</h3>' +
      sn.dispatches.map(d => '<div class="history-item"><b>#' + d.seq + ' · ' + esc(d.vehicleNumber) + '</b> · ' + money(d.dispatchValue) + ' · ' + esc(d.paymentStatus) + '<div class="small muted">' + esc(d.dropLocation) + ' · ' + esc(d.driverMobile1) + '</div></div>').join('') + '</div>'
    : '';
  modal(t('BIN Snapshot') + ' · ' + r.title,
    '<div class="bin-banner" style="margin-bottom:14px">' + icon('shield') + '<span>' + esc(t('Permanent BIN Archive — cannot be erased')) + '</span></div>' +
    '<div class="detail-grid" style="margin-bottom:14px">' +
      '<div><small>' + esc(t('Type')) + '</small><b>' + esc(binTypeLabel(r.entityType)) + '</b></div>' +
      '<div><small>' + esc(t('Deleted By')) + '</small><b>' + esc(r.deletedByName) + ' (' + esc(roleLabel(r.deletedByRole)) + ')</b></div>' +
      '<div><small>' + esc(t('Date & Time')) + '</small><b>' + esc(formatDateTime24(r.deletedAt)) + '</b></div>' +
    '</div>' +
    '<div class="bin-snapshot-grid">' + pairs.map(([k, v]) => '<div><small>' + esc(k) + '</small><b>' + esc(v) + '</b></div>').join('') + '</div>' +
    instList + dispList +
    '<div class="form-actions"><button type="button" class="primary" data-action="close">' + esc(t('Close')) + '</button></div>', true);
}
function deleteTeamModal(id) {
  const u = S.team.find(x => x.id === id);
  if (!u) return;
  modal(t('Delete team member'),
    '<p class="muted">' + esc(t('Remove {name} ({email}) from the active team? Their login will be revoked immediately and this record will be stored permanently in BIN.', { name: u.name, email: u.email })) + '</p>' +
    '<form id="delete-team-form" data-id="' + u.id + '"><div class="detail-grid" style="margin:14px 0"><div><small>' + esc(t('Name')) + '</small><b>' + esc(u.name) + '</b></div><div><small>' + esc(t('Role')) + '</small><b>' + esc(roleLabel(u.role)) + '</b></div></div>' +
    '<div class="form-error" role="alert"></div><div class="form-actions"><button type="button" class="ghost" data-action="close">' + esc(t('Cancel')) + '</button>' +
    '<button type="submit" class="danger-btn">' + esc(t('Delete & Move to BIN')) + '</button></div></form>');
}
function deletePurchaseModal(p) {
  if (!p) return;
  const actor = S.modalActor || S.operator;
  modal(t('Delete purchase'),
    '<p class="muted">' + esc(t('Delete Purchase #{id} ({farmer})? All details, payments, and installments will be archived permanently in BIN.', { id: p.id, farmer: p.farmer })) + '</p>' +
    '<div class="detail-grid" style="margin:14px 0"><div><small>' + esc(t('Gross Purchase Value (GPV)')) + '</small><b>' + money(p.gross) + '</b></div><div><small>' + esc(t('Net Payable Value')) + '</small><b>' + money(p.net) + '</b></div>' +
    '<div><small>' + esc(t('Deleted By')) + '</small><b>' + esc(actor?.name || S.user?.name || '—') + '</b></div></div>' +
    '<form id="delete-purchase-form" data-id="' + p.id + '"><div class="form-error" role="alert"></div><div class="form-actions"><button type="button" class="ghost" data-action="close">' + esc(t('Cancel')) + '</button>' +
    '<button type="submit" class="danger-btn">' + esc(t('Delete & Move to BIN')) + '</button></div></form>');
}
function deleteSaleModal(s) {
  if (!s) return;
  modal(t('Delete buyer'),
    '<p class="muted">' + esc(t('Delete Buyer #{id} ({buyer}) and its dispatches? All details will be archived permanently in BIN.', { id: s.id, buyer: s.buyer })) + '</p>' +
    '<div class="detail-grid" style="margin:14px 0"><div><small>' + esc(t('Buyer Name')) + '</small><b>' + esc(s.buyer) + '</b></div><div><small>' + esc(t('Net receivable')) + '</small><b>' + money(s.net) + '</b></div></div>' +
    '<form id="delete-sale-form" data-id="' + s.id + '"><div class="form-error" role="alert"></div><div class="form-actions"><button type="button" class="ghost" data-action="close">' + esc(t('Cancel')) + '</button>' +
    '<button type="submit" class="danger-btn">' + esc(t('Delete & Move to BIN')) + '</button></div></form>');
}
function pageContent() {
  switch (S.page) {
    case 'Overview': return overview();
    case 'Purchases': case 'Payments': return purchasesPage();
    case 'Farmers': return farmersPage();
    case 'Sales & Stock': return salesPage();
    case 'Analytics': return analyticsPage();
    case 'BIN': return binPage();
    case 'Team members': S.settingsTab = 'Team'; return settingsPage();
    case 'Settings': return settingsPage();
    case 'Subscription': S.settingsTab = 'Subscription'; return settingsPage();
    case 'Admin console': return adminPage();
    case 'Traders': return adminTradersPage();
    case 'Billing & plans': return adminBillingPage();
    case 'Email automation': return adminAutomationPage();
    default: return overview();
  }
}
function authPage() {
  const adminMode = isAdminPortal;
  const setupAdmin = adminMode && !S.hasAdmin;
  const mode = setupAdmin ? 'admin-setup' : S.auth;
  const signup = mode === 'signup', recover = mode === 'recover';
  const title = t(setupAdmin ? 'Create admin account' : adminMode ? (recover ? 'Recover admin account' : 'Platform admin sign in')
    : signup ? 'Create your account' : recover ? 'Recover your account' : 'Welcome back');
  const recoverVerify = recover && S.recoverStep === 'verify';
  const sub = t(setupAdmin ? 'Set up the first platform administrator account for PaddyLedger.'
    : recover ? (recoverVerify ? 'Enter the 6-digit code sent to {email} and set a new password.' : 'Enter your email address to receive a 6-digit verification code.')
      : adminMode ? 'Sign in to manage trader companies, plans and subscriptions.'
        : signup ? 'Set up your trading company workspace.'
          : 'Sign in to your trading workspace.', recoverVerify ? { email: S.recoverEmail || '' } : undefined);
  const formHtml = recover && !recoverVerify
    ? '<form id="recover-request-form">' +
      field(t('Email address'), 'email', S.recoverEmail || '', 'email', 'required autocomplete="email"') +
      '<div class="form-error" role="alert"></div><button type="submit" class="primary">' +
      esc(t('Send verification code')) + '</button></form>'
    : '<form id="auth-form">' +
      (setupAdmin ? field(t('Admin name'), 'name', '', 'text', 'required maxlength="160"') : '') +
      (signup ? field(t('Your name'), 'name', '', 'text', 'required maxlength="160"') + field(t('Company name'), 'company', '', 'text', 'required maxlength="160"') : '') +
      field(t('Email address'), 'email', recoverVerify ? (S.recoverEmail || '') : '', 'email', 'required autocomplete="email"' + (recoverVerify ? ' readonly' : '')) +
      (recoverVerify ? field(t('Email verification code (6 digits)'), 'code', '', 'text', 'required inputmode="numeric" pattern="\\d{6}" maxlength="6" autocomplete="one-time-code" placeholder="123456"') : '') +
      field(t(recover ? 'New password' : 'Password'), 'password', '', 'password', 'required minlength="8" maxlength="200" autocomplete="' + (signup || recover || setupAdmin ? 'new-password' : 'current-password') + '"') +
      (signup || recover || setupAdmin ? field(t('Confirm password'), 'confirmPassword', '', 'password', 'required minlength="8" maxlength="200" autocomplete="new-password"') : '') +
      '<div class="form-error" role="alert"></div><button type="submit" class="primary">' +
      esc(t(setupAdmin ? 'Create admin account' : signup ? 'Create account' : recover ? 'Reset password' : 'Sign in')) + '</button>' +
      (recoverVerify ? '<div class="auth-switch" style="margin-top:10px"><button type="button" class="link-btn" data-action="resend-recover">' + esc(t('Resend code')) + '</button></div>' : '') +
      '</form>';
  app.innerHTML = '<div class="auth-page"><section class="auth-art">' + brand() +
    '<h1>' + esc(t(adminMode ? 'Platform administration.' : 'Every purchase, accounted for.')) + '</h1>' +
    '<p>' + esc(t(adminMode ? 'Manage trader companies, subscription plans, renewals and platform access.' : 'Manage paddy buying, farmer payments, mill dispatches and your trading team in one workspace.')) + '</p></section>' +
    '<section class="auth-form"><div class="auth-inner">' +
    '<div class="auth-top"><div class="eyebrow">' + esc(t(adminMode ? 'Admin portal' : 'Trader access')) + '</div>' + langSelect() + '</div><h1>' + esc(title) + '</h1>' +
    '<p class="subtitle">' + esc(sub) + '</p>' +
    formHtml +
    '<div class="auth-switch">' +
    (setupAdmin ? '' : mode === 'login'
      ? (adminMode ? '' : '<button class="link-btn" data-action="auth" data-value="signup">' + esc(t('Create an account')) + '</button> · ') +
      '<button class="link-btn" data-action="auth" data-value="recover">' + esc(t('Forgot password?')) + '</button>'
      : '<button class="link-btn" data-action="auth" data-value="login">' + esc(t('Back to sign in')) + '</button>') +
    '</div><div class="auth-switch" style="margin-top:20px;padding-top:14px;border-top:1px solid var(--line)">' +
    (adminMode ? '<a class="link-btn" href="/">' + esc(t('← Go to Trader Portal')) + '</a>' : '<a class="link-btn" href="/admin">' + esc(t('Platform Admin Portal →')) + '</a>') +
    '</div></div></section></div>';
}
function render() {
  if (!S.user) { authPage(); return; }
  if (isAdminPortal && S.user.role !== 'admin') {
    app.innerHTML = '<div class="auth-page"><section class="auth-art">' + brand() + '<h1>' + esc(t('Admin Portal')) + '</h1><p>' + esc(t('This link is reserved for platform administrators.')) + '</p></section>' +
      '<section class="auth-form"><div class="auth-inner"><div class="auth-top"><div class="eyebrow">' + esc(t('Access notice')) + '</div>' + langSelect() + '</div><h1>' + esc(t('Signed in as trader')) + '</h1>' +
      '<p class="subtitle">' + esc(t('You are currently signed in as {email}.', { email: S.user.email })) + '</p>' +
      '<div class="form-actions" style="justify-content:flex-start;margin-top:20px"><a class="primary" href="/" style="text-decoration:none">' + esc(t('Open Trader Portal')) + '</a>' +
      btn(t('Log out'), 'logout', 'logout', 'secondary') + '</div></div></section></div>';
    return;
  }
  app.innerHTML = shell();
}
function resetFilters() {
  Object.assign(S, { query: '', status: 'All statuses', farmer: '', employee: '', variety: '', location: '', from: '', to: '' });
}
function nav(page) {
  if (page === 'Team members') { S.settingsTab = 'Team'; page = 'Settings'; }
  else if (page === 'Subscription') { S.settingsTab = 'Subscription'; page = 'Settings'; }
  if (page !== 'Settings') { S.settingsUnlocked = false; S.pinResetMode = false; }
  S.page = page; S.menu = false; resetFilters(); render(); window.scrollTo(0, 0);
}
function resultsOnly() {
  const cards = document.querySelector('#card-results'), analytics = document.querySelector('#analytics-results');
  const farmers = document.querySelector('#farmers-results'), sales = document.querySelector('#sales-results');
  const adminTraders = document.querySelector('#admin-traders-results'), binRes = document.querySelector('#bin-results');
  if (cards) cards.innerHTML = cardResults();
  if (analytics) analytics.innerHTML = analyticsResult();
  if (farmers) farmers.innerHTML = farmersTable();
  if (adminTraders) adminTraders.innerHTML = adminTradersTable(filteredAdminCompanies());
  if (binRes) binRes.innerHTML = binTableHtml();
  if (sales) sales.innerHTML = saleCardResults();
}
function teamForm() {
  modal(t('Add team member'), '<form id="team-form"><div class="form-grid">' +
    field(t('Member name'), 'name', '', 'text', 'required maxlength="160"') +
    field(t('Email address'), 'email', '', 'email', 'required') +
    '<div class="field"><label for="f-role">' + esc(t('Role')) + '<span class="req">*</span></label>' +
      '<select id="f-role" name="role" required>' +
        '<option value="employee">' + esc(t('Employee')) + '</option>' +
        '<option value="co_owner">' + esc(t('Co-owner')) + '</option>' +
      '</select></div>' +
    field(t('Initial password'), 'password', '', 'password', 'required minlength="8" maxlength="200" autocomplete="new-password"') +
    field(t('Member PIN (4–6 digits)'), 'pin', '', 'password', 'required inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" autocomplete="new-password" class="pin-input" placeholder="••••"') +
    '</div><p class="small muted" style="margin-top:10px">' + esc(t('Co-owners can manage settings, team members, and subscriptions alongside the owner.')) + '</p>' + formEnd(t('Create member')));
}
function resetTeamPin(id) {
  const u = S.team.find(x => x.id === id);
  modal(t(u?.hasPin ? 'Reset employee PIN' : 'Set employee PIN'), '<p class="muted">' + esc(u?.name || '') + '</p><form id="reset-team-pin-form" data-id="' + id + '"><div class="form-grid" style="grid-template-columns:1fr">' +
    field(t('New PIN (4–6 digits)'), 'pin', '', 'password', 'required inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" autocomplete="new-password" class="pin-input" placeholder="••••"') + '</div>' + formEnd(t('Save PIN')));
}
function resetTeam(id) {
  const u = S.team.find(x => x.id === id);
  modal(t('Reset employee password'), '<p class="muted">' + esc(u.name) + '</p><form id="reset-team-form" data-id="' + id + '"><div class="form-grid">' +
    field(t('New password'), 'password', '', 'password', 'required minlength="8" maxlength="200" autocomplete="new-password"') + '</div>' + formEnd(t('Reset password')));
}
function adminCompany(id) {
  const c = S.admin.companies.find(x => x.id === id);
  modal(t('Manage subscription'), '<p class="muted">' + esc(c.name) + '</p><form id="admin-company-form" data-id="' + id + '"><div class="form-grid">' +
    selectField(t('Plan'), 'plan', S.admin.plans.map(p => p.name), c.plan) +
    field(t('Access expiry'), 'expires', localInput(c.expires), 'datetime-local', 'required') +
    field(t('Payment received (₹, optional)'), 'amount', 0, 'number', 'min="0" step="0.01"') +
    field(t('Notification message (optional)'), 'note', '', 'text', 'maxlength="300"') +
    '</div><label class="checkline" style="margin-top:12px"><input name="active" type="checkbox" ' + (c.active ? 'checked' : '') +
    '> ' + esc(t('Account active')) + '</label>' + formEnd(t('Save subscription')));
}
function adminNotifyForm() {
  const opts = '<option value="all">' + esc(t('All active companies')) + '</option>' +
    S.admin.companies.map(c => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('');
  modal(t('Send notification'), '<form id="admin-notify-form"><div class="form-grid">' +
    '<div class="field full"><label for="f-companyId">' + esc(t('Target company')) + '</label><select id="f-companyId" name="companyId">' + opts + '</select></div>' +
    '<div class="field full"><label for="f-notif-title">' + esc(t('Title')) + '</label><input id="f-notif-title" name="title" type="text" required maxlength="120"></div>' +
    '<div class="field full"><label for="f-notif-body">' + esc(t('Message')) + '</label><textarea id="f-notif-body" name="body" required maxlength="500"></textarea></div>' +
    '</div>' + formEnd(t('Send notification')));
}
function planForm() {
  const p = S.admin.plans[0];
  modal(t('Set plan pricing'), '<form id="plan-form"><div class="form-grid">' +
    field(t('Plan name'), 'name', p.name, 'text', 'required maxlength="40" list="plan-names"') +
    '<datalist id="plan-names">' + S.admin.plans.map(x => '<option value="' + esc(x.name) + '">').join('') + '</datalist>' +
    field(t('Price (₹)'), 'price', p.price / 100, 'number', 'required min="0" step="0.01"') +
    field(t('Duration (months)'), 'months', p.months, 'number', 'required min="1" max="120" step="1"') +
    '</div>' + formEnd(t('Save plan')));
}
document.addEventListener('click', async e => {
  const navEl = e.target.closest('[data-nav]');
  if (navEl) { nav(navEl.dataset.nav); return; }
  const langBtn = e.target.closest('[data-email-lang]');
  if (langBtn) {
    const lang = langBtn.getAttribute('data-email-lang');
    modalContent.querySelectorAll('[data-lang-card]').forEach(c => {
      c.style.display = lang === 'all' || c.getAttribute('data-lang-card') === lang ? 'block' : 'none';
    });
    modalContent.querySelectorAll('[data-email-lang]').forEach(b => {
      const active = b.getAttribute('data-email-lang') === lang;
      b.style.background = active ? '#d8eb9c' : (b.getAttribute('data-email-lang') === 'all' ? '#23503c' : '#ffffff');
      b.style.color = active ? '#183e30' : (b.getAttribute('data-email-lang') === 'all' ? '#e6efdf' : '#183e30');
    });
    return;
  }
  const instStatusBtn = e.target.closest('[data-inst-status]');
  if (instStatusBtn) {
    const card = instStatusBtn.closest('[data-inst-card]');
    if (card && !instStatusBtn.disabled) {
      card.querySelector('.inst-status').value = instStatusBtn.getAttribute('data-inst-status');
      updateCalc();
    }
    return;
  }
  const dispStatusBtn = e.target.closest('[data-disp-status]');
  if (dispStatusBtn) {
    const card = dispStatusBtn.closest('[data-disp-card]');
    if (card) {
      const nextSt = dispStatusBtn.getAttribute('data-disp-status');
      const hidden = card.querySelector('.disp-status');
      if (hidden) hidden.value = nextSt;
      card.querySelectorAll('[data-disp-status]').forEach(b => {
        const st = b.getAttribute('data-disp-status');
        b.className = st === nextSt ? ('selected ' + (st === 'PAID' ? 'paid' : 'due')) : '';
      });
    }
    return;
  }
  const singleStatusBtn = e.target.closest('[data-single-status]');
  if (singleStatusBtn) {
    const form = singleStatusBtn.closest('form');
    if (form && !singleStatusBtn.disabled) {
      form.elements.status.value = singleStatusBtn.getAttribute('data-single-status');
      syncSingleInstallmentForm(form);
    }
    return;
  }
  if (S.opPopoverOpen && !e.target.closest?.('.op-trigger-wrap')) {
    closeOperatorPopup();
  }
  const el = e.target.closest('[data-action]'); if (!el) return;
  const a = el.dataset.action, id = Number(el.dataset.id), p = S.purchases.find(x => x.id === id);
  try {
    switch (a) {
      case 'menu': S.menu = !S.menu; render(); break;
      case 'close': closeOperatorPopup(); dialog.close(); break;
      case 'toggle-op-popover':
        if (S.opPopoverOpen) closeOperatorPopup();
        else openOperatorPopup({ title: t('Handled by & PIN'), forcePrompt: true });
        break;
      case 'modal-op-login':
        openOperatorPopup({
          title: t('Handled by & PIN'),
          forcePrompt: true,
          onVerified: () => syncPurchaseLock(document.querySelector('#purchase-form'))
        });
        break;
      case 'close-op-popup': {
        const cancelCb = opPopupCancel;
        closeOperatorPopup();
        if (cancelCb) cancelCb();
        break;
      }
      case 'clear-operator':
        S.operator = null; S.modalActor = null; closeOperatorPopup(); render(); break;
      case 'period': S.period = el.dataset.value; render(); break;
      case 'new': purchaseForm(); break;
      case 'edit': if (p) purchaseForm(p); break;
      case 'payment': if (p) paymentForm(p); break;
      case 'add-installment': {
        const pf = document.querySelector('#purchase-form');
        const list = document.querySelector('#installments-list');
        if (pf && list) {
          const missing = firstMissingInstallmentPrereq(pf);
          if (missing) {
            toast(t('Please fill all required Farmer details and Purchase details before creating installments.'));
            if (missing.focus) missing.focus();
            break;
          }
          const nextIdx = list.querySelectorAll('[data-inst-card]').length + 1;
          const wrap = document.createElement('div');
          wrap.innerHTML = installmentCardHtml(nextIdx, { status: '', method: '', ccApplicable: false, ccPercent: pf.elements.cashPercent?.value || 1 });
          list.appendChild(wrap.firstElementChild);
          updateCalc();
        }
        break;
      }
      case 'remove-installment': {
        const card = el.closest('[data-inst-card]');
        if (card) { card.remove(); updateCalc(); }
        break;
      }
      case 'open-add-inst': if (p) openOperatorPopup({ title: t('Handled by & PIN'), forcePrompt: true, onVerified: actor => { S.modalActor = actor; paymentForm(p, { type: 'add' }); } }); break;
      case 'open-edit-inst': {
        const instId = Number(el.dataset.instId);
        if (p) openOperatorPopup({ title: t('Handled by & PIN'), forcePrompt: true, onVerified: actor => { S.modalActor = actor; paymentForm(p, { type: 'edit', instId }); } });
        break;
      }
      case 'open-pay-inst': {
        const instId = Number(el.dataset.instId);
        if (p) openOperatorPopup({ title: t('Handled by & PIN'), forcePrompt: true, onVerified: actor => { S.modalActor = actor; paymentForm(p, { type: 'pay', instId }); } });
        break;
      }
      case 'open-del-inst': {
        const instId = Number(el.dataset.instId);
        if (p) openOperatorPopup({ title: t('Handled by & PIN'), forcePrompt: true, onVerified: actor => { S.modalActor = actor; paymentForm(p, { type: 'delete', instId }); } });
        break;
      }
      case 'cancel-inst-action': if (p) paymentForm(p); break;
      case 'receipt': if (p) receiptForm(p, null); break;
      case 'print-inst-receipt': if (p) receiptForm(p, Number(el.dataset.instId)); break;
      case 'set-purchase-view':
        S.purchaseView = el.dataset.value === 'list' ? 'list' : 'grid';
        setStoredPref('pl_purchase_view', S.purchaseView);
        render(); break;
      case 'set-grid-cols':
        S.purchaseGridCols = Number(el.dataset.value) === 3 ? 3 : 2;
        setStoredPref('pl_grid_cols', S.purchaseGridCols);
        render(); break;
      case 'set-sales-view':
        S.salesView = el.dataset.value === 'list' ? 'list' : 'grid';
        setStoredPref('pl_sales_view', S.salesView);
        render(); break;
      case 'set-sales-grid-cols':
        S.salesGridCols = Number(el.dataset.value) === 3 ? 3 : 2;
        setStoredPref('pl_sales_grid_cols', S.salesGridCols);
        render(); break;
      case 'sale-receipt': { const s = S.sales.find(x => x.id === id); if (s) saleReceiptForm(s, null); break; }
      case 'print-disp-receipt': { const s = S.sales.find(x => x.id === id); if (s) saleReceiptForm(s, Number(el.dataset.dispId)); break; }
      case 'sale-audit': { const s = S.sales.find(x => x.id === id); if (s) await saleAuditForm(s); break; }
      case 'print-receipt': window.print(); break;
      case 'audit': if (p) await auditForm(p); break;
      case 'detail': if (p) detailForm(p); break;
      case 'view-farmer': S.page = 'Purchases'; resetFilters(); S.query = el.dataset.value; render(); break;
      case 'new-sale': saleForm(); break;
      case 'edit-sale': { const s = S.sales.find(x => x.id === id); if (s) saleForm(s); break; }
      case 'create-dispatch': {
        const sec = document.querySelector('#dispatch-details-section');
        const list = document.querySelector('#dispatch-cards-list');
        if (sec && list) {
          sec.style.display = 'block';
          const nextIdx = list.querySelectorAll('[data-disp-card]').length + 1;
          const wrap = document.createElement('div');
          wrap.innerHTML = dispatchCardHtml(nextIdx, {});
          list.appendChild(wrap.firstElementChild);
          updateSaleCalc();
        }
        break;
      }
      case 'remove-dispatch': {
        const card = el.closest('[data-disp-card]');
        const list = document.querySelector('#dispatch-cards-list');
        const sec = document.querySelector('#dispatch-details-section');
        if (card) card.remove();
        if (list && sec && !list.querySelectorAll('[data-disp-card]').length) sec.style.display = 'none';
        updateSaleCalc();
        break;
      }
      case 'add-dispatch': { const s = S.sales.find(x => x.id === id); if (s) dispatchForm(s, null); break; }
      case 'edit-dispatch': {
        const s = S.sales.find(x => x.id === id);
        const disp = s?.dispatches?.find(x => x.id === Number(el.dataset.dispId));
        if (s && disp) dispatchForm(s, disp);
        break;
      }
      case 'delete-dispatch': {
        const dispId = Number(el.dataset.dispId);
        await api('sales/' + id + '/dispatches/' + dispId, 'DELETE', {});
        await refresh(); render(); toast(t('Dispatch deleted.'));
        break;
      }
      case 'sale-payment': { const s = S.sales.find(x => x.id === id); if (s) salePaymentForm(s); break; }
      case 'export-purchases':
        exportCsv('paddy-purchases.csv', ['ID', 'Farmer ID', 'Date', 'Farmer', 'Location', 'Mobile number', 'Variety', 'Bags', 'Bag kg', 'Extra kg', 'Total kg', 'Price/qtl', 'Gross Purchase Value (GPV)', 'MF', 'CC', 'Net payable', 'Paid', 'Due', 'Status', 'Employee', 'Notes'],
          filteredRows().map(x => [x.id, x.farmerId || farmerIdFromPhone(x.phone || ''), formatDateTime24(x.purchaseAt), x.farmer, x.location, x.phone || '', x.variety, x.bags, x.bagWeight, x.extraKg, x.totalKg, x.price, x.gross / 100, (x.marketFee ?? 0) / 100, (x.cash ?? 0) / 100, x.net / 100, x.paid / 100, x.due / 100, x.status, x.employee, x.notes || '']));
        toast(t('Purchases exported to CSV.')); break;
      case 'export-farmers':
        exportCsv('farmer-ledger.csv', ['Farmer ID', 'Farmer', 'Location', 'Mobile number', 'Purchases', 'Bags', 'Quintals', 'Net Payable', 'Paid', 'Outstanding'],
          farmerLedgerRows().map(f => [f.farmerId || '', f.farmer, f.location, f.phone, f.count, f.bags, f.quintals, f.net / 100, f.paid / 100, f.due / 100]));
        toast(t('Farmer ledger exported to CSV.')); break;
      case 'export-sales':
        exportCsv('mill-dispatches.csv', ['ID', 'Date', 'Mill / Buyer', 'Location', 'Phone', 'Vehicle', 'Variety', 'Bags', 'Total kg', 'Rate/qtl', 'Gross', 'Expenses', 'Net Receivable', 'Received', 'Pending', 'Status', 'Notes'],
          S.sales.map(x => [x.id, timeText(x.saleAt), x.buyer, x.location, x.phone || '', x.vehicle || '', x.variety, x.bags, x.totalKg, x.price, x.gross / 100, x.expenses / 100, x.net / 100, x.received / 100, x.due / 100, x.status, x.notes || '']));
        toast(t('Mill dispatches exported to CSV.')); break;
      case 'clear-filters': resetFilters(); render(); break;
      case 'range': {
        const v = el.dataset.value, d = startOfPeriod(v === 'today' ? 'Day' : v === 'week' ? 'Week' : 'Month');
        S.from = dayKey(d); S.to = dayKey(new Date()); render(); break;
      }
      case 'apply-year': {
        const y = Number(document.querySelector('#filter-year').value);
        if (!Number.isInteger(y) || y < 2000 || y > 2100) { toast(t('Enter a year from 2000 to 2100.')); break; }
        S.from = y + '-01-01'; S.to = y + '-12-31'; render(); break;
      }
      case 'add-team': teamForm(); break;
      case 'delete-purchase': if (p) openOperatorPopup({ title: t('Handled by & PIN'), forcePrompt: true, onVerified: actor => { S.modalActor = actor; deletePurchaseModal(p); } }); break;
      case 'delete-sale': { const s = S.sales.find(x => x.id === id); if (s) deleteSaleModal(s); break; }
      case 'delete-team': deleteTeamModal(id); break;
      case 'bin-type': S.binType = el.dataset.value || 'all'; render(); break;
      case 'bin-detail': { const r = (S.bin || []).find(x => x.id === id); if (r) binDetailModal(r); break; }
      case 'reset-team': resetTeam(id); break;
      case 'reset-team-pin': resetTeamPin(id); break;
      case 'toggle-team': {
        const u = S.team.find(x => x.id === id);
        await api('team/' + id, 'PATCH', { active: !u.active }); await refresh(); render(); toast(t('Member access updated.')); break;
      }
      case 'toggle-team-role': {
        const nextRole = el.dataset.role;
        await api('team/' + id, 'PATCH', { role: nextRole }); await refresh(); render(); toast(t('Member role updated.')); break;
      }
      case 'select-sub-plan':
        S.selectedSubPlan = el.dataset.value || '';
        render(); break;
      case 'request-plan':
        await api('subscription/request', 'POST', { plan: el.dataset.value }); await refresh(); render(); toast(t('Plan request sent.')); break;
      case 'copy-text': {
        const val = el.dataset.value || '';
        try { await navigator.clipboard.writeText(val); toast(t('Copied: {val}', { val })); }
        catch { toast(val); }
        break;
      }
      case 'admin-bank-details': adminBankDetailsModal(); break;
      case 'admin-review-payment': adminReviewPaymentModal(id); break;
      case 'admin-pay-filter': S.adminPayFilter = el.dataset.value; render(); break;
      case 'admin-company': adminCompany(id); break;
      case 'admin-company-detail': await adminCompanyDetail(id); break;
      case 'admin-reset-owner': adminResetOwnerForm(id); break;
      case 'export-traders':
        exportCsv('traders-overview.csv', ['ID', 'Company', 'Owner', 'Owner Email', 'Plan', 'Expiry', 'Status', 'Team', 'Purchases', 'Quintals', 'Gross', 'Paid', 'Due', 'Overdue', 'Sales Net', 'Stock qtl'],
          (S.admin?.companies || []).map(c => [c.id, c.name, c.ownerName, c.ownerEmail, c.plan, dateText(c.expires), c.status, c.teamCount, c.purchaseCount, c.totalQuintals, (c.totalGross || 0) / 100, (c.totalPaid || 0) / 100, (c.totalDue || 0) / 100, c.overdueCount, (c.totalSalesNet || 0) / 100, c.stockQuintals]));
        toast(t('Traders exported to CSV.')); break;
      case 'admin-notify': adminNotifyForm(); break;
      case 'admin-email': adminEmailModal(); break;
      case 'email-preview': await emailPreviewModal(id); break;
      case 'email-test': {
        const res = await api('admin/email-test', 'POST', {}); await refresh(); toast(t('Test email generated.')); if (res.email?.id) await emailPreviewModal(res.email.id); break;
      }
      case 'run-reminders': {
        await api('admin/reminders/run', 'POST', {}); await refresh(); toast(t('Payment alerts run complete.')); break;
      }
      case 'send-festival': {
        const fid = document.querySelector('#festival-select')?.value;
        if (fid) { await api('admin/festivals/send', 'POST', { festivalId: fid }); await refresh(); toast(t('Festival greeting queued.')); }
        break;
      }
      case 'notifications': notificationsModal(); break;
      case 'notif-tab': S.notifTab = el.dataset.value; notificationsModal(); break;
      case 'mark-all-read':
        await api('notifications/read', 'POST', {}); await refresh(); render(); notificationsModal(); toast(t('Notifications marked as read.')); break;
      case 'notif-purchase':
        if (p) paymentForm(p); else dialog.close(); break;
      case 'nav-sub':
        dialog.close(); nav('Subscription'); break;
      case 'notif-open': {
        const refType = el.dataset.refType, refId = Number(el.dataset.refId);
        if (el.dataset.read !== '1') { await api('notifications/read', 'POST', { id }); await refresh(); }
        dialog.close();
        if (refType === 'purchase') { const pr = S.purchases.find(x => x.id === refId); render(); if (pr) paymentForm(pr); }
        else if (refType === 'sale') nav('Sales & Stock');
        else if (refType === 'bin') nav('BIN');
        else if (refType === 'subscription') nav('Subscription');
        else if (refType === 'company' && S.user?.role === 'admin') { render(); if (S.admin.companies.some(c => c.id === refId)) adminCompany(refId); }
        else render();
        break;
      }
      case 'settings-tab': S.settingsTab = el.dataset.value; render(); break;
      case 'lock-settings': S.settingsUnlocked = false; S.pinResetMode = false; render(); toast(t('Settings locked.')); break;
      case 'pin-forgot': S.pinResetMode = true; render(); break;
      case 'pin-back': S.pinResetMode = false; render(); break;
      case 'verify-operator': break;
      case 'plan': planForm(); break;
      case 'auth': S.auth = el.dataset.value; S.recoverStep = 'request'; if (S.auth !== 'recover') S.recoverEmail = ''; render(); break;
      case 'resend-recover': {
        const mail = S.recoverEmail || '';
        if (!mail) { S.recoverStep = 'request'; render(); break; }
        await api('recover/request', 'POST', { email: mail, ...(isAdminPortal ? { portal: 'admin' } : {}) });
        toast(t('Verification code sent to your email.'));
        break;
      }
      case 'logout':
        await api('logout', 'POST'); S.user = null; S.company = null; S.purchases = []; S.sales = []; S.auth = 'login'; S.menu = false; S.period = 'Day';
        S.settingsUnlocked = false; S.pinResetMode = false; S.settingsTab = 'Company'; S.operator = null; S.opPopoverOpen = false; S.modalActor = null;
        render(); break;
    }
  } catch (err) { toast(err.message); }
});
const filterMap = {
  'search': 'query', 'status-filter': 'status', 'filter-from': 'from', 'filter-to': 'to',
  'filter-farmer': 'farmer', 'filter-location': 'location', 'filter-employee': 'employee', 'filter-variety': 'variety'
};
document.addEventListener('input', e => {
  if (e.target.id === 'f-phone' && e.target.form?.id === 'purchase-form') {
    const f = e.target.form;
    const fid = farmerIdFromPhone(e.target.value);
    const pill = document.querySelector('#farmer-id-preview');
    if (pill) {
      pill.style.display = fid ? 'inline-flex' : 'none';
      pill.textContent = t('Farmer ID') + ': ' + fid;
    }
    if (fid && !f.dataset.id) {
      const existing = S.purchases.find(x => (x.farmerId || farmerIdFromPhone(x.phone || '')) === fid);
      if (existing) {
        if (!f.elements.farmer?.value?.trim() && f.elements.farmer) f.elements.farmer.value = existing.farmer;
        if (!f.elements.location?.value?.trim() && f.elements.location) f.elements.location.value = existing.location;
      }
    }
  }
  if (e.target.name === 'actorPin' && e.target.form && e.target.form.dataset?.verifiedActor) {
    e.target.form.dataset.verifiedActor = '';
    syncOperatorPin(e.target.form);
  }
  if (e.target.matches?.('.inst-date, [name="dateDmy"]')) {
    const picker = e.target.parentElement?.querySelector('.inst-date-picker');
    const ymd = dmyToYmd(e.target.value);
    if (picker && ymd) picker.value = ymd;
  }
  if (e.target.closest('#purchase-form')) updateCalc();
  if (e.target.closest('#add-inst-form') || e.target.closest('#edit-inst-form') || e.target.closest('#pay-inst-form')) syncSingleInstallmentForm(e.target.closest('form'));
  if (e.target.closest('#sale-form')) {
    const card = e.target.closest('[data-disp-card]');
    if (card) {
      const f = e.target.closest('#sale-form');
      const bw = +f.elements.bagWeight?.value || +S.company.settings.bagWeight || 65;
      const pr = +f.elements.price?.value || 0;
      if (e.target.classList.contains('disp-weight')) e.target.dataset.manual = e.target.value ? '1' : '';
      if (e.target.classList.contains('disp-value')) e.target.dataset.manual = e.target.value ? '1' : '';
      if (e.target.classList.contains('disp-bags')) {
        const wInp = card.querySelector('.disp-weight');
        if (wInp && !wInp.dataset.manual) wInp.value = Math.round((+e.target.value || 0) * bw * 1000) / 1000 || '';
      }
      const wVal = +(card.querySelector('.disp-weight')?.value || 0);
      const vInp = card.querySelector('.disp-value');
      if (vInp && !vInp.dataset.manual && pr > 0 && wVal > 0 && (e.target.classList.contains('disp-bags') || e.target.classList.contains('disp-weight'))) {
        vInp.value = (Math.round(wVal / 100 * pr * 100) / 100).toFixed(2);
      }
    }
    updateSaleCalc();
  }
  if (e.target.closest('#dispatch-form')) {
    const f = e.target.closest('#dispatch-form');
    const card = f.querySelector('[data-disp-card]');
    if (card) {
      const bw = +f.dataset.bagWeight || +S.company.settings.bagWeight || 65;
      const pr = +f.dataset.price || 0;
      if (e.target.classList.contains('disp-weight')) e.target.dataset.manual = e.target.value ? '1' : '';
      if (e.target.classList.contains('disp-value')) e.target.dataset.manual = e.target.value ? '1' : '';
      if (e.target.classList.contains('disp-bags')) {
        const wInp = card.querySelector('.disp-weight');
        if (wInp && !wInp.dataset.manual) wInp.value = Math.round((+e.target.value || 0) * bw * 1000) / 1000 || '';
      }
      const wVal = +(card.querySelector('.disp-weight')?.value || 0);
      const vInp = card.querySelector('.disp-value');
      if (vInp && !vInp.dataset.manual && pr > 0 && wVal > 0 && (e.target.classList.contains('disp-bags') || e.target.classList.contains('disp-weight'))) {
        vInp.value = (Math.round(wVal / 100 * pr * 100) / 100).toFixed(2);
      }
    }
  }
  if (e.target.id === 'search') { S.query = e.target.value; resultsOnly(); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.name === 'actorPin' && e.target.form) {
    e.preventDefault();
    verifyOperator(e.target.form);
  }
});
document.addEventListener('change', e => {
  const id = e.target.id;
  if (id === 'lang-select') { S.lang = setLang(e.target.value); render(); return; }
  if (id === 'f-sub-plan') { S.selectedSubPlan = e.target.value || ''; render(); return; }
  if (id === 'sub-receipt-file') {
    const file = e.target.files?.[0];
    const prev = document.querySelector('#sub-receipt-preview');
    if (prev) {
      if (!file) prev.textContent = '';
      else if (file.size > 2 * 1024 * 1024) prev.textContent = t('File exceeds 2 MB limit.');
      else prev.textContent = file.name + ' (' + Math.ceil(file.size / 1024) + ' KB)';
    }
    return;
  }
  if (id === 'f-extraKgFeeEnabled') {
    const wrap = document.querySelector('#extra-kg-threshold-wrap');
    const inp = document.querySelector('#f-extraKgThreshold');
    if (wrap) wrap.style.display = e.target.checked ? 'block' : 'none';
    if (inp) { inp.disabled = !e.target.checked; inp.required = e.target.checked; }
    return;
  }
  if (id === 'f-commitCount') {
    const pf = e.target.closest('#purchase-form'), cf = e.target.closest('#commit-form');
    const container = document.querySelector('#commit-rows');
    if (pf) { renderCommitRows(container, e.target.value, purchaseCalcBalancePaise(pf).balance); updateCalc(); }
    else if (cf) {
      const pr = S.purchases.find(x => x.id === Number(cf.dataset.id));
      renderCommitRows(container, e.target.value, pr ? pr.due : 0, pr?.commitments || []);
    }
    return;
  }
  if (id === 'f-farmer') {
    const match = S.purchases.find(p => p.farmer.toLowerCase() === e.target.value.trim().toLowerCase());
    const location = document.querySelector('#f-location'), phone = document.querySelector('#f-phone'), fEmail = document.querySelector('#f-farmerEmail');
    if (match && location && !location.value) location.value = match.location;
    if (match && phone && !phone.value && match.phone) phone.value = match.phone;
    if (match && fEmail && !fEmail.value && match.farmerEmail) fEmail.value = match.farmerEmail;
  }
  if (id === 'chart-range') { S.chartDays = Number(e.target.value); render(); }
  if (e.target.name === 'name' && e.target.closest('#plan-form')) {
    const p = S.admin.plans.find(x => x.name === e.target.value), f = e.target.form;
    if (p) { f.elements.price.value = p.price / 100; f.elements.months.value = p.months; }
  }
  if (id === 'filter-month' && e.target.value) {
    const [y, m] = e.target.value.split('-').map(Number);
    S.from = e.target.value + '-01'; S.to = y + '-' + String(m).padStart(2, '0') + '-' + String(new Date(y, m, 0).getDate()).padStart(2, '0'); render();
  }
  if (filterMap[id]) { S[filterMap[id]] = e.target.value; resultsOnly(); }
  if (e.target.name === 'actedBy' && (e.target.form?.id === 'topbar-op-form' || e.target.form?.id === 'modal-op-form')) {
    if (e.target.form.elements.actorPin) e.target.form.elements.actorPin.value = '';
    syncPopupPinInput(e.target.form);
    if (e.target.form.elements.actorPin && !e.target.form.elements.actorPin.disabled) e.target.form.elements.actorPin.focus();
    return;
  }
  if (e.target.matches?.('.inst-date-picker')) {
    const dmyInput = e.target.parentElement?.querySelector('.inst-date, [name="dateDmy"]');
    if (dmyInput && e.target.value) dmyInput.value = ymdToDmy(e.target.value);
    const pf = e.target.closest('#purchase-form');
    if (pf) updateCalc();
    else syncSingleInstallmentForm(e.target.closest('form'));
    return;
  }
  if (e.target.matches?.('.inst-cc')) {
    e.target.dataset.userCc = e.target.checked ? '1' : '0';
  }
  if (e.target.closest('#add-inst-form') || e.target.closest('#edit-inst-form') || e.target.closest('#pay-inst-form')) syncSingleInstallmentForm(e.target.closest('form'));
  if (e.target.closest('#purchase-form')) updateCalc();
});
document.addEventListener('submit', async e => {
  const f = e.target; if (!(f instanceof HTMLFormElement)) return;
  e.preventDefault();
  const submit = f.querySelector('[type=submit]'), error = f.querySelector('.form-error');
  if (submit.disabled) return;
  submit.disabled = true; if (error) error.innerHTML = '';
  const v = formValues(f);
  try {
    switch (f.id) {
      case 'recover-request-form': {
        if (isAdminPortal) v.portal = 'admin';
        await api('recover/request', 'POST', v);
        S.recoverEmail = String(v.email || '').trim().toLowerCase();
        S.recoverStep = 'verify';
        render();
        toast(t('Verification code sent to your email.'));
        break;
      }
      case 'auth-form': {
        const setupAdmin = isAdminPortal && !S.hasAdmin;
        if ((setupAdmin || S.auth === 'signup' || S.auth === 'recover') && v.password !== v.confirmPassword) {
          throw Error(t('Passwords do not match.'));
        }
        if (setupAdmin) {
          const r = await api('admin/setup', 'POST', v);
          S.hasAdmin = true; S.user = r.user; S.page = 'Admin console'; resetFilters();
          await refresh(); render(); break;
        }
        if (S.auth === 'recover') {
          if (isAdminPortal) v.portal = 'admin';
          await api('recover', 'POST', v);
          S.auth = 'login'; S.recoverStep = 'request'; S.recoverEmail = ''; render();
          toast(t('Password reset. Sign in with your new password.'));
          break;
        }
        if (isAdminPortal && S.auth === 'login') v.portal = 'admin';
        const r = await api(S.auth === 'signup' ? 'signup' : 'login', 'POST', v);
        S.user = r.user; S.page = r.user.role === 'admin' ? 'Admin console' : 'Overview'; resetFilters();
        await refresh(); render(); break;
      }
      case 'topbar-op-form':
      case 'modal-op-form': {
        const actedBy = Number(v.actedBy);
        const actorPin = String(f.elements.actorPin?.value || '').trim();
        const res = await api('team/verify-pin', 'POST', { actedBy, actorPin });
        const verified = { id: res.actor.id, name: res.actor.name, pin: actorPin };
        S.operator = verified;
        const cb = opPopupCallback;
        closeOperatorPopup();
        if (!dialog.open) render();
        else {
          const btnWrap = document.querySelector('.op-trigger-btn');
          if (btnWrap) {
            btnWrap.classList?.add('verified');
            const nameEl = btnWrap.querySelector?.('.op-name');
            if (nameEl) nameEl.textContent = verified.name;
          }
        }
        toast(t('Verified: {name}', { name: verified.name }));
        if (cb) cb(verified);
        break;
      }
      case 'purchase-form': {
        if (!S.operator) {
          openOperatorPopup({
            title: t('Handled by & PIN'),
            forcePrompt: true,
            onVerified: () => syncPurchaseLock(document.querySelector('#purchase-form'))
          });
          break;
        }
        const id = f.dataset.id;
        v.actedBy = S.operator.id;
        v.actorPin = S.operator.pin;
        v.feesApplicable = f.elements.feesApplicable.checked;
        v.ccOnGpv = Boolean(f.elements.ccOnGpv?.checked);
        v.cashApplicable = v.ccOnGpv;
        v.marketFeeRate = f.elements.marketFeeRate.value;
        v.cashPercent = f.elements.cashPercent.value;
        if (v.extraKg === '') v.extraKg = '0';
        v.farmerEmail = (v.farmerEmail || '').trim();
        const original = S.purchases.find(p => p.id === Number(id));
        if (original) v.revision = original.revision;
        v.purchaseAt = original && localInput(original.purchaseAt) === v.purchaseAt ? original.purchaseAt : iso(v.purchaseAt);
        if (!id) {
          const insts = readInstallmentsFromForm(f);
          const { gross, marketFee, gpvCash } = purchaseCalcBalancePaise(f);
          const instGross = insts.reduce((s, x) => s + Math.round(x.amount * 100), 0);
          if (instGross > gross) throw Error(t('Total of all installments cannot exceed Gross Purchase Value (GPV).'));
          const instCC = v.ccOnGpv ? 0 : insts.reduce((s, x) => s + (x.ccApplicable ? Math.round(x.amount * 100 * x.ccPercent / 100) : 0), 0);
          const net = gross - marketFee - (v.ccOnGpv ? gpvCash : instCC);
          const instNet = insts.reduce((s, x) => s + (Math.round(x.amount * 100) - ((!v.ccOnGpv && x.ccApplicable) ? Math.round(x.amount * 100 * x.ccPercent / 100) : 0)), 0);
          if (instNet > net) throw Error(t('Total installments exceed the Net payable amount.'));
          v.installments = insts;
          f.dataset.key ||= crypto.randomUUID(); v.requestKey = f.dataset.key;
        }
        await api('purchases' + (id ? '/' + id : ''), id ? 'PATCH' : 'POST', v);
        dialog.close(); await refresh(); render(); toast(t(id ? 'Purchase updated.' : 'Purchase saved.')); break;
      }
      case 'add-inst-form': {
        const actor = S.modalActor || S.operator;
        if (!actor) { openOperatorPopup({ title: t('Handled by & PIN'), forcePrompt: true, onVerified: a => { S.modalActor = a; } }); break; }
        if (!v.method) throw Error(t('Select Payment Method.'));
        const st = String(v.status || '').trim().toUpperCase();
        if (st !== 'PAID' && st !== 'DUE') throw Error(t('Select Payment Status (PAID or DUE).'));
        const scheduledAt = parseDMYTimeToIso(v.dateDmy, v.timeHm, st === 'PAID' ? t('Paid On Date & Time') : t('Due Date & Time'));
        f.dataset.key ||= (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + '-' + Math.random().toString(36).slice(2));
        const payload = {
          actedBy: actor.id, actorPin: actor.pin, requestKey: f.dataset.key,
          amount: v.amount, method: v.method, status: st, scheduledAt,
          ccApplicable: Boolean(f.elements.ccApplicable?.checked && !f.elements.ccApplicable.disabled),
          ccPercent: f.elements.ccPercent?.value ?? 1, notes: v.notes || ''
        };
        await api('purchases/' + f.dataset.id + '/installments', 'POST', payload);
        await refresh();
        const updated = S.purchases.find(x => x.id === Number(f.dataset.id));
        if (updated) paymentForm(updated); else dialog.close();
        render(); toast(t('Installment saved.')); break;
      }
      case 'edit-inst-form': {
        const actor = S.modalActor || S.operator;
        if (!actor) { openOperatorPopup({ title: t('Handled by & PIN'), forcePrompt: true, onVerified: a => { S.modalActor = a; } }); break; }
        if (!v.method) throw Error(t('Select Payment Method.'));
        const st = String(v.status || '').trim().toUpperCase();
        if (st !== 'PAID' && st !== 'DUE') throw Error(t('Select Payment Status (PAID or DUE).'));
        const scheduledAt = parseDMYTimeToIso(v.dateDmy, v.timeHm, st === 'PAID' ? t('Paid On Date & Time') : t('Due Date & Time'));
        const payload = {
          actedBy: actor.id, actorPin: actor.pin,
          amount: v.amount, method: v.method, status: st, scheduledAt,
          ccApplicable: Boolean(f.elements.ccApplicable?.checked && !f.elements.ccApplicable.disabled),
          ccPercent: f.elements.ccPercent?.value ?? 1, notes: v.notes || ''
        };
        await api('purchases/' + f.dataset.id + '/installments/' + f.dataset.instId, 'PATCH', payload);
        await refresh();
        const updated = S.purchases.find(x => x.id === Number(f.dataset.id));
        if (updated) paymentForm(updated); else dialog.close();
        render(); toast(t('Installment updated.')); break;
      }
      case 'pay-inst-form': {
        const actor = S.modalActor || S.operator;
        if (!actor) { openOperatorPopup({ title: t('Handled by & PIN'), forcePrompt: true, onVerified: a => { S.modalActor = a; } }); break; }
        const scheduledAt = parseDMYTimeToIso(v.dateDmy, v.timeHm, t('Paid On Date & Time'));
        f.dataset.key ||= (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + '-' + Math.random().toString(36).slice(2));
        const payload = {
          actedBy: actor.id, actorPin: actor.pin, requestKey: f.dataset.key,
          amount: v.amount, method: v.method, scheduledAt,
          ccApplicable: Boolean(f.elements.ccApplicable?.checked && !f.elements.ccApplicable.disabled),
          ccPercent: f.elements.ccPercent?.value ?? 1, notes: v.notes || ''
        };
        await api('purchases/' + f.dataset.id + '/installments/' + f.dataset.instId + '/pay', 'PATCH', payload);
        await refresh();
        const updated = S.purchases.find(x => x.id === Number(f.dataset.id));
        if (updated) paymentForm(updated); else dialog.close();
        render(); toast(t('Payment recorded.')); break;
      }
      case 'delete-inst-form': {
        const actor = S.modalActor || S.operator;
        if (!actor) { openOperatorPopup({ title: t('Handled by & PIN'), forcePrompt: true, onVerified: a => { S.modalActor = a; } }); break; }
        await api('purchases/' + f.dataset.id + '/installments/' + f.dataset.instId, 'DELETE', { actedBy: actor.id, actorPin: actor.pin });
        await refresh();
        const updated = S.purchases.find(x => x.id === Number(f.dataset.id));
        if (updated) paymentForm(updated); else dialog.close();
        render(); toast(t('Installment deleted and archived in BIN.')); break;
      }
      case 'delete-purchase-form': {
        const actor = S.modalActor || S.operator;
        if (!actor) { openOperatorPopup({ title: t('Handled by & PIN'), forcePrompt: true, onVerified: a => { S.modalActor = a; } }); break; }
        await api('purchases/' + f.dataset.id, 'DELETE', { actedBy: actor.id, actorPin: actor.pin });
        dialog.close(); await refresh(); render(); toast(t('Purchase deleted and archived in BIN.')); break;
      }
      case 'delete-sale-form': {
        await api('sales/' + f.dataset.id, 'DELETE', {});
        dialog.close(); await refresh(); render(); toast(t('Buyer deleted and archived in BIN.')); break;
      }
      case 'delete-team-form': {
        await api('team/' + f.dataset.id, 'DELETE', {});
        dialog.close(); await refresh(); render(); toast(t('Team member deleted and archived in BIN.')); break;
      }
      case 'payment-form':
        v.paidAt = iso(v.paidAt); f.dataset.key ||= crypto.randomUUID(); v.requestKey = f.dataset.key;
        await api('purchases/' + f.dataset.id + '/payments', 'POST', v); dialog.close(); await refresh(); render(); toast(t('Payment recorded.')); break;
      case 'commit-form': {
        const actor = S.modalActor || S.operator;
        if (!actor) { openOperatorPopup({ title: t('Handled by & PIN'), forcePrompt: true, onVerified: a => { S.modalActor = a; } }); break; }
        await api('purchases/' + f.dataset.id + '/commitment', 'PATCH', { commitments: readCommitmentsFromForm(f), actedBy: actor.id, actorPin: actor.pin });
        dialog.close(); await refresh(); render(); toast(t('Payment commitment updated.')); break;
      }
      case 'sale-form': {
        const id = f.dataset.id;
        const original = S.sales.find(s => s.id === Number(id));
        if (original) v.revision = original.revision;
        v.saleAt = original && localInput(original.saleAt) === v.saleAt ? original.saleAt : iso(v.saleAt);
        if (v.paidAt) v.paidAt = iso(v.paidAt);
        const dispCards = [...f.querySelectorAll('[data-disp-card]')];
        if (dispCards.length) v.dispatches = dispCards.map(readDispatchCard);
        if (!id) { f.dataset.key ||= crypto.randomUUID(); v.requestKey = f.dataset.key; }
        await api('sales' + (id ? '/' + id : ''), id ? 'PATCH' : 'POST', v);
        dialog.close(); await refresh(); render(); toast(t(id ? 'Buyer updated.' : 'Buyer saved.')); break;
      }
      case 'dispatch-form': {
        const saleId = f.dataset.saleId, dispId = f.dataset.dispId;
        const card = f.querySelector('[data-disp-card]');
        const payload = readDispatchCard(card);
        await api('sales/' + saleId + '/dispatches' + (dispId ? '/' + dispId : ''), dispId ? 'PATCH' : 'POST', payload);
        dialog.close(); await refresh(); render(); toast(t(dispId ? 'Dispatch updated.' : 'Dispatch saved.')); break;
      }
      case 'sale-payment-form':
        v.paidAt = iso(v.paidAt); f.dataset.key ||= crypto.randomUUID(); v.requestKey = f.dataset.key;
        await api('sales/' + f.dataset.id + '/payments', 'POST', v); dialog.close(); await refresh(); render(); toast(t('Receipt recorded.')); break;
      case 'team-form':
        await api('team', 'POST', v); dialog.close(); await refresh(); render(); toast(t('Employee added.')); break;
      case 'reset-team-form':
        await api('team/' + f.dataset.id, 'PATCH', v); dialog.close(); toast(t('Password reset.')); break;
      case 'reset-team-pin-form':
        await api('team/' + f.dataset.id, 'PATCH', { pin: v.pin }); dialog.close(); await refresh(); render(); toast(t('Employee PIN updated.')); break;
      case 'settings-form':
        v.varieties = v.varieties.split('\n').map(x => x.trim()).filter(Boolean);
        v.extraKgFeeEnabled = Boolean(f.elements.extraKgFeeEnabled?.checked);
        v.extraKgThreshold = f.elements.extraKgThreshold?.value || (S.company.settings.extraKgThreshold ?? 15);
        await api('settings', 'PUT', v); await refresh(); render(); toast(t('Settings saved.')); break;
      case 'admin-company-form':
        v.expires = iso(v.expires); v.active = f.elements.active.checked;
        await api('admin/companies/' + f.dataset.id, 'PATCH', v); dialog.close(); await refresh(); render(); toast(t('Subscription updated.')); break;
      case 'admin-reset-owner-form':
        await api('admin/companies/' + f.dataset.id + '/reset-owner-password', 'POST', v); dialog.close(); toast(t('Owner password reset.')); break;
      case 'admin-notify-form':
        await api('admin/notifications', 'POST', v); dialog.close(); await refresh(); render(); toast(t('Notification sent.')); break;
      case 'email-settings-form':
        v.autoPaymentAlerts = f.elements.autoPaymentAlerts.checked;
        v.autoFestivalGreetings = f.elements.autoFestivalGreetings.checked;
        await api('admin/email-settings', 'PUT', v); dialog.close(); await refresh(); render(); toast(t('Email settings saved.')); break;
      case 'plan-form':
        await api('admin/plans', 'POST', v); dialog.close(); await refresh(); render(); toast(t('Plan saved.')); break;
      case 'manual-sub-pay-form': {
        const plan = String(v.plan || S.selectedSubPlan || '').trim();
        if (!plan) throw Error(t('Select a subscription plan (Monthly, 6 Months, or Annually).'));
        const fileInp = f.querySelector('#sub-receipt-file');
        const file = fileInp?.files?.[0];
        if (!file) throw Error(t('Upload your payment screenshot or receipt.'));
        if (file.size > 2 * 1024 * 1024) throw Error(t('Receipt file must be 2 MB or smaller.'));
        const dataUrl = await readFileAsBase64(file);
        f.dataset.key ||= (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + '-' + Math.random().toString(36).slice(2));
        await api('subscription/payments', 'POST', {
          plan,
          paymentMode: v.paymentMode,
          utrNumber: v.utrNumber,
          paidAt: iso(v.paidAt),
          notes: v.notes || '',
          receiptName: file.name,
          receiptMime: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/png'),
          receiptBase64: dataUrl,
          requestKey: f.dataset.key
        });
        f.reset(); delete f.dataset.key; S.selectedSubPlan = '';
        await refresh(); render(); toast(t('Payment proof submitted for admin verification.')); break;
      }
      case 'admin-bank-form':
        await api('admin/bank-details', 'PUT', v); dialog.close(); await refresh(); render(); toast(t('Bank details saved.')); break;
      case 'admin-approve-pay-form': {
        const days = Number(f.dataset.days || 30);
        await api('admin/subscription-payments/' + f.dataset.id + '/approve', 'PATCH', { adminNote: v.adminNote || '' });
        dialog.close(); await refresh(); render(); toast(t('Payment approved. Subscription extended by {days} days.', { days })); break;
      }
      case 'admin-reject-pay-form':
        await api('admin/subscription-payments/' + f.dataset.id + '/reject', 'PATCH', { adminNote: v.adminNote || '' });
        dialog.close(); await refresh(); render(); toast(t('Payment rejected.')); break;
      case 'pin-setup-form':
        if (v.pin !== v.confirmPin) throw Error(t('PINs do not match.'));
        await api('settings/pin', 'PUT', { pin: v.pin });
        S.settingsUnlocked = true; S.pinResetMode = false; await refresh(); render(); toast(t('Trader PIN saved.')); break;
      case 'pin-verify-form':
        await api('settings/pin/verify', 'POST', { pin: v.pin });
        S.settingsUnlocked = true; S.pinResetMode = false; render(); toast(t('Settings unlocked.')); break;
      case 'pin-reset-form':
        if (v.pin !== v.confirmPin) throw Error(t('PINs do not match.'));
        await api('settings/pin/reset', 'POST', { accountPassword: v.accountPassword, pin: v.pin });
        S.settingsUnlocked = true; S.pinResetMode = false; await refresh(); render(); toast(t('Trader PIN saved.')); break;
      case 'pin-change-form':
        if (v.pin !== v.confirmPin) throw Error(t('PINs do not match.'));
        await api('settings/pin', 'PUT', { currentPin: v.currentPin, pin: v.pin });
        f.reset(); toast(t('Trader PIN saved.')); break;
    }
  } catch (err) {
    if (err.status === 409 && f.id === 'purchase-form' && f.dataset.id) {
      await refresh(); dialog.close(); render(); toast(err.message); return;
    }
    if (error) error.innerHTML = '<div class="error">' + esc(err.message) + '</div>';
    else toast(err.message);
  } finally { submit.disabled = false; }
});
document.querySelector('#modal').addEventListener('click', e => {
  if (e.target === dialog) {
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  }
});
async function init() {
  try {
    try { S.hasAdmin = (await api('meta')).hasAdmin; } catch { }
    try { S.user = (await api('me')).user; }
    catch (e) { if (e.status !== 401) throw e; }
    if (S.user) {
      if (S.user.role === 'admin') S.page = 'Admin console';
      if (!isAdminPortal || S.user.role === 'admin') await refresh();
    }
    render();
  } catch (e) {
    app.innerHTML = '<div class="loading"><b>' + esc(t('Unable to open workspace.')) + '</b><p>' + esc(e.message) + '</p></div>';
  }
}
window.addEventListener('focus', async () => {
  if (S.user && !dialog.open && S.page === 'Overview') {
    try { await refresh(); render(); } catch (e) { toast(e.message); }
  }
});
init();
