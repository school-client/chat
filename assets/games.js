/**
 * Games shelf — the playable builds live under /games/<id>/ and run in an iframe
 * so the chat keeps its Firebase session while you play.
 */

const SHELF = [
  {
    id: 'ruian',
    name: 'Ruian Client',
    sub: 'Eaglercraft · WASM · Beta 2.0.1',
    icon: '🎮',
    src: 'games/ruian/index.html',
  },
];

const listEl = document.getElementById('gameList');
const shellEl = document.getElementById('gameShell');
const frameEl = document.getElementById('gameFrame');
const titleEl = document.getElementById('gameTitle');
const subEl = document.getElementById('gameSub');
const icoEl = document.getElementById('gameIco');

let active = null;

function render() {
  if (!listEl) return;
  listEl.textContent = '';
  SHELF.forEach((game) => {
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
    listEl.append(btn);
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
  listEl?.querySelectorAll('.game-item').forEach((el) => {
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

document.getElementById('gamesBtn')?.addEventListener('click', () => {
  open(active || SHELF[0]);
});

/* Also reachable before signing in, from the auth card. */
document.getElementById('authGames')?.addEventListener('click', () => {
  open(active || SHELF[0]);
});

document.getElementById('gamesFullBtn')?.addEventListener('click', () => {
  open(active || SHELF[0]);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !shellEl.hidden) close();
});

render();