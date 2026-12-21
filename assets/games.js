/**
 * Games shelf — account on top, a slim rail with two tabs (Chat / Games), and a
 * content area on the right. Chat shows the room list, Games shows the cards.
 * Every card keeps its own language (localStorage: ruian.lang.<id>) and has its
 * own Launch button; the choice is handed to the game as ?lang=en|zh.
 */

/* Icon set — line SVGs keep the cards crisp on every screen. */
const ICON_GAMEPAD = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.2 8h9.6a4.4 4.4 0 0 1 4.2 5.7l-.7 2.3a2.5 2.5 0 0 1-4.4 1L14.2 15H9.8L8.1 17a2.5 2.5 0 0 1-4.4-1l-.7-2.3A4.4 4.4 0 0 1 7.2 8Z"/><path d="M8.4 11.1v2M7.4 12.1h2"/><circle cx="15.4" cy="11.4" r=".95" fill="currentColor" stroke="none"/><circle cx="17.4" cy="13.2" r=".95" fill="currentColor" stroke="none"/></svg>';
const ICON_CUBE = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.4 19.6 7.4v9.2L12 20.6 4.4 16.6V7.4L12 3.4Z"/><path d="M4.4 7.4 12 11.4l7.6-4M12 11.4v9.2"/></svg>';
const ICON_PLANE = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 3 10.5 13.5M21 3l-6.4 18-4.1-7.5L3 9.4 21 3Z"/></svg>';

const SHELF = [
  {
    id: 'ruian',
    name: 'Ruian Client',
    sub: 'Eaglercraft · WASM · Beta 2.0.1',
    icon: ICON_GAMEPAD,
    hue: 'violet',
    src: 'games/ruian/index.html',
  },
  {
    id: 'hh',
    name: 'Ruian Client 26.3',
    sub: 'Incari build · WebGL2',
    icon: ICON_CUBE,
    hue: 'amber',
    src: 'games/hh/index.html',
  },
];

const hosts = [
  document.getElementById('gameList'), // main games area
  document.getElementById('gameListHome'), // home dashboard
  document.getElementById('gameListRail'), // sign-in rail (compact)
];

/* Let the chat logic know how many builds the shelf holds. */
window.__gameCount = SHELF.length;

const shellEl = document.getElementById('gameShell');
const frameEl = document.getElementById('gameFrame');
const titleEl = document.getElementById('gameTitle');
const subEl = document.getElementById('gameSub');
const icoEl = document.getElementById('gameIco');

let active = null;

/* Language is stored per game so switching one card never touches the other. */
function langKey(id) {
  return 'ruian.lang.' + id;
}

function getLang(id) {
  try {
    return localStorage.getItem(langKey(id)) === 'zh' ? 'zh' : 'en';
  } catch (e) {
    return 'en';
  }
}

function setLang(id, lang) {
  try {
    localStorage.setItem(langKey(id), lang === 'zh' ? 'zh' : 'en');
  } catch (e) {}
}

function gameUrl(game) {
  return `${game.src}?lang=${getLang(game.id)}`;
}

function syncCardLang(card, game) {
  const lang = getLang(game.id);
  card.querySelectorAll('.lang-pill').forEach((el) => {
    el.classList.toggle('is-on', el.dataset.lang === lang);
  });
}

function buildCard(game) {
  const card = document.createElement('div');
  card.className = 'game-card';
  card.dataset.game = game.id;
  card.dataset.hue = game.hue || 'violet';

  const head = document.createElement('div');
  head.className = 'card-head';
  head.title = game.name;

  const ico = document.createElement('span');
  ico.className = 'card-ico';
  ico.innerHTML = game.icon;

  const text = document.createElement('span');
  text.className = 'card-text';
  const name = document.createElement('strong');
  name.textContent = game.name;
  const sub = document.createElement('small');
  sub.textContent = game.sub;
  text.append(name, sub);

  head.append(ico, text);

  const row = document.createElement('div');
  row.className = 'lang-row';

  [
    { id: 'en', label: 'English' },
    { id: 'zh', label: '中文' },
  ].forEach((opt) => {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'lang-pill';
    pill.dataset.lang = opt.id;
    pill.textContent = opt.label;
    pill.addEventListener('click', (e) => {
      e.stopPropagation();
      setLang(game.id, opt.id);
      syncCardLang(card, game);
      if (active && active.id === game.id && !shellEl.hidden) {
        frameEl.src = gameUrl(game);
      }
    });
    row.append(pill);
  });

  const launch = document.createElement('button');
  launch.type = 'button';
  launch.className = 'card-launch';
  launch.textContent = 'Launch';
  launch.addEventListener('click', (e) => {
    e.stopPropagation();
    open(game);
  });

  card.append(head, row, launch);
  syncCardLang(card, game);
  return card;
}

function render() {
  hosts.forEach((host) => {
    if (!host) return;
    host.textContent = '';
    SHELF.forEach((game) => host.append(buildCard(game)));
  });
}

function open(game) {
  active = game;
  titleEl.textContent = game.name;
  subEl.textContent = game.sub;
  icoEl.innerHTML = game.icon;
  frameEl.src = gameUrl(game);
  shellEl.hidden = false;
  document.body.classList.add('game-open');
  document.querySelectorAll('.game-card').forEach((el) => {
    el.classList.toggle('is-on', el.dataset.game === game.id);
  });
}

function close() {
  shellEl.hidden = true;
  frameEl.src = 'about:blank';
  document.body.classList.remove('game-open');
}

/* ---- rail: switch the right-hand area (home / chat / games) ---- */
function switchPanel(name) {
  document.querySelectorAll('.side-tab').forEach((tab) => {
    tab.classList.toggle('is-on', tab.dataset.panel === name);
  });
  const isHome = name === 'home';
  const isChat = name === 'chat';
  const isGames = name === 'games';

  const homeView = document.getElementById('homeView');
  const chatMain = document.getElementById('chatMain');
  const gamesView = document.getElementById('gamesView');
  const panelHome = document.getElementById('panelHome');
  const panelChat = document.getElementById('panelChat');

  if (homeView) homeView.hidden = !isHome;
  if (chatMain) chatMain.hidden = !isChat;
  if (gamesView) gamesView.hidden = !isGames;
  if (panelHome) panelHome.hidden = !isHome;
  if (panelChat) panelChat.hidden = !isChat;

  if (!isChat) {
    document.getElementById('sidebar')?.classList.remove('open');
    document.getElementById('scrim')?.classList.remove('show');
  }
}

window.setPanel = switchPanel;

document.querySelectorAll('.side-tab').forEach((tab) => {
  tab.addEventListener('click', () => switchPanel(tab.dataset.panel));
});

document.getElementById('gameClose')?.addEventListener('click', close);

document.getElementById('gameReload')?.addEventListener('click', () => {
  if (active) frameEl.src = gameUrl(active);
});

document.getElementById('gameExternal')?.addEventListener('click', () => {
  if (active) window.open(gameUrl(active), '_blank', 'noopener');
});

/* Mobile header button: jump straight to the games content area. */
document.getElementById('gamesBtn')?.addEventListener('click', () => switchPanel('games'));

document.getElementById('gamesMenu')?.addEventListener('click', () => {
  document.getElementById('sidebar')?.classList.add('open');
  document.getElementById('scrim')?.classList.add('show');
});

document.getElementById('authGames')?.addEventListener('click', () => open(active || SHELF[0]));

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && shellEl && !shellEl.hidden) close();
});

render();