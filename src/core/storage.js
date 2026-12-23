// localStorage throws in some sandboxed or third-party iframes (itch embeds), so guard it.
(function () {
  window.G.Storage = {
    get(key, fallback = null) {
      try { const v = window.localStorage.getItem(key); return v === null ? fallback : v; } catch (e) { return fallback; }
    },
    set(key, value) {
      try { window.localStorage.setItem(key, String(value)); } catch (e) { /* unavailable: nothing is remembered */ }
    },
  };
})();
