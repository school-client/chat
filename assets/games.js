/**
 * Games shelf — account on top, a slim rail with two tabs (Chat / Games), and a
 * content area on the right. Chat shows the room list, Games shows the cards.
 * Every card keeps its own language (localStorage: ruian.lang.<id>) and has its
 * own Launch button; the choice is handed to the game as ?lang=en|zh.
 */

const SHELF = [
  {
    id: 'ruian',
    name: 'Ruian Client',
    sub: 'Eaglercraft · WASM · Beta 2.0.1',
    icon: '🎮',
    src: 'games/ruian/index.html',
  },
  {
    id: 'hh',
    name: 'Ruian Client 26.3',
    sub: 'Incari build · WebGL2',
    icon: '🧱',
    src: 'games/hh/index.html',
  },
];

const hosts = [
  document.getElementById('gameList'), // main games area
  document.getElementById('gameListRail'), // sign-in rail (compact)
];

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

  const head = document.createElement('div');
  head.className = 'card-head';
  head.title = game.name;

  const ico = document.createElement('span');
  ico.className = 'card-ico';
  ico.textContent = game.icon;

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
  icoEl.textContent = game.icon;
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

/* ---- rail: switch the right-hand content area (rooms / games) ---- */
function switchPanel(name) {
  document.querySelectorAll('.side-tab').forEach((tab) => {
    tab.classList.toggle('is-on', tab.dataset.panel === name);
  });
  const chat = document.getElementById('panelChat');
  const chatMain = document.getElementById('chatMain');
  const gamesView = document.getElementById('gamesView');
  const isGames = name === 'games';
  if (chat) chat.hidden = isGames;
  if (chatMain) chatMain.hidden = isGames;
  if (gamesView) gamesView.hidden = !isGames;
  if (isGames) {
    document.getElementById('sidebar')?.classList.remove('open');
    document.getElementById('scrim')?.classList.remove('show');
  }
}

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