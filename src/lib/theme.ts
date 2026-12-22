export type ThemePref = 'system' | 'light' | 'dark';

export const THEME_KEY = 'lastraja-theme';

/** Culoarea barei browserului: câte un meta theme-color pentru fiecare temă a sistemului, în layout. */
export const THEME_COLOR = { light: '#f6f4ee', dark: '#1b2230' } as const;

const BAR = { light: THEME_COLOR.light.toUpperCase(), dark: THEME_COLOR.dark.toUpperCase() };
/**
 * Rulează în <head> înainte de randare, ca pagina să nu clipească în tema greșită. O temă aleasă cu mâna schimbă și bara
 * browserului: un meta al nostru, primul din <head>, câștigă în fața celor din layout, care urmează tema sistemului. Pe
 * acelea nu le schimbăm: React le scrie la loc la fiecare pagină. Culoarea e cu majuscule dinadins: un meta cu exact
 * același nume și conținut ca al lui, React îl ia drept al lui la hidratare și îl scoate la prima navigare.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var t=localStorage.getItem('${THEME_KEY}'),c=${JSON.stringify(BAR)}[t],m;if(c){document.documentElement.setAttribute('data-theme',t);m=document.createElement('meta');m.name='theme-color';m.content=c;m.setAttribute('data-tema','');document.head.prepend(m)}}catch(e){}})();`;

/** Același meta, după o alegere din pagină; la tema sistemului rămân cele din layout. */
function paintBar(pref: ThemePref) {
  document.querySelector('meta[data-tema]')?.remove();
  if (pref === 'system') return;
  const m = document.createElement('meta');
  m.name = 'theme-color';
  m.content = BAR[pref];
  m.dataset.tema = '';
  document.head.prepend(m);
}

export function readThemePref(): ThemePref {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === 'light' || t === 'dark' ? t : 'system';
  } catch {
    return 'system';
  }
}

export function resolvedTheme(): 'light' | 'dark' {
  const attr = document.documentElement.getAttribute('data-theme');
  if (attr === 'light' || attr === 'dark') return attr;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyThemePref(pref: ThemePref) {
  const root = document.documentElement;
  if (pref === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', pref);
  paintBar(pref);
  try {
    if (pref === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, pref);
  } catch {
    // Fără stocare locală alegerea ține până la închiderea paginii.
  }
  window.dispatchEvent(new CustomEvent('lastraja-theme'));
}
