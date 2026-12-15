/**
 * Games shelf — the playable builds live under /games/<id>/ and run in an iframe
 * so the chat keeps its Firebase session while you play. Nothing here needs an
 * account: the shelf is also rendered on the sign-in screen.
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
  document.getElementById('gameList'), // chat sidebar
  document.getElementById('gameListRail'), // sign-in rail
];

const shellEl = document.getElementById('gameShell');
const frameEl = document.getElementById('gameFrame');
const titleEl = document.getElementById('gameTitle');
const subEl = document.getElementById('gameSub');
const icoEl = document.getElementById('gameIco');

let active = null;

function buildItem(game) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'game-item';
  btn.dataset.game = game.id;
  btn.title = `Play ${game.name}`;

  const ico = document.createElement('span');
  ico.className = 'game-ico';
  ico.textContent = game.icon;

  const meta = document.createElement('span');
  meta.className = 'game-meta';
  const name = document.createElement('strong');
  name.textContent = game.name;
  const sub = document.createElement('small');
  sub.textContent = game.sub;
  meta.append(name, sub);

  btn.append(ico, meta);
  btn.addEventListener('click', () => open(game));
  return btn;
}

function render() {
  hosts.forEach((host) => {
    if (!host) return;
    host.textContent = '';
    SHELF.forEach((game) => host.append(buildItem(game)));
  });
}

function open(game) {
  active = game;
  titleEl.textContent = game.name;
  subEl.textContent = game.sub;
  icoEl.textContent = game.icon;
  frameEl.src = game.src;
  shellEl.hidden = false;
  document.body.classList.add('game-open');
  document.querySelectorAll('.game-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.game === game.id);
  });
}

function close() {
  shellEl.hidden = true;
  frameEl.src = 'about:blank';
  document.body.classList.remove('game-open');
}

document.getElementById('gameClose')?.addEventListener('click', close);

document.getElementById('gameReload')?.addEventListener('click', () => {
  if (active) frameEl.src = active.src;
});

document.getElementById('gameExternal')?.addEventListener('click', () => {
  if (active) window.open(active.src, '_blank', 'noopener');
});

/* Mobile header button, the sign-in CTA, and the "expand" icon all open the shelf. */
['gamesBtn', 'gamesFullBtn', 'authGames'].forEach((id) => {
  document.getElementById(id)?.addEventListener('click', () => open(active || SHELF[0]));
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !shellEl.hidden) close();
});

render();