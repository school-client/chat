/**
 * Games shelf — two panes in the left rail: Chat (rooms) and Games (cards).
 * Each card carries a language switch (English first, 中文 second); the choice is
 * passed to the game as ?lang=en|zh. Nothing here needs an account.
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

const LANG_KEY = 'ruian.lang';
const hosts = [
  document.getElementById('gameList'), // chat sidebar → Games pane
  document.getElementById('gameListRail'), // sign-in rail
];

const shellEl = document.getElementById('gameShell');
const frameEl = document.getElementById('gameFrame');
const titleEl = document.getElementById('gameTitle');
const subEl = document.getElementById('gameSub');
const icoEl = document.getElementById('gameIco');

let active = null;

function getLang() {
  try {
    return localStorage.getItem(LANG_KEY) === 'zh' ? 'zh' : 'en';
  } catch (e) {
    return 'en';
  }
}

function setLang(lang) {
  try {
    localStorage.setItem(LANG_KEY, lang === 'zh' ? 'zh' : 'en');
  } catch (e) {}
}

function gameUrl(game) {
  return `${game.src}?lang=${getLang()}`;
}

function buildCard(game) {
  const card = document.createElement('div');
  card.className = 'game-card';
  card.dataset.game = game.id;

  const head = document.createElement('button');
  head.type = 'button';
  head.className = 'card-head';
  head.title = `Play ${game.name}`;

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
  head.addEventListener('click', () => open(game));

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
      setLang(opt.id);
      syncLang();
      if (active && active.id === game.id && !shellEl.hidden) {
        frameEl.src = gameUrl(game);
      }
    });
    row.append(pill);
  });

  card.append(head, row);
  return card;
}

function syncLang() {
  const lang = getLang();
  document.querySelectorAll('.lang-pill').forEach((el) => {
    el.classList.toggle('is-on', el.dataset.lang === lang);
  });
}

function render() {
  hosts.forEach((host) => {
    if (!host) return;
    host.textContent = '';
    SHELF.forEach((game) => host.append(buildCard(game)));
  });
  syncLang();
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

/* ---- left rail: switch between the chat pane and the games pane ---- */
function switchPanel(name) {
  document.querySelectorAll('.side-tab').forEach((tab) => {
    tab.classList.toggle('is-on', tab.dataset.panel === name);
  });
  const chat = document.getElementById('panelChat');
  const games = document.getElementById('panelGames');
  if (chat) chat.hidden = name !== 'chat';
  if (games) games.hidden = name !== 'games';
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

/* Mobile header button: open the drawer on the Games pane. */
document.getElementById('gamesBtn')?.addEventListener('click', () => {
  switchPanel('games');
  const sidebar = document.getElementById('sidebar');
  const scrim = document.getElementById('scrim');
  sidebar?.classList.add('open');
  scrim?.classList.add('show');
});

document.getElementById('authGames')?.addEventListener('click', () => open(active || SHELF[0]));

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && shellEl && !shellEl.hidden) close();
});

render();