// The painted art. An image's name is its path inside assets/, without the extension.
(function () {
  const G = window.G;
  const { Surface } = G;
  const TRIES = 3;
  const WALKER = ['walk1', 'walk2', 'walk3', 'walk4', 'dazed'], FLYER = ['fly1', 'fly2', 'fly3', 'fly4'];
  const THUNKLING = ['run1', 'run2', 'run3', 'run4', 'idle1', 'idle2', 'jump', 'fall', 'dead', 'hat'];
  const FOLDERS = {
    world: ['cave', 'ledge', 'log'], ui: ['logo', 'bubble'], icons: ['shield', 'swift'],
    p1: THUNKLING, p2: THUNKLING, king: ['walk1', 'walk2', 'walk3', 'spit', 'leap', 'dazed'],
    'critters/grub': WALKER, 'critters/blob': WALKER, 'critters/mole': WALKER, 'critters/quill': WALKER, 'critters/rime': WALKER,
    'critters/sting': [...FLYER, 'dazed'], 'critters/bat': [...FLYER, 'hang'], 'critters/wisp': ['fx1', 'fx2', 'fx3', 'fx4', 'puff'],
  };
  const names = Object.entries(FOLDERS).flatMap(([folder, files]) => files.map((file) => `${folder}/${file}`));
  const loaded = {}, failed = [];
  let count = 0;

  // a dropped request is tried again, then becomes an empty picture: a missing sprite must never stop the game
  function load(name, attempt = 1) {
    const image = new Image(), src = `assets/${name}.webp`;
    image.onload = () => { loaded[name] = image; count++; };
    image.onerror = () => {
      if (attempt < TRIES) { setTimeout(() => load(name, attempt + 1), 500 * attempt); return; }
      loaded[name] = Surface.create(32, 32);
      failed.push(src);
      console.warn('[thunk] missing asset:', src);
    };
    image.src = src + (attempt > 1 ? `?again=${attempt - 1}` : '');
  }
  for (const name of names) load(name);

  G.Images = {
    get: (name) => loaded[name],
    names: (folder) => FOLDERS[folder].map((file) => `${folder}/${file}`),
    get progress() { return (count + failed.length) / names.length; },
    get ready() { return count + failed.length === names.length; },
    get report() { return { total: names.length, loaded: count, failed: failed.slice() }; },
  };
})();
