/**
 * Fast Chat — client logic
 * Firebase Realtime Database + Email/Password Auth.
 */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {
  getDatabase,
  ref,
  onValue,
  onChildAdded,
  push,
  set,
  update,
  remove,
  get,
  onDisconnect,
  serverTimestamp,
  query,
  limitToLast,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js';
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  signOut,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';

import { firebaseConfig } from './firebase-config.js';
import { t, initLang, getLang, setLang, applyI18n } from './i18n.js?v=8';
import { ROOMS } from './rooms.js';

const configured = firebaseConfig && firebaseConfig.databaseURL && firebaseConfig.apiKey;

let app = null;
let db = null;
let auth = null;

if (configured) {
  app = initializeApp(firebaseConfig);
  db = getDatabase(app);
  auth = getAuth(app);
}

const els = {};
const state = {
  user: null,
  roomId: null,
  messages: {},
  typing: {},
  presence: {},
  status: 'connecting',
  unsubMessages: null,
  unsubTyping: null,
  unsubPresence: null,
  unsubStatus: null,
  typingTimer: null,
  toastTimer: null,
  lastTypingSent: 0,
  sending: false,
  search: '',
  roomsMeta: {},
  presenceAll: null,
  unread: 0,
  unsubRooms: null,
  unsubPresenceAll: null,
  newMarker: 0,
  draftTimer: null,
  palIndex: 0,
  palItems: [],
  recentEmoji: [],
  mentioned: false,
};

const MAX_CHARS = 1000;
const MAX_IMAGE_CHARS = 900000;
const BUBBLE_LIMIT = 200;
const FALLBACK_NAME = 'Guest';
const SIGNUP_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const IP_SALT = 'fastchat-signup-v1';

const ROOM_LIST = Array.isArray(ROOMS) ? ROOMS.filter((r) => r && r.id) : [];
if (!ROOM_LIST.length) ROOM_LIST.push({ id: 'lobby', name: 'Lobby', zh: '大厅' });
const ROOM_MAP = new Map(ROOM_LIST.map((r) => [r.id, r]));

function $(id) {
  return document.getElementById(id);
}

function cacheEls() {
  [
    'setup', 'authView', 'authForm', 'emailInput', 'passwordInput', 'authError',
    'loginBtn', 'registerBtn', 'resetBtn', 'authSettings', 'settingsBtn', 'app', 'scrim',
    'sidebar', 'myAvatar', 'myName', 'editName', 'logoutBtn', 'statusDot',
    'roomList', 'connText', 'openSidebar', 'roomTitle', 'roomMeta', 'typing',
    'notifyBtn', 'shareBtn', 'messages', 'composer', 'input', 'sendBtn', 'imageBtn',
    'imageInput', 'toasts', 'lightbox', 'lightboxImg', 'nameModal', 'nameForm', 'nameInput',
    'toast', 'settingsModal', 'setLangEn', 'setLangZh',
    'homeView', 'homeMenu', 'homeSearchBtn', 'homeSub', 'heroTitle', 'homeChatBtn',
    'homeGamesBtn', 'statRooms', 'statOnline', 'statMsgs', 'statGames', 'homeRooms',
    'homeAllRooms', 'recentList', 'searchBtn', 'searchBar', 'searchInput', 'searchCount',
    'searchClose', 'newPill', 'emojiBtn', 'emojiPop',
    'palette', 'paletteInput', 'paletteList', 'paletteBtn', 'homePaletteBtn',
    'dropZone', 'soundBtn', 'notifySwitch', 'chatMain',
  ].forEach((id) => { els[id] = $(id); });
}

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUrl(u) {
  return typeof u === 'string' && /^https?:\/\//i.test(u) ? u : '';
}

function safeDataUrl(u) {
  return /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(u) ? u : '';
}

function imageSrc(b64) {
  if (!b64 || typeof b64 !== 'string') return '';
  if (b64.startsWith('data:image/')) return safeDataUrl(b64);
  if (b64.startsWith('/9j/')) return 'data:image/jpeg;base64,' + b64;
  if (b64.startsWith('iVBOR')) return 'data:image/png;base64,' + b64;
  if (b64.startsWith('R0lGOD')) return 'data:image/gif;base64,' + b64;
  if (b64.startsWith('UklGR')) return 'data:image/webp;base64,' + b64;
  return '';
}

function initial(name) {
  const s = String(name || '?').trim();
  return s ? s[0].toUpperCase() : '?';
}

function avatarColor(seed) {
  let h = 0;
  for (const ch of String(seed || 'x')) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 62% 46%)`;
}

function fmtTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(getLang() === 'zh' ? 'zh-CN' : 'en-US', { hour: '2-digit', minute: '2-digit' });
}

function dayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function fmtDay(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const y = new Date(now.getTime() - 86400000);
  if (dayKey(ts) === dayKey(now.getTime())) return t('day.today');
  if (dayKey(ts) === dayKey(y.getTime())) return t('day.yesterday');
  return d.toLocaleDateString(getLang() === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric' });
}

/* ---------- rooms come from assets/rooms.js ---------- */

function roomConfig(id) {
  return ROOM_MAP.get(id) || null;
}

function isKnownRoom(id) {
  return ROOM_MAP.has(id);
}

/** English name, used when writing a new room record. */
function roomEnglishName(id) {
  const r = roomConfig(id);
  return r ? r.name : id;
}

/** Label shown for a room, following the UI language. */
function roomLabel(id) {
  const r = roomConfig(id);
  if (!r) return id;
  return getLang() === 'zh' && r.zh ? r.zh : r.name;
}

/* ---------- read markers (per room, local) ---------- */

function seenKey(id) { return 'fastchat.seen.' + id; }

function seenAt(id) {
  try { return Number(localStorage.getItem(seenKey(id))) || 0; } catch (e) { return 0; }
}

const seenWrites = {};

function markSeen(id, force) {
  if (!id) return;
  const now = Date.now();
  if (!force && seenWrites[id] && now - seenWrites[id] < 1500) return;
  seenWrites[id] = now;
  try { localStorage.setItem(seenKey(id), String(now)); } catch (e) { /* ignore */ }
}

/** Rooms with something new since the last visit. */
function roomHasUnread(id) {
  if (!state.user || !state.roomsMeta) return false;
  if (id === state.roomId) return false;
  const meta = state.roomsMeta[id] || {};
  if (!meta.lastAt) return false;
  if (meta.lastBy && meta.lastBy === myName()) return false;
  return meta.lastAt > seenAt(id);
}

/* ---------- drafts (per room, local) ---------- */

function draftKey(id) { return 'fastchat.draft.' + id; }

function draftFor(id) {
  try { return localStorage.getItem(draftKey(id)) || ''; } catch (e) { return ''; }
}

function saveDraft() {
  if (!state.roomId) return;
  clearTimeout(state.draftTimer);
  const id = state.roomId;
  const value = els.input.value;
  state.draftTimer = setTimeout(() => {
    try {
      if (value.trim()) localStorage.setItem(draftKey(id), value);
      else localStorage.removeItem(draftKey(id));
    } catch (e) { /* ignore */ }
  }, 260);
}

function clearDraft(id) {
  clearTimeout(state.draftTimer);
  try { localStorage.removeItem(draftKey(id)); } catch (e) { /* ignore */ }
}

/* ---------- notification sound ---------- */

let audioCtx = null;

function soundEnabled() {
  try { return localStorage.getItem('fastchat.sound') !== 'off'; } catch (e) { return true; }
}

function blip() {
  if (!soundEnabled()) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const t0 = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, t0);
    osc.frequency.exponentialRampToValueAtTime(920, t0 + 0.11);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.11, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.26);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.28);
  } catch (e) { /* audio is a bonus, never fail the message */ }
}

/* ---------- chat transcript download ---------- */

function exportChat() {
  const all = Object.values(state.messages || {}).sort((a, b) => (a.ts || 0) - (b.ts || 0));
  if (!all.length) { toast(t('toast.export.empty')); return; }
  const locale = getLang() === 'zh' ? 'zh-CN' : 'en-US';
  const lines = [
    'Fast Chat — ' + roomLabel(state.roomId || ''),
    new Date().toLocaleString(locale),
    '',
  ];
  all.forEach((m) => {
    const when = new Date(m.ts || Date.now()).toLocaleString(locale);
    lines.push('[' + when + '] ' + (m.name || '?') + ': ' + (m.img ? '[image]' : (m.text || '')));
  });
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'fastchat-' + (state.roomId || 'chat') + '-' + new Date().toISOString().slice(0, 10) + '.txt';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast(t('toast.exported'));
}

/* ---------- @mentions ---------- */

function mentionsMe(text) {
  const me = myName();
  if (!me || !text) return false;
  return String(text).toLowerCase().indexOf('@' + me.toLowerCase()) >= 0;
}

function mentionize(html) {
  return html.replace(/(^|[\s(])@([A-Za-z0-9_.\-\u4e00-\u9fa5]{1,16})/g, (m, pre, name) => (
    pre + '<span class="mention">@' + name + '</span>'
  ));
}

function toast(msg, ms = 2200) {
  clearTimeout(state.toastTimer);
  els.toast.textContent = msg;
  els.toast.hidden = false;
  requestAnimationFrame(() => els.toast.classList.add('show'));
  state.toastTimer = setTimeout(() => {
    els.toast.classList.remove('show');
    setTimeout(() => { els.toast.hidden = true; }, 220);
  }, ms);
}

function floatToast(text, who) {
  const box = document.createElement('div');
  box.className = 'toast-item';
  box.innerHTML = `<b>${escapeHtml(who || t('msg.someone'))}</b><span>${escapeHtml(text)}</span>`;
  box.addEventListener('click', () => {
    box.remove();
    if (els.app.hidden) return;
    scrollToBottom(true);
  });
  els.toasts.appendChild(box);
  requestAnimationFrame(() => box.classList.add('show'));
  setTimeout(() => {
    box.classList.remove('show');
    setTimeout(() => box.remove(), 240);
  }, 3600);
}

function openModal(id) {
  const m = document.getElementById(id);
  if (m) m.hidden = false;
}

function closeModal(id) {
  const m = document.getElementById(id);
  if (m) m.hidden = true;
}

function setStatus(mode) {
  state.status = mode;
  if (els.statusDot) els.statusDot.dataset.state = mode;
  if (els.connText) {
    els.connText.dataset.i18n =
      mode === 'online' ? 'status.online' : mode === 'offline' ? 'status.offline' : 'status.connecting';
    els.connText.textContent = t(els.connText.dataset.i18n);
  }
}

function updateLangUI() {
  const zh = getLang() === 'zh';
  if (els.setLangZh) els.setLangZh.className = zh ? 'primary' : 'ghost';
  if (els.setLangEn) els.setLangEn.className = zh ? 'ghost' : 'primary';
  document.documentElement.lang = zh ? 'zh-CN' : 'en';
}

function syncInputHint() {
  if (!els.input) return;
  const short = window.matchMedia('(max-width: 720px)').matches;
  els.input.placeholder = t(short ? 'ph.input.short' : 'ph.input');
}

function applyLangToUi() {
  applyI18n();
  updateLangUI();
  refreshNotifyBtn();
  setStatus(state.status || 'connecting');
  if (els.app.hidden) {
    document.title = t('title.login');
    return;
  }
  renderMe();
  renderRooms();
  renderPresence();
  renderMessages();
  renderTyping();
  renderHome();
  syncInputHint();
  refreshSettings();
  if (els.palette && !els.palette.hidden) renderPalette(els.paletteInput.value);
}

function onSetLang(lang) {
  if (getLang() !== lang) {
    setLang(lang);
    applyLangToUi();
  }
  closeModal('settingsModal');
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isEmail(v) {
  return EMAIL_RE.test(String(v || '').trim());
}

function authError(msg) {
  if (!msg) {
    els.authError.hidden = true;
    els.authError.textContent = '';
    return;
  }
  els.authError.hidden = false;
  els.authError.textContent = msg;
}

function authMessage(code) {
  const map = {
    'auth/invalid-email': 'err.invalid.email',
    'auth/missing-password': 'err.missing.password',
    'auth/weak-password': 'err.weak.password',
    'auth/email-already-in-use': 'err.email.in.use',
    'auth/user-not-found': 'err.user.notfound',
    'auth/wrong-password': 'err.wrong.password',
    'auth/invalid-credential': 'err.invalid.credential',
    'auth/too-many-requests': 'err.too.many',
    'auth/network-request-failed': 'err.network',
    'auth/operation-not-allowed': 'err.not.allowed',
  };
  return map[code] ? t(map[code]) : t('err.signin.failed', { msg: t('err.unknown') });
}

function setAuthBusy(busy, which) {
  els.loginBtn.disabled = busy;
  els.registerBtn.disabled = busy;
  els.resetBtn.disabled = busy;
  if (busy) {
    els.authForm.dataset.busy = which;
    if (which === 'signin') els.loginBtn.textContent = t('btn.signin.busy');
    if (which === 'create') els.registerBtn.textContent = t('btn.signin.busy');
    if (which === 'reset') els.resetBtn.textContent = t('btn.signin.busy');
  } else {
    els.authForm.dataset.busy = '';
    els.loginBtn.textContent = t('btn.signin');
    els.registerBtn.textContent = t('btn.create');
    els.resetBtn.textContent = t('btn.forgot');
  }
}

function emailPrefix() {
  const email = (state.user && state.user.email) || els.emailInput.value || '';
  return String(email).split('@')[0].replace(/[^\w.\-]/g, '').slice(0, 16);
}

function sha256Hex(text) {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then((buf) => {
    let out = '';
    new Uint8Array(buf).forEach((b) => { out += b.toString(16).padStart(2, '0'); });
    return out;
  });
}

/** Hash of the visitor IP, so the raw address is never stored. */
async function clientIpHash() {
  try {
    const res = await fetch('https://api64.ipify.org?format=json', { cache: 'no-store' });
    if (!res.ok) return '';
    const data = await res.json();
    const ip = String((data && data.ip) || '').trim();
    if (!ip) return '';
    return await sha256Hex(IP_SALT + ip);
  } catch (e) {
    return '';
  }
}

/** One new account per network per week. */
async function signupGate() {
  const key = await clientIpHash();
  if (!key) return { ok: true, key: '' };
  try {
    const snap = await get(ref(db, `signupLimits/${key}`));
    const at = snap.exists() ? Number((snap.val() || {}).at) || 0 : 0;
    const until = at + SIGNUP_WINDOW_MS;
    if (at && Date.now() < until) return { ok: false, key, until };
  } catch (e) { /* cannot check — do not block */ }
  return { ok: true, key };
}

function signupBlockedMessage(until) {
  const zh = getLang() === 'zh';
  const date = new Date(until).toLocaleDateString(zh ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric' });
  return zh
    ? `这个网络最近已经注册过账号了，${date} 之后才能再注册。`
    : `This network already created an account recently. You can create another one after ${date}.`;
}

async function doSignIn() {
  const email = els.emailInput.value.trim();
  const password = els.passwordInput.value;
  if (!isEmail(email)) { authError(t('err.email.format')); return; }
  if (!password) { authError(t('err.missing.password')); return; }
  authError('');
  setAuthBusy(true, 'signin');
  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    authError(authMessage(err.code));
  } finally {
    setAuthBusy(false);
  }
}

async function doRegister() {
  const email = els.emailInput.value.trim();
  const password = els.passwordInput.value;
  if (!isEmail(email)) { authError(t('err.email.format')); return; }
  if (password.length < 6) { authError(t('err.password.length')); return; }
  authError('');
  setAuthBusy(true, 'create');
  try {
    const gate = await signupGate();
    if (!gate.ok) {
      authError(signupBlockedMessage(gate.until));
      return;
    }
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    const fallback = email.split('@')[0].slice(0, 16) || FALLBACK_NAME;
    await updateProfile(cred.user, { displayName: fallback });
    try { localStorage.setItem('fastchat.name', fallback); } catch (e) { /* ignore */ }
    if (gate.key) {
      await set(ref(db, `signupLimits/${gate.key}`), { at: Date.now(), uid: cred.user.uid }).catch(() => {});
    }
  } catch (err) {
    authError(authMessage(err.code));
  } finally {
    setAuthBusy(false);
  }
}

async function doReset() {
  const email = els.emailInput.value.trim();
  if (!isEmail(email)) { authError(t('err.reset.first')); return; }
  authError('');
  setAuthBusy(true, 'reset');
  try {
    await sendPasswordResetEmail(auth, email);
    authError(t('reset.sent', { email }));
  } catch (err) {
    authError(authMessage(err.code));
  } finally {
    setAuthBusy(false);
  }
}

/** No random names: saved nickname → account display name → email prefix → Guest. */
function myName() {
  let saved = '';
  try { saved = localStorage.getItem('fastchat.name') || ''; } catch (e) { /* ignore */ }
  const fromAuth = state.user && state.user.displayName ? state.user.displayName : '';
  return (saved || fromAuth || emailPrefix() || FALLBACK_NAME).slice(0, 16);
}

function renderMe() {
  const name = myName();
  els.myName.textContent = name;
  els.myAvatar.textContent = initial(name);
  els.myAvatar.style.background = avatarColor(name);
}

async function saveName(name) {
  const clean = String(name || '').trim().slice(0, 16);
  if (!clean) return;
  try { localStorage.setItem('fastchat.name', clean); } catch (e) { /* ignore */ }
  if (state.user) {
    try { await updateProfile(state.user, { displayName: clean }); } catch (e) { /* ignore */ }
  }
  renderMe();
  if (state.roomId && state.user) {
    touchPresence(state.roomId);
    const p = ref(db, `presence/${state.roomId}/${state.user.uid}`);
    update(p, { name: clean, at: serverTimestamp() }).catch(() => {});
  }
}

function touchPresence(roomId) {
  if (!state.user || !roomId) return;
  const p = ref(db, `presence/${roomId}/${state.user.uid}`);
  set(p, { name: myName(), at: serverTimestamp() }).catch(() => {});
  onDisconnect(p).remove().catch(() => {});
}

function ensureRoom(roomId) {
  const title = roomEnglishName(roomId);
  get(ref(db, `rooms/${roomId}/info`)).then((snap) => {
    if (!snap.exists()) {
      set(ref(db, `rooms/${roomId}/info`), {
        name: title,
        createdBy: myName(),
        createdAt: serverTimestamp(),
      }).catch(() => {});
    }
  }).catch(() => {});

  get(ref(db, `roomList/${roomId}`)).then((snap) => {
    if (!snap.exists()) {
      set(ref(db, `roomList/${roomId}`), {
        name: title,
        createdBy: myName(),
        lastAt: Date.now(),
      }).catch(() => {});
    }
  }).catch(() => {});
}

/** Online people in one room — prefers the room-wide subscription. */
function presenceCount(roomId) {
  const all = state.presenceAll;
  if (all && all[roomId]) return Object.keys(all[roomId] || {}).length;
  return Object.keys((state.presence && state.presence[roomId]) || {}).length;
}

/** Unique people online across every room. */
function onlineTotal() {
  const all = state.presenceAll;
  if (!all) {
    return Object.keys((state.presence && state.presence[state.roomId]) || {}).length;
  }
  const seen = new Set();
  Object.keys(all).forEach((rid) => Object.keys(all[rid] || {}).forEach((uid) => seen.add(uid)));
  return seen.size;
}

function roomPreview(roomId) {
  const meta = state.roomsMeta[roomId] || {};
  if (!meta.last) return t('home.room.empty');
  const who = meta.lastBy ? meta.lastBy + ': ' : '';
  return who + meta.last;
}

function roomFoot(roomId) {
  const n = presenceCount(roomId);
  const people = n > 1 ? t('home.room.people', { n }) : t('home.room.alone');
  return `<span><span class="room-dot"${n ? '' : ' hidden'}></span>${escapeHtml(people)}</span>`;
}

function renderHomeRooms() {
  if (!els.homeRooms) return;
  els.homeRooms.textContent = '';
  ROOM_LIST.forEach((room) => {
    const id = room.id;
    const meta = state.roomsMeta[id] || {};
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'room-card' + (roomHasUnread(id) ? ' unread' : '');
    card.dataset.room = id;
    const when = meta.lastAt ? fmtTime(meta.lastAt) : '';
    card.innerHTML = `
      <span class="room-card-top">
        <strong>${escapeHtml(roomLabel(id))}</strong>
        ${roomHasUnread(id) ? '<span class="unread-dot"></span>' : ''}
        <span class="room-dot"${presenceCount(id) ? '' : ' hidden'}></span>
      </span>
      <span class="room-card-preview">${escapeHtml(roomPreview(id))}</span>
      <span class="room-card-foot">${roomFoot(id)}<time>${escapeHtml(when)}</time></span>`;
    card.addEventListener('click', () => joinRoom(id));
    els.homeRooms.appendChild(card);
  });
}

function renderRecent() {
  if (!els.recentList) return;
  els.recentList.textContent = '';
  ROOM_LIST.forEach((room) => {
    const id = room.id;
    const meta = state.roomsMeta[id] || {};
    const unread = roomHasUnread(id);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'room-item recent-item' + (id === state.roomId ? ' active' : '') + (unread ? ' unread' : '');
    btn.dataset.room = id;
    btn.innerHTML = `
      <span class="room-line">
        <span class="room-name">${escapeHtml(roomLabel(id))}</span>
        ${unread ? '<span class="unread-dot"></span>' : ''}
        <span class="room-dot"${presenceCount(id) ? '' : ' hidden'}></span>
      </span>
      <span class="room-preview">${escapeHtml(roomPreview(id))}</span>`;
    btn.addEventListener('click', () => joinRoom(id));
    els.recentList.appendChild(btn);
  });
}

function renderHome() {
  if (!els.homeView) return;
  const name = myName();
  if (els.heroTitle) els.heroTitle.textContent = t('home.greeting', { name });
  if (els.homeSub) els.homeSub.textContent = t('home.sub', { name });
  if (els.statRooms) els.statRooms.textContent = String(ROOM_LIST.length);
  if (els.statOnline) els.statOnline.textContent = String(onlineTotal());
  if (els.statMsgs) els.statMsgs.textContent = String(Object.keys(state.messages || {}).length);
  if (els.statGames) els.statGames.textContent = String(window.__gameCount || 0);
  renderHomeRooms();
  renderRecent();
}

function renderRooms() {
  els.roomList.innerHTML = '';
  ROOM_LIST.forEach((room) => {
    const id = room.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    const unread = roomHasUnread(id);
    btn.className = 'room-item' + (id === state.roomId ? ' active' : '') + (unread ? ' unread' : '');
    btn.dataset.room = id;
    const count = presenceCount(id);
    btn.innerHTML = `
      <span class="room-name">${escapeHtml(roomLabel(id))}</span>
      ${unread ? '<span class="unread-dot"></span>' : ''}
      <span class="room-dot" ${count ? '' : 'hidden'}></span>`;
    btn.addEventListener('click', () => joinRoom(id));
    els.roomList.appendChild(btn);
  });
}

function renderPresence() {
  if (!state.roomId) return;
  const row = state.presence[state.roomId] || {};
  const n = Object.keys(row).length;
  const online = n <= 1 ? t('presence.alone') : t('presence.online', { n });
  const title = roomLabel(state.roomId);
  els.roomMeta.textContent = `${title} · ${online}`;
  els.roomTitle.textContent = title;
  document.title = `${title} · Fast Chat`;
}

function renderTyping() {
  const row = state.typing[state.roomId] || {};
  const now = Date.now();
  const uid = state.user && state.user.uid;
  const names = Object.values(row)
    .filter((v) => v && now - (v.at || 0) < 6000 && v.uid !== uid)
    .map((v) => v.name || t('msg.someone'));
  if (!names.length) {
    els.typing.textContent = '';
    return;
  }
  els.typing.textContent = names.length === 1
    ? t('typing.one', { name: names[0] })
    : t('typing.many', { a: names[0], b: names[1] });
}

const COPY_ICO = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="8.8" y="8.8" width="10.4" height="10.4" rx="2.4"/><path d="M15.2 5.6a2 2 0 0 0-2-1.6H7.2a2.4 2.4 0 0 0-2.4 2.4v6a2 2 0 0 0 1.6 2"/></svg>';

/** Turn bare links into safe anchors (input is already HTML-escaped). */
function linkify(escaped) {
  return escaped.replace(/(https?:\/\/[^\s<]+|www\.[^\s<]+)/g, (m) => {
    const href = m.indexOf('www.') === 0 ? 'http://' + m : m;
    return `<a href="${href}" target="_blank" rel="noopener noreferrer nofollow">${m}</a>`;
  });
}

/** Wrap search hits in <mark>. Input is HTML-escaped text. */
function highlight(escaped) {
  if (!state.search) return escaped;
  const safe = state.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  try {
    return escaped.replace(new RegExp(safe, 'gi'), (m) => `<mark>${m}</mark>`);
  } catch (e) {
    return escaped;
  }
}

function bubbleHtml(msg, grouped) {
  const mine = msg.uid === (state.user && state.user.uid);
  const name = msg.name || t('msg.someone');
  const img = imageSrc(msg.img) || safeUrl(msg.img);
  const text = mentionize(linkify(highlight(escapeHtml(msg.text || ''))));
  const pings = !mine && mentionsMe(msg.text);
  return `
    <div class="msg ${mine ? 'mine' : ''}${grouped ? ' grouped' : ''}${pings ? ' mentioned' : ''}">
      <span class="avatar" style="background:${avatarColor(name)}">${escapeHtml(initial(name))}</span>
      <div class="msg-body">
        <div class="msg-meta">
          <span class="who">${mine ? t('msg.you') : escapeHtml(name)}</span>
          <span>${fmtTime(msg.ts)}</span>
        </div>
        ${img ? `<img class="msg-img" src="${img}" alt="${t('alt.image')}" loading="lazy" data-full="${img}" />` : ''}
        ${text ? `<div class="bubble">${text}</div>
          <button class="msg-copy" type="button" title="${t('hint.copy')}" aria-label="${t('hint.copy')}" data-copy="${escapeHtml(msg.text || '')}">${COPY_ICO}</button>` : ''}
      </div>
    </div>`;
}

function paintMessages() {
  const all = Object.values(state.messages).sort((a, b) => (a.ts || 0) - (b.ts || 0));
  const rows = state.search
    ? all.filter((m) => (m.text || '').toLowerCase().includes(state.search))
    : all;
  els.messages.innerHTML = '';
  if (els.statMsgs) els.statMsgs.textContent = String(all.length);
  if (els.searchCount) {
    els.searchCount.textContent = state.search
      ? (rows.length
        ? t(rows.length === 1 ? 'search.count.one' : 'search.count', { n: rows.length })
        : t('search.none'))
      : '';
  }

  if (!rows.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.innerHTML = state.search
      ? `<strong>${t('search.none')}</strong><span>${escapeHtml(state.search)}</span>`
      : `<strong>${t('empty.title')}</strong><span>${t('empty.sub')}</span>`;
    els.messages.appendChild(empty);
    return;
  }

  let lastDay = '';
  let prevUid = '';
  let prevTs = 0;
  let markerDone = !!state.search || !state.newMarker;

  rows.forEach((m) => {
    const ts = m.ts || Date.now();
    if (!markerDone && ts > state.newMarker) {
      markerDone = true;
      const div = document.createElement('div');
      div.className = 'unread-divider';
      div.textContent = t('divider.new');
      els.messages.appendChild(div);
      prevUid = '';
    }
    const dk = dayKey(ts);
    if (dk !== lastDay) {
      lastDay = dk;
      const sep = document.createElement('div');
      sep.className = 'day';
      sep.textContent = fmtDay(ts);
      els.messages.appendChild(sep);
      prevUid = '';
    }
    const grouped = prevUid === m.uid && ts - prevTs < 300000;
    const wrap = document.createElement('div');
    wrap.innerHTML = bubbleHtml(m, grouped);
    els.messages.appendChild(wrap.firstElementChild);
    prevUid = m.uid;
    prevTs = ts;
  });
}

function scrollToBottom(smooth) {
  els.messages.scrollTo({ top: els.messages.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
}

function nearBottom() {
  const el = els.messages;
  return el.scrollHeight - el.scrollTop - el.clientHeight < 120;
}

function renderMessages() {
  paintMessages();
  scrollToBottom(false);
}

function onNewMessage() {
  const stick = nearBottom();
  paintMessages();
  if (stick) scrollToBottom(true);
}

function stopMessages() {
  if (state.unsubMessages) { state.unsubMessages(); state.unsubMessages = null; }
  if (state.unsubTyping) { state.unsubTyping(); state.unsubTyping = null; }
  if (state.unsubPresence) { state.unsubPresence(); state.unsubPresence = null; }
}

function joinRoom(roomId, opts) {
  if (!roomId || !isKnownRoom(roomId)) return;
  const go = !opts || opts.go !== false;
  if (state.roomId && state.user) {
    remove(ref(db, `presence/${state.roomId}/${state.user.uid}`)).catch(() => {});
    remove(ref(db, `typing/${state.roomId}/${state.user.uid}`)).catch(() => {});
  }

  if (state.roomId) markSeen(state.roomId);
  state.newMarker = seenAt(roomId);
  state.roomId = roomId;
  state.messages = {};
  state.typing = {};
  state.search = '';
  state.unread = 0;
  state.mentioned = false;
  if (els.searchBar) els.searchBar.hidden = true;
  if (els.searchInput) els.searchInput.value = '';
  showNewPill();
  try { localStorage.setItem('fastchat.room', roomId); } catch (e) { /* ignore */ }
  if (location.hash.slice(1) !== roomId) history.replaceState(null, '', '#' + roomId);

  els.input.value = draftFor(roomId);
  autoGrow();

  ensureRoom(roomId);
  renderRooms();
  renderPresence();
  renderMessages();
  stopMessages();

  const msgsQ = query(ref(db, `rooms/${roomId}/messages`), limitToLast(BUBBLE_LIMIT));
  state.unsubMessages = onChildAdded(msgsQ, (snap) => {
    const val = snap.val() || {};
    const msg = {
      id: snap.key,
      uid: val.uid,
      name: val.name,
      text: val.text || '',
      img: val.img || '',
      ts: val.ts || Date.now(),
    };
    const isNew = !state.messages[msg.id];
    state.messages[msg.id] = msg;
    if (isNew) {
      const foreign = msg.uid !== (state.user && state.user.uid);
      const wasNear = nearBottom();
      onNewMessage();
      if (foreign) {
        const pinged = mentionsMe(msg.text);
        if (!wasNear) {
          floatToast(msg.img ? t('preview.image') : msg.text, msg.name);
          state.unread += 1;
          if (pinged) state.mentioned = true;
          showNewPill();
        } else {
          markSeen(roomId);
        }
        if (!wasNear || document.visibilityState === 'hidden' || pinged) blip();
        notifySystem(msg);
      }
    }
  }, () => {
    toast(t('err.load.messages'));
  });

  state.unsubTyping = onValue(ref(db, `typing/${roomId}`), (snap) => {
    state.typing[roomId] = snap.val() || {};
    renderTyping();
  });

  state.unsubPresence = onValue(ref(db, `presence/${roomId}`), (snap) => {
    state.presence[roomId] = snap.val() || {};
    renderRooms();
    renderPresence();
  });

  touchPresence(roomId);
  markSeen(roomId, true);
  renderRooms();
  renderRecent();
  renderHome();
  els.scrim.classList.remove('show');
  els.sidebar.classList.remove('open');
  if (go) goPanel('chat');
  if (go) setTimeout(() => els.input.focus(), 80);
}

/** Alt+↑ / Alt+↓ — hop between rooms in shelf order. */
function stepRoom(delta) {
  const ids = ROOM_LIST.map((r) => r.id);
  if (!ids.length) return;
  const at = ids.indexOf(state.roomId);
  const next = ids[(at + delta + ids.length) % ids.length];
  if (next && next !== state.roomId) joinRoom(next);
}

/** Switch the right-hand area: home | chat | games (owned by games.js). */
function goPanel(name) {
  if (typeof window.setPanel === 'function') window.setPanel(name);
}

/* ---------- command palette ---------- */

const PAL_ROOM_ICO = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.8 4 8.4 20M15.6 4l-1.4 16M4.6 9h15M3.8 15h15"/></svg>';
const PAL_ICONS = {
  search: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.6" cy="10.6" r="6.4"/><path d="M15.4 15.4 20 20"/></svg>',
  share: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4l-7.6 7.6"/><path d="M18 14v4.4A1.6 1.6 0 0 1 16.4 20H5.6A1.6 1.6 0 0 1 4 18.4V7.6A1.6 1.6 0 0 1 5.6 6H10"/></svg>',
  download: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11.4"/><path d="M7.6 11 12 15.4 16.4 11"/><path d="M4.6 17.4v1.4A1.6 1.6 0 0 0 6.2 20.4h11.6a1.6 1.6 0 0 0 1.6-1.6v-1.4"/></svg>',
  sound: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5.4 6.8 9H4.4v6h2.4L11 18.6V5.4Z"/><path d="M15.2 9.2a4 4 0 0 1 0 5.6M18 6.8a7.6 7.6 0 0 1 0 10.4"/></svg>',
  bell: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 15.4V10a6 6 0 1 0-12 0v5.4L4.4 18h15.2L18 15.4Z"/><path d="M10.2 20.6a2.05 2.05 0 0 0 3.6 0"/></svg>',
  globe: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.2"/><path d="M4.2 9.4h15.6M4.2 14.6h15.6"/><path d="M12 3.8c-4.6 4.8-4.6 11.6 0 16.4 4.6-4.8 4.6-11.6 0-16.4Z"/></svg>',
  games: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.2 8h9.6a4.4 4.4 0 0 1 4.2 5.7l-.7 2.3a2.5 2.5 0 0 1-4.4 1L14.2 15H9.8L8.1 17a2.5 2.5 0 0 1-4.4-1l-.7-2.3A4.4 4.4 0 0 1 7.2 8Z"/><path d="M8.4 11.1v2M7.4 12.1h2"/></svg>',
  home: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.4 10.6 12 4.2l7.6 6.4"/><path d="M6.4 9.8V19a1 1 0 0 0 1 1h3.4v-4.6h2.4V20h3.4a1 1 0 0 0 1-1V9.8"/></svg>',
};

function paletteSource() {
  const items = [];
  ROOM_LIST.forEach((room) => {
    const n = presenceCount(room.id);
    items.push({
      group: 'rooms',
      label: roomLabel(room.id),
      hint: room.id === state.roomId ? t('room.current') : (n > 1 ? t('home.room.people', { n }) : ''),
      icon: PAL_ROOM_ICO,
      keywords: room.id + ' room ' + (room.zh || ''),
      run: () => joinRoom(room.id),
    });
  });
  items.push({
    group: 'actions',
    label: t('palette.act.search'),
    hint: 'Ctrl K',
    icon: PAL_ICONS.search,
    keywords: 'find filter message',
    run: () => { goPanel('chat'); setTimeout(openSearch, 60); },
  });
  items.push({
    group: 'actions',
    label: t('palette.act.invite'),
    icon: PAL_ICONS.share,
    keywords: 'link url copy',
    run: () => copyInvite(),
  });
  items.push({
    group: 'actions',
    label: t('palette.act.export'),
    icon: PAL_ICONS.download,
    keywords: 'download save txt transcript',
    run: () => { goPanel('chat'); exportChat(); },
  });
  items.push({
    group: 'actions',
    label: t('palette.act.sound'),
    hint: soundEnabled() ? 'On' : 'Off',
    icon: PAL_ICONS.sound,
    keywords: 'audio beep mute',
    run: () => toggleSound(),
  });
  items.push({
    group: 'actions',
    label: t('palette.act.notify'),
    hint: notifyEnabled() ? 'On' : 'Off',
    icon: PAL_ICONS.bell,
    keywords: 'desktop push alert',
    run: () => toggleNotify(),
  });
  items.push({
    group: 'actions',
    label: t('palette.act.lang'),
    hint: getLang() === 'zh' ? '中文' : 'English',
    icon: PAL_ICONS.globe,
    keywords: 'english chinese language 语言',
    run: () => onSetLang(getLang() === 'zh' ? 'en' : 'zh'),
  });
  items.push({
    group: 'actions',
    label: t('palette.act.games'),
    icon: PAL_ICONS.games,
    keywords: 'play minecraft client',
    run: () => goPanel('games'),
  });
  items.push({
    group: 'actions',
    label: t('palette.act.home'),
    icon: PAL_ICONS.home,
    keywords: 'dashboard start',
    run: () => goPanel('home'),
  });
  return items;
}

function openPalette() {
  if (!els.palette) return;
  if (els.app && els.app.hidden) return;
  els.palette.hidden = false;
  els.paletteInput.value = '';
  state.palIndex = 0;
  renderPalette('');
  setTimeout(() => els.paletteInput.focus(), 20);
}

function closePalette() {
  if (els.palette) els.palette.hidden = true;
}

function renderPalette(query) {
  const q = String(query || '').trim().toLowerCase();
  const all = paletteSource();
  const items = q
    ? all.filter((it) => (it.label + ' ' + (it.keywords || '')).toLowerCase().indexOf(q) >= 0)
    : all;
  state.palItems = items;
  if (state.palIndex >= items.length) state.palIndex = Math.max(0, items.length - 1);
  els.paletteList.textContent = '';
  if (!items.length) {
    const li = document.createElement('li');
    li.className = 'palette-empty';
    li.textContent = t('palette.empty');
    els.paletteList.appendChild(li);
    return;
  }
  let group = '';
  items.forEach((it, idx) => {
    if (it.group !== group) {
      group = it.group;
      const head = document.createElement('li');
      head.className = 'palette-group';
      head.textContent = group === 'rooms' ? t('palette.rooms') : t('palette.actions');
      els.paletteList.appendChild(head);
    }
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'palette-item' + (idx === state.palIndex ? ' is-on' : '');
    btn.dataset.idx = String(idx);
    btn.innerHTML = `<span class="pal-ico">${it.icon}</span><span class="pal-label">${escapeHtml(it.label)}</span>${it.hint ? `<span class="pal-hint">${escapeHtml(it.hint)}</span>` : ''}`;
    btn.addEventListener('mouseenter', () => {
      state.palIndex = idx;
      document.querySelectorAll('.palette-item').forEach((el, i) => el.classList.toggle('is-on', i === idx));
    });
    btn.addEventListener('click', () => runPalette(idx));
    li.appendChild(btn);
    els.paletteList.appendChild(li);
  });
  const on = els.paletteList.querySelector('.palette-item.is-on');
  if (on) on.scrollIntoView({ block: 'nearest' });
}

function movePalette(delta) {
  const n = state.palItems.length;
  if (!n) return;
  state.palIndex = (state.palIndex + delta + n) % n;
  document.querySelectorAll('.palette-item').forEach((el, i) => el.classList.toggle('is-on', i === state.palIndex));
  const on = els.paletteList.querySelector('.palette-item.is-on');
  if (on) on.scrollIntoView({ block: 'nearest' });
}

function runPalette(idx) {
  const item = state.palItems[idx];
  closePalette();
  if (item && typeof item.run === 'function') item.run();
}

/* ---------- in-room search ---------- */
function openSearch() {
  if (!els.searchBar) return;
  els.searchBar.hidden = false;
  els.searchInput.focus();
  els.searchInput.select();
}

function closeSearch() {
  if (!els.searchBar) return;
  els.searchBar.hidden = true;
  if (els.searchInput) els.searchInput.value = '';
  if (state.search) {
    state.search = '';
    paintMessages();
  }
  if (els.searchCount) els.searchCount.textContent = '';
}

function onSearchInput() {
  state.search = (els.searchInput.value || '').trim().toLowerCase();
  paintMessages();
}

/* ---------- unread pill ---------- */
function showNewPill() {
  if (!els.newPill) return;
  els.newPill.hidden = state.unread <= 0;
  const label = els.newPill.querySelector('span[data-i18n], span:last-child');
  if (label) {
    label.dataset.i18n = state.mentioned ? 'pill.mention' : 'pill.new';
    label.textContent = t(state.mentioned ? 'pill.mention' : 'pill.new');
  }
}

function clearUnread() {
  if (state.roomId) markSeen(state.roomId);
  if (!state.unread && !state.mentioned) return;
  state.unread = 0;
  state.mentioned = false;
  showNewPill();
  renderRooms();
  renderRecent();
}

/* ---------- clipboard ---------- */
async function copyMessageText(text) {
  const value = String(text || '');
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
    toast(t('toast.copied.msg'));
    return;
  } catch (e) { /* fall through to the textarea trick */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    toast(t('toast.copied.msg'));
  } catch (e) {
    toast(t('toast.copy.failed'));
  }
}

/* ---------- emoji ---------- */
const EMOJIS = ['😀','😄','😁','😆','😊','😉','😍','🥰','😎','🤩','🤔','😅','😴','😭','😡','🥳','🤝','👍','👎','👏','🙏','🔥','💯','🎉','❤️','✨','⚡','🎮','☕','📌','✅','👀'];

function loadRecentEmoji() {
  try {
    const raw = JSON.parse(localStorage.getItem('fastchat.emoji') || '[]');
    return Array.isArray(raw) ? raw.filter((e) => typeof e === 'string').slice(0, 8) : [];
  } catch (e) { return []; }
}

function rememberEmoji(e) {
  state.recentEmoji = [e].concat(state.recentEmoji.filter((x) => x !== e)).slice(0, 8);
  try { localStorage.setItem('fastchat.emoji', JSON.stringify(state.recentEmoji)); } catch (e2) { /* ignore */ }
}

function buildEmoji(force) {
  if (!els.emojiPop) return;
  if (!force && els.emojiPop.childElementCount) return;
  els.emojiPop.textContent = '';
  const make = (e) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = e;
    b.setAttribute('aria-label', e);
    b.addEventListener('click', () => {
      insertAtCursor(e);
      rememberEmoji(e);
      els.emojiPop.hidden = true;
    });
    els.emojiPop.appendChild(b);
  };
  if (state.recentEmoji.length) {
    state.recentEmoji.forEach(make);
    const split = document.createElement('span');
    split.className = 'emoji-split';
    els.emojiPop.appendChild(split);
  }
  EMOJIS.forEach(make);
}

function insertAtCursor(text) {
  const el = els.input;
  const start = typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length;
  const end = typeof el.selectionEnd === 'number' ? el.selectionEnd : el.value.length;
  el.value = el.value.slice(0, start) + text + el.value.slice(end);
  const caret = start + text.length;
  el.focus();
  el.selectionStart = caret;
  el.selectionEnd = caret;
  autoGrow();
}

function refreshSettings() {
  if (els.soundBtn) els.soundBtn.setAttribute('aria-checked', soundEnabled() ? 'true' : 'false');
  if (els.notifySwitch) {
    const on = notifyEnabled() && typeof Notification !== 'undefined' && Notification.permission === 'granted';
    els.notifySwitch.setAttribute('aria-checked', on ? 'true' : 'false');
  }
}

function toggleSound() {
  const next = !soundEnabled();
  try { localStorage.setItem('fastchat.sound', next ? 'on' : 'off'); } catch (e) { /* ignore */ }
  refreshSettings();
  if (next) blip();
  toast(next ? t('toast.sound.on') : t('toast.sound.off'));
}

async function copyInvite() {
  const url = location.origin + location.pathname + '#' + (state.roomId || '');
  try {
    await navigator.clipboard.writeText(url);
    toast(t('toast.copied'));
  } catch (e) {
    toast(url, 4000);
  }
}

function notifyEnabled() {
  try { return localStorage.getItem('fastchat.notify') === 'on'; } catch (e) { return false; }
}

function refreshNotifyBtn() {
  if (!els.notifyBtn) return;
  const on = notifyEnabled() && typeof Notification !== 'undefined' && Notification.permission === 'granted';
  els.notifyBtn.classList.toggle('on', on);
  els.notifyBtn.title = on ? t('hint.notify.on') : t('hint.notify.off');
  els.notifyBtn.dataset.i18nTitle = on ? 'hint.notify.on' : 'hint.notify.off';
}

async function toggleNotify() {
  if (typeof Notification === 'undefined') {
    toast(t('toast.notify.unsupported'));
    return;
  }
  if (notifyEnabled() && Notification.permission === 'granted') {
    try { localStorage.setItem('fastchat.notify', 'off'); } catch (e) { /* ignore */ }
    refreshNotifyBtn();
    refreshSettings();
    toast(t('toast.notify.off'));
    return;
  }
  const perm = Notification.permission === 'granted'
    ? 'granted'
    : await Notification.requestPermission();
  if (perm === 'granted') {
    try { localStorage.setItem('fastchat.notify', 'on'); } catch (e) { /* ignore */ }
    toast(t('toast.notify.on'));
  } else {
    toast(t('toast.notify.denied'));
  }
  refreshNotifyBtn();
  refreshSettings();
}

function notifySystem(msg) {
  if (!notifyEnabled()) return;
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  if (document.visibilityState === 'visible' && !document.hidden) return;
  try {
    const n = new Notification(msg.name || t('msg.someone'), {
      body: msg.img ? t('preview.image') : (msg.text || ''),
      tag: 'fastchat-' + (state.roomId || ''),
    });
    n.onclick = () => { window.focus(); n.close(); };
  } catch (e) { /* ignore */ }
}

function compressImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read failed'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('decode failed'));
      img.onload = () => {
        const draw = (maxSide, quality) => {
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          return canvas.toDataURL('image/jpeg', quality);
        };

        let out = draw(1080, 0.78);
        if (out.length > 620000) out = draw(700, 0.6);
        if (out.length > MAX_IMAGE_CHARS) {
          reject(new Error('too large'));
          return;
        }
        resolve(out);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function sendImage(file) {
  if (!file || state.sending) return;
  if (!/^image\//.test(file.type)) return;
  state.sending = true;
  toast(t('toast.processing'), 6000);
  try {
    const dataUrl = await compressImage(file);
    await pushMessage({ text: '', img: dataUrl });
  } catch (err) {
    toast(err && err.message === 'too large'
      ? t('toast.too.large')
      : t('toast.image.failed', { msg: (err && err.message) || t('toast.try.again') }));
  } finally {
    state.sending = false;
    els.imageInput.value = '';
  }
}

async function pushMessage(payload) {
  if (!state.roomId || !state.user) return;
  const roomId = state.roomId;
  const msg = {
    uid: state.user.uid,
    name: myName(),
    text: (payload.text || '').slice(0, MAX_CHARS),
    img: payload.img || '',
    ts: Date.now(),
  };
  const newRef = push(ref(db, `rooms/${roomId}/messages`));
  try {
    await set(newRef, msg);
    update(ref(db, `roomList/${roomId}`), {
      last: msg.img ? t('preview.image') : msg.text.slice(0, 40),
      lastBy: msg.name,
      lastAt: Date.now(),
    }).catch(() => {});
  } catch (err) {
    toast(t('toast.send.failed', { msg: (err && err.message) || t('toast.check.rules') }));
  }
}

async function sendText() {
  const text = els.input.value.replace(/\s+$/, '');
  if (!text) return;
  if (text.length > MAX_CHARS) { toast(t('toast.max', { n: MAX_CHARS })); return; }
  els.input.value = '';
  autoGrow();
  clearDraft(state.roomId);
  await pushMessage({ text });
  clearTyping();
}

function autoGrow() {
  els.input.style.height = 'auto';
  els.input.style.height = Math.min(140, els.input.scrollHeight) + 'px';
}

function pingTyping() {
  if (!state.roomId || !state.user) return;
  const now = Date.now();
  if (now - state.lastTypingSent < 1800) return;
  state.lastTypingSent = now;
  const p = ref(db, `typing/${state.roomId}/${state.user.uid}`);
  set(p, { name: myName(), at: now, uid: state.user.uid }).catch(() => {});
  onDisconnect(p).remove().catch(() => {});
  clearTimeout(state.typingTimer);
  state.typingTimer = setTimeout(clearTyping, 5000);
}

function clearTyping() {
  state.lastTypingSent = 0;
  if (!state.roomId || !state.user) return;
  remove(ref(db, `typing/${state.roomId}/${state.user.uid}`)).catch(() => {});
}

function bindUI() {
  els.authForm.addEventListener('submit', (e) => {
    e.preventDefault();
    doSignIn();
  });
  els.registerBtn.addEventListener('click', doRegister);
  els.resetBtn.addEventListener('click', doReset);

  els.settingsBtn.addEventListener('click', () => { refreshSettings(); openModal('settingsModal'); });
  els.authSettings.addEventListener('click', () => { refreshSettings(); openModal('settingsModal'); });
  els.soundBtn?.addEventListener('click', () => { toggleSound(); });
  els.notifySwitch?.addEventListener('click', () => { toggleNotify(); });
  els.setLangEn.addEventListener('click', () => onSetLang('en'));
  els.setLangZh.addEventListener('click', () => onSetLang('zh'));

  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.close));
  });

  document.querySelectorAll('.modal').forEach((m) => {
    m.addEventListener('click', (e) => { if (e.target === m) m.hidden = true; });
  });

  els.editName.addEventListener('click', () => {
    els.nameInput.value = myName();
    openModal('nameModal');
  });

  els.nameForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveName(els.nameInput.value);
    closeModal('nameModal');
  });

  els.logoutBtn.addEventListener('click', () => {
    if (state.roomId && state.user) {
      remove(ref(db, `presence/${state.roomId}/${state.user.uid}`)).catch(() => {});
    }
    signOut(auth).catch(() => {});
  });

  els.composer.addEventListener('submit', (e) => {
    e.preventDefault();
    sendText();
  });

  els.input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendText();
    }
  });

  els.input.addEventListener('input', () => {
    autoGrow();
    pingTyping();
    saveDraft();
  });

  /* home */
  els.homeChatBtn?.addEventListener('click', () => goPanel('chat'));
  els.homeGamesBtn?.addEventListener('click', () => goPanel('games'));
  els.homeAllRooms?.addEventListener('click', () => goPanel('chat'));
  els.homeMenu?.addEventListener('click', () => {
    els.sidebar.classList.add('open');
    els.scrim.classList.add('show');
  });
  els.homeSearchBtn?.addEventListener('click', () => {
    goPanel('chat');
    setTimeout(openSearch, 60);
  });

  /* in-room search */
  els.searchBtn?.addEventListener('click', openSearch);
  els.searchClose?.addEventListener('click', closeSearch);
  els.searchInput?.addEventListener('input', onSearchInput);
  els.searchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); closeSearch(); }
  });

  /* command palette */
  els.paletteBtn?.addEventListener('click', openPalette);
  els.homePaletteBtn?.addEventListener('click', openPalette);
  els.palette?.addEventListener('click', (e) => { if (e.target === els.palette) closePalette(); });
  els.paletteInput?.addEventListener('input', () => {
    state.palIndex = 0;
    renderPalette(els.paletteInput.value);
  });
  els.paletteInput?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); movePalette(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); movePalette(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); runPalette(state.palIndex); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePalette(); }
  });

  /* drop an image anywhere on the chat */
  const chatArea = els.chatMain;
  if (chatArea) {
    let depth = 0;
    const hasFiles = (e) => !!(e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') >= 0);
    const showDrop = () => { if (els.dropZone) els.dropZone.hidden = false; };
    const hideDrop = () => { depth = 0; if (els.dropZone) els.dropZone.hidden = true; };
    chatArea.addEventListener('dragenter', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth += 1;
      showDrop();
    });
    chatArea.addEventListener('dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      showDrop();
    });
    chatArea.addEventListener('dragleave', (e) => {
      if (!hasFiles(e)) return;
      depth -= 1;
      if (depth <= 0) hideDrop();
    });
    chatArea.addEventListener('drop', (e) => {
      e.preventDefault();
      hideDrop();
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) sendImage(file);
    });
    window.addEventListener('dragover', (e) => {
      if (e.target && e.target.closest && e.target.closest('#chatMain')) return;
      e.preventDefault();
    });
    window.addEventListener('drop', (e) => {
      if (e.target && e.target.closest && e.target.closest('#chatMain')) return;
      e.preventDefault();
      hideDrop();
    });
  }

  /* new-message pill */
  els.newPill?.addEventListener('click', () => {
    clearUnread();
    scrollToBottom(true);
  });
  els.messages.addEventListener('scroll', () => { if (nearBottom()) clearUnread(); });

  /* emoji */
  els.emojiBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    buildEmoji(true);
    els.emojiPop.hidden = !els.emojiPop.hidden;
  });
  document.addEventListener('click', (e) => {
    if (!els.emojiPop || els.emojiPop.hidden) return;
    if (e.target.closest('#emojiPop') || e.target.closest('#emojiBtn')) return;
    els.emojiPop.hidden = true;
  });

  /* paste an image straight from the clipboard */
  els.input.addEventListener('paste', (e) => {
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (const it of items) {
      if (it.type && it.type.indexOf('image/') === 0) {
        const file = it.getAsFile();
        if (file) {
          e.preventDefault();
          sendImage(file);
          return;
        }
      }
    }
  });

  els.imageBtn.addEventListener('click', () => els.imageInput.click());
  els.imageInput.addEventListener('change', () => {
    const file = els.imageInput.files && els.imageInput.files[0];
    if (file) sendImage(file);
  });

  els.notifyBtn.addEventListener('click', () => { toggleNotify(); });

  els.shareBtn.addEventListener('click', () => { copyInvite(); });

  els.openSidebar.addEventListener('click', () => {
    els.sidebar.classList.add('open');
    els.scrim.classList.add('show');
  });

  els.scrim.addEventListener('click', () => {
    els.sidebar.classList.remove('open');
    els.scrim.classList.remove('show');
  });

  els.messages.addEventListener('click', (e) => {
    const copyBtn = e.target.closest('.msg-copy');
    if (copyBtn) {
      copyMessageText(copyBtn.dataset.copy || '');
      copyBtn.classList.add('done');
      setTimeout(() => copyBtn.classList.remove('done'), 1100);
      return;
    }
    const img = e.target.closest('.msg-img');
    if (!img) return;
    const full = img.dataset.full;
    if (!full) return;
    els.lightboxImg.src = full;
    els.lightbox.hidden = false;
  });

  els.lightbox.addEventListener('click', () => {
    els.lightbox.hidden = true;
    els.lightboxImg.src = '';
  });

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'p' || e.key === 'P')) {
      e.preventDefault();
      if (els.palette && !els.palette.hidden) closePalette();
      else openPalette();
      return;
    }
    if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      stepRoom(e.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      goPanel('chat');
      setTimeout(openSearch, 60);
      return;
    }
    if (e.key === 'Escape') {
      if (els.palette && !els.palette.hidden) { closePalette(); return; }
      if (els.emojiPop && !els.emojiPop.hidden) { els.emojiPop.hidden = true; return; }
      if (els.searchBar && !els.searchBar.hidden) { closeSearch(); return; }
      els.lightbox.hidden = true;
      els.lightboxImg.src = '';
      document.querySelectorAll('.modal').forEach((m) => { m.hidden = true; });
    }
  });

  window.addEventListener('hashchange', () => {
    const id = location.hash.slice(1);
    if (id && isKnownRoom(id) && id !== state.roomId) joinRoom(id);
  });
}

function showApp(user) {
  state.user = user;
  els.authView.hidden = true;
  els.app.hidden = false;
  renderMe();
  renderHome();

  let saved = '';
  try { saved = localStorage.getItem('fastchat.room') || ''; } catch (e) { /* ignore */ }
  const fromHash = location.hash.slice(1);
  const wanted = [fromHash, saved, ROOM_LIST[0].id].find((id) => id && isKnownRoom(id)) || ROOM_LIST[0].id;
  joinRoom(wanted, { go: false });

  if (state.unsubRooms) state.unsubRooms();
  state.unsubRooms = onValue(ref(db, 'roomList'), (snap) => {
    state.roomsMeta = snap.val() || {};
    renderHomeRooms();
    renderRecent();
  });

  if (state.unsubPresenceAll) state.unsubPresenceAll();
  state.unsubPresenceAll = onValue(ref(db, 'presence'), (snap) => {
    state.presenceAll = snap.val() || {};
    renderHomeRooms();
    renderRecent();
    renderRooms();
    if (els.statOnline) els.statOnline.textContent = String(onlineTotal());
  });

  if (state.unsubStatus) state.unsubStatus();
  state.unsubStatus = onValue(ref(db, '.info/connected'), (snap) => {
    const ok = snap.val() === true;
    setStatus(ok ? 'online' : 'offline');
    if (ok && state.roomId) touchPresence(state.roomId);
  });
}

function showAuth() {
  state.user = null;
  stopMessages();
  if (state.unsubRooms) { state.unsubRooms(); state.unsubRooms = null; }
  if (state.unsubPresenceAll) { state.unsubPresenceAll(); state.unsubPresenceAll = null; }
  state.roomsMeta = {};
  state.presenceAll = null;
  if (state.unsubStatus) { state.unsubStatus(); state.unsubStatus = null; }
  state.roomId = null;
  state.messages = {};
  els.app.hidden = true;

  els.authView.hidden = false;
  document.title = t('title.login');
  authError('');
  els.passwordInput.value = '';
  setAuthBusy(false);
}

function boot() {
  cacheEls();
  initLang();
  applyI18n();
  updateLangUI();
  bindUI();
  state.recentEmoji = loadRecentEmoji();
  buildEmoji(true);
  renderHome();
  refreshSettings();
  syncInputHint();
  window.addEventListener('resize', syncInputHint);

  if (!configured) {
    els.setup.hidden = false;
    return;
  }

  els.authView.hidden = false;
  document.title = t('title.login');

  onAuthStateChanged(auth, (user) => {
    if (user) showApp(user);
    else showAuth();
  });
}

boot();
