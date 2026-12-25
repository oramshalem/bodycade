import { read, write } from '../storage';
import { en, type Strings } from './en';
import { he } from './he';

export type { LineId } from './en';

const LANGUAGES = { en, he };
export type Lang = keyof typeof LANGUAGES;

function choose(): Lang {
  const saved = read('lang');
  if (saved === 'en' || saved === 'he') return saved;
  return /^(he|iw)\b/i.test(navigator.language) ? 'he' : 'en';
}

/** Fixed until the page reloads, so nothing has to redraw its texts. */
export const lang = choose();
export const t: Strings = LANGUAGES[lang];
export const rtl = lang === 'he';

export function changeLang(next: Lang) {
  write('lang', next);
  location.reload();
}
