// ULTRON colour themes, one place for the core, the HUD rings and the environment. Crimson (with steel accents)
// is ULTRON's colour and the default; "arc" (teal and amber) is an alternative in the command palette.
(() => {
  const THEMES = {
    arc:     { name: 'Arc',     primary: [64, 230, 220], accent: [255, 178, 64], hot: [120, 255, 245], hue: 182, accentHue: 36, css: { '--crimson': '#1fb8b0', '--crimson-hi': '#46f0e4' } },
    crimson: { name: 'Crimson', primary: [255, 38, 58],  accent: [196, 202, 214], hot: [255, 190, 196], hue: 352, accentHue: 220, css: { '--crimson': '#e0182f', '--crimson-hi': '#ff3b4e' } },
  };
  let id = 'crimson';
  try { id = THEMES[localStorage.getItem('ultron.theme')] ? localStorage.getItem('ultron.theme') : 'crimson'; } catch {}
  const listeners = new Set();
  const apply = () => { for (const [k, v] of Object.entries(THEMES[id].css)) document.documentElement.style.setProperty(k, v); document.documentElement.dataset.theme = id; };
  apply();
  window.UltronTheme = {
    get current() { return THEMES[id]; }, get id() { return id; }, list: Object.keys(THEMES),
    rgba: (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`,
    set(next) { if (!THEMES[next]) return; id = next; try { localStorage.setItem('ultron.theme', id); } catch {} apply(); listeners.forEach((f) => f(THEMES[id])); },
    on(f) { listeners.add(f); },
  };
})();
