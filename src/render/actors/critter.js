// Every critter is one painter plus a row in this table: which sheet, how tall, which coat of paint, how it moves.
(function () {
  const G = window.G;
  const { Images, Sprites, Light, Paint } = G;

  const cycle = (name, count, e, fps) => name + (1 + (Math.floor(e.anim * fps) % count));
  const walker = (e) => (isDazed(e) ? 'dazed' : cycle('walk', 4, e, 3 + e.spec.speed * 0.2));
  // food stands out: warm grubs, pink jelly. Nothing else in the cave is pink or the colour of toast.
  const blob = { sheet: 'blob', height: 18.5, coat: 'jelly', reference: 'walk2', frame: walker, wobbles: true };
  const LOOKS = {
    grub: { sheet: 'grub', height: 14.5, coat: 'loaf', reference: 'walk1', frame: walker },
    blob,
    mini: { ...blob, height: 10.5 },
    mole: { sheet: 'mole', height: 17.5, reference: 'walk1', frame: walker },
    quill: { sheet: 'quill', height: 18, reference: 'walk1', frame: walker },
    rime: { sheet: 'rime', height: 16, reference: 'walk1', frame: walker },
    sting: { sheet: 'sting', height: 16.5, reference: 'fly1', frame: (e) => (isDazed(e) ? 'dazed' : cycle('fly', 4, e, 18)) },
    bat: { sheet: 'bat', height: 15, reference: 'fly1', frame: (e) => (e.state === 'hang' ? 'hang' : cycle('fly', 4, e, e.state === 'carry' ? 20 : 13)), bellyUp: true },
    wisp: { sheet: 'wisp', height: 15, reference: 'fx1', frame: (e) => cycle('fx', 4, e, 11), glows: true },
  };
  for (const look of Object.values(LOOKS)) {
    const folder = `critters/${look.sheet}`, reference = `${folder}/${look.reference}`;
    look.images = Images.names(folder);
    look.byFrame = Object.fromEntries(look.images.map((name) => [name.slice(folder.length + 1), name]));
    look.portrait = reference;
    look.heightOf = (image) => look.height * Sprites.ratio(image, reference);
  }

  const isFlying = (e) => e.state === 'air' || e.state === 'blown' || e.state === 'caught';
  function isDazed(e) { return e.state === 'dazed' || (isFlying(e) && e.soft); }
  function flipAbout(c, h, turn) { c.translate(0, -h / 2); turn(); c.translate(0, h / 2); }
  function jitter(e, t) {
    if (e.state === 'aim' || (e.state === 'hang' && e.aim)) return Math.sin(t * 60) * 0.8;
    return e.state === 'dazed' && e.dazeLeft < 0.9 ? Math.sin(t * 50) * 0.9 : 0;
  }

  Paint.critter = function (c, e, t) {
    const look = LOOKS[e.type], image = look.byFrame[look.frame(e)], h = look.heightOf(image);
    c.save();
    c.translate(e.x + jitter(e, t), e.y);
    if (e.state === 'hang') { Sprites.draw(c, image, h); c.restore(); return; }
    if (isFlying(e)) flipAbout(c, h, () => c.rotate(e.rotation));
    if (look.bellyUp && e.state === 'air') flipAbout(c, h, () => c.scale(1, -1));
    c.scale((e.dir < 0 ? -1 : 1) * e.stretchX, e.stretchY);
    if (look.wobbles) { const w = Math.sin(e.anim * 6) * 0.05; c.scale(1 + w, 1 - w); }
    Sprites.draw(c, image, h, look.coat);
    c.restore();
    if (look.glows) Light.glow(c, e.x, e.y - 6, 20 + Math.sin(t * 17) * 2, '255,140,50', 0.42);
    if (e.state === 'dazed') Paint.dizzyStars(c, e.x, e.y - h - 2, t + e.anim, 6, e.dazeLeft < 0.9 ? 0.7 : 1);
  };
  // a still portrait, feet at y
  Paint.critterPortrait = function (c, type, x, y, height) {
    c.save(); c.translate(x, y); Sprites.draw(c, LOOKS[type].portrait, height, LOOKS[type].coat); c.restore();
  };
  // a flame going out. k: 0..1
  Paint.puff = function (c, x, y, k) {
    const image = Images.get('critters/wisp/puff'), h = 11 + k * 8, w = (h * image.width) / image.height;
    c.globalAlpha = 1 - k;
    c.drawImage(image, x - w / 2, y - k * 9 - h, w, h);
    c.globalAlpha = 1;
  };

  Paint.critter.bake = () => { for (const look of Object.values(LOOKS)) for (const image of look.images) Sprites.get(image, look.heightOf(image), look.coat); };
})();
