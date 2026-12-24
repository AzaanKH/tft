import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { purchases, readShop, SHOP } from './shop';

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

describe('purchases', () => {
  const full = ['Annie', 'Olaf', 'Zoe', 'Jax', 'Gnar'];
  it('sees a card that is gone while the others stay', () => {
    expect(purchases([full, full, ['Annie', '', 'Zoe', 'Jax', 'Gnar'], ['Annie', '', 'Zoe', '', 'Gnar']])).toEqual([{ at: 2, name: 'Olaf' }, { at: 3, name: 'Jax' }]);
  });
  it('sees the last card go', () => {
    expect(purchases([['', '', 'Zoe', '', ''], ['', '', '', '', '']])).toEqual([{ at: 1, name: 'Zoe' }]);
  });
  it('is not fooled by a new shop, a covered one or one that goes dark', () => {
    expect(purchases([full, ['Vi', '', 'Lux', 'Ekko', 'Zac']])).toEqual([]);
    expect(purchases([full, undefined, ['Annie', undefined, 'Zoe', 'Jax', 'Gnar'], full])).toEqual([]);
    expect(purchases([full, ['', '', '', '', ''], full])).toEqual([]);
  });
});
