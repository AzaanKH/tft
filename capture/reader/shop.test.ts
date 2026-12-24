import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { offersOf, readShop, SHOP } from './shop';

describe('readShop', () => {
  const strips = gunzipSync(readFileSync(new URL('./fixtures/shop-1440p.gray.gz', import.meta.url)));
  const size = SHOP.w * SHOP.h;
  const shops = Array.from({ length: strips.length / size }, (_, i) => readShop({ data: strips.subarray(i * size, (i + 1) * size), width: SHOP.w, height: SHOP.h }));
  it('reads the names on the cards, apostrophes, spaces and sparkles included', () => {
    expect(shops).toMatchInlineSnapshot(`
      [
        [
          "Karthus",
          "Yorick",
          "K'Sante",
          "Amumu",
          "Yunara",
        ],
        [
          "",
          "Gnar",
          "Neeko",
          "Taric",
          "",
        ],
        [
          "Rell",
          "Lillia",
          "Yone",
          "Tibbers",
          "Varus",
        ],
        [
          "Locke",
          "Kayle",
          "Nunu & Willump",
          "Locke",
          "Taric",
        ],
        [
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
        ],
      ]
    `);
  });
});

describe('offersOf', () => {
  const full = ['Annie', 'Olaf', 'Zoe', 'Jax', 'Gnar'];
  const dark = ['', '', '', '', ''];
  const next = ['Vi', 'Lulu', 'Lux', 'Ekko', 'Zac'];
  const of = (...readings: [number, (string | undefined)[]][]) => offersOf(readings).map(({ at, cards, bought }) => [at, cards.join(' '), ...bought.map(([card, second]) => `${cards[card]} at ${second}`)]);

  it('sees a card that is gone while the others stay, even if it lights up once more', () => {
    expect(of([1, full], [2, ['Annie', '', 'Zoe', 'Jax', 'Gnar']], [2.1, full], [2.3, ['Annie', '', 'Zoe', 'Jax', 'Gnar']], [3, ['Annie', '', 'Zoe', '', 'Gnar']]))
      .toEqual([[1, 'Annie Olaf Zoe Jax Gnar', 'Olaf at 2', 'Jax at 3']]);
  });
  it('starts a new shop when a card changes, and keeps what was bought just before', () => {
    expect(of([1, full], [1.2, ['', 'Olaf', 'Zoe', 'Jax', 'Gnar']], [1.4, next], [1.6, full])).toEqual([[1, full.join(' '), 'Annie at 1.2'], [1.4, next.join(' ')], [1.6, full.join(' ')]]);
  });
  it('does not take a covered or dark shop for bought cards', () => {
    expect(of([1, full], [2, dark], [3, full], [4, [undefined, undefined, '', '', '']], [5, full])).toEqual([[1, full.join(' ')]]);
  });
  it('sees the last card go, but not when it is there again later', () => {
    const last = ['Annie', '', '', '', ''];
    expect(of([1, ['Annie', 'Olaf', '', '', '']], [2, last], [3, dark], [4, next])[0]).toEqual([1, 'Annie Olaf   ', 'Olaf at 2', 'Annie at 3']);
    expect(of([1, ['Annie', 'Olaf', '', '', '']], [2, last], [3, dark], [4, last])[0]).toEqual([1, 'Annie Olaf   ', 'Olaf at 2']);
  });
  it('takes a name that was misread for a moment for the same card', () => {
    const read = (name: string) => ['Annie', name, 'Zoe', 'Jax', 'Gnar'];
    expect(of([1, read('lllaoi')], [1.1, read('Illaoi')], [2, read('Illaoi')], [3, read('')])).toEqual([[1, 'Annie Illaoi Zoe Jax Gnar', 'Illaoi at 3']]);
    expect(of([1, read('Miss Fortune')], [2, read('MissFortune')], [3, read('Miss Fortune')])).toHaveLength(1);
  });
  it('fills in a card that was hard to read at first', () => {
    expect(of([1, ['Annie', undefined, 'Zoe', 'Jax', 'Gnar']], [1.1, full])).toEqual([[1, full.join(' ')]]);
  });
});
