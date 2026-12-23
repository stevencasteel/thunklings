// Display scale, offscreen canvases, and things painted once per display scale.
// Art is baked at exactly the size it is shown, so a frame of gameplay is mostly plain drawImage calls.
(function () {
  const G = window.G;
  const forget = []; // called when the scale changes
  let scale = 1;

  G.Surface = {
    get scale() { return scale; }, // device pixels per logical pixel
    set scale(s) { if (s !== scale) { scale = s; for (const clear of forget) clear(); } },

    create(width, height) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(width));
      canvas.height = Math.max(1, Math.ceil(height));
      return canvas;
    },
    // A Map that empties itself when the display scale changes.
    cache() {
      const map = new Map();
      forget.push(() => map.clear());
      return map;
    },
    // bake(key) runs once per key and display scale.
    bakeOnce(bake) {
      const baked = this.cache();
      return (key) => {
        let v = baked.get(key);
        if (v === undefined) baked.set(key, (v = bake(key)));
        return v;
      };
    },
    // a canvas painted in logical pixels
    paint(width, height, draw) {
      const canvas = this.create(width * scale, height * scale), c = canvas.getContext('2d');
      c.imageSmoothingQuality = 'high';
      c.scale(scale, scale);
      draw(c);
      return canvas;
    },
  };
})();
