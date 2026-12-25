import { changeLang, lang, rtl, t, type Lang } from '../i18n';
import { $ } from './dom';

/** Puts the chosen language into the page, which is written in English. */
export function translatePage() {
  document.documentElement.lang = lang;
  document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  for (const element of document.querySelectorAll<HTMLElement>('[data-text]')) {
    element.textContent = t.page[element.dataset.text as keyof typeof t.page];
  }
  const select = $<HTMLSelectElement>('lang');
  select.value = lang;
  select.onchange = () => changeLang(select.value as Lang);
}
