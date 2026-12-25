import { expect, test } from 'vitest';
import { createGames } from '../src/games';
import { en } from '../src/i18n/en';
import { he } from '../src/i18n/he';

/** Every text with its path. Functions are called with a sample. */
function texts(node: object, path = ''): [string, string][] {
  return Object.entries(node).flatMap(([key, value]): [string, string][] => {
    const here = `${path}.${key}`;
    if (typeof value === 'object') return texts(value, here);
    return [[here, String(typeof value === 'function' ? value(1, 2) : value)]];
  });
}

test('English has no Hebrew left in it', () => {
  expect(texts(en).filter(([, text]) => /[\u0590-\u05ff]/.test(text))).toEqual([]);
});

test('Hebrew covers every English text', () => {
  expect(texts(he).map(([path]) => path).sort()).toEqual(texts(en).map(([path]) => path).sort());
  const untranslated = texts(he).filter(([, text]) => !/[\u0590-\u05ff]/.test(text)).map(([path]) => path);
  expect(untranslated).toEqual([]);
});

test('every game has a title and an opening line', () => {
  for (const { id } of createGames()) {
    expect(en.titles[id]).toBeTruthy();
    expect(en.lines[id]).toBeTruthy();
  }
});
