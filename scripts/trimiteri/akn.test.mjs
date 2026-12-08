import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aknWorkUri, aknEid, aknRef } from './akn.mjs';

test('aknWorkUri formats national acts, issuer-scoped acts, codes, and undated/unnumbered acts', () => {
  assert.equal(aknWorkUri({ id: 171280, kind: 'lege', number_norm: '227', year: 2015 }), '/akn/ro/act/lege/2015/227');
  assert.equal(aknWorkUri({ id: 215925, kind: 'oug', number_norm: '57', year: 2019 }), '/akn/ro/act/oug/2019/57');
  assert.equal(aknWorkUri({ id: 48752, kind: 'og', number_norm: '92', year: 2003 }), '/akn/ro/act/og/2003/92');
  assert.equal(aknWorkUri({ id: 100, kind: 'hg', number_norm: '1', year: 2016 }), '/akn/ro/act/hg/2016/1');
  assert.equal(aknWorkUri({ id: 200, kind: 'decret-lege', number_norm: '118', year: 1990 }), '/akn/ro/act/decret-lege/1990/118');

  // Non-national act with issuer
  assert.equal(
    aknWorkUri({ id: 300, kind: 'ordin', issuer_key: 'anaf', number_norm: '1802', year: 2014 }),
    '/akn/ro/act/ordin/anaf/2014/1802',
  );

  // Code with adopting law -> uses adopting law URI
  assert.equal(
    aknWorkUri(
      { id: 171282, slug: 'cod-fiscal-2015', kind: 'cod', year: 2015 },
      { id: 171280, kind: 'lege', number_norm: '227', year: 2015 },
    ),
    '/akn/ro/act/lege/2015/227',
  );

  // Standalone code without adopting law
  assert.equal(
    aknWorkUri({ id: 1, slug: 'cod-civil-1864', kind: 'cod', year: 1864 }),
    '/akn/ro/act/cod/1864/civil',
  );

  // Unnumbered act fallback
  assert.equal(
    aknWorkUri({ id: 136287, kind: 'decret-lege', number_norm: null, year: 1990 }),
    '/akn/ro/act/decret-lege/1990/id-136287',
  );
});

test('aknEid converts internal unit paths including superscripts, roman numerals, annexes, and points', () => {
  assert.equal(aknEid(null), null);
  assert.equal(aknEid(''), null);
  assert.equal(aknEid('art-54/alin-3/lit-b'), 'art_54__para_3__point_b');
  assert.equal(aknEid('art-12^1'), 'art_12-1');
  assert.equal(aknEid('art-47/alin-1^1/lit-d^2/pct-3'), 'art_47__para_1-1__point_d-2__item_3');
  assert.equal(aknEid('art-unic'), 'art_unic');
  assert.equal(aknEid('art-i/pct-2'), 'art_i__item_2');
  assert.equal(aknEid('anexa-2'), 'annex_2');
  assert.equal(aknEid('anexa-1^1/art-3'), 'annex_1-1__art_3');
  assert.equal(aknEid('anexa'), 'annex');
  assert.equal(aknEid(['art-54', 'alin-3', 'lit-b']), 'art_54__para_3__point_b');
});

test('aknRef produces work, eid, and full fragment URI', () => {
  assert.deepEqual(
    aknRef({ id: 171280, kind: 'lege', number_norm: '227', year: 2015 }, 'art-54/alin-3/lit-b'),
    {
      work: '/akn/ro/act/lege/2015/227',
      eid: 'art_54__para_3__point_b',
      uri: '/akn/ro/act/lege/2015/227#art_54__para_3__point_b',
    },
  );
  assert.deepEqual(
    aknRef({ id: 171280, kind: 'lege', number_norm: '227', year: 2015 }, null),
    {
      work: '/akn/ro/act/lege/2015/227',
      eid: null,
      uri: '/akn/ro/act/lege/2015/227',
    },
  );
});
