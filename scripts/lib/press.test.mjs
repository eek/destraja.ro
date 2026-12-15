import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pressArticle, stanceCounts } from '../../src/lib/press.ts';

const reader = (o = {}) => ({ stance: 'supportive', stanceP: 0.9, source: 'local_news', sourceP: 0.9, about: 0.9, release: 0.1, ...o });
const item = (models) => ({ url: 'https://x.ro/a', title: 't', outlet: 'X', domain: 'x.ro', publishedAt: '2026-12-15', decision: { models } });

test('pressArticle: doi din trei de acord dau poziția', () => {
  const a = pressArticle(item({ glide: reader(), d3: reader(), luna: reader({ stance: 'neutral' }) }), true, 't');
  assert.equal(a.stance, 'supportive');
  assert.equal(a.release, false);
});

test('pressArticle: un comunicat preluat e „doar comunicat”, fără poziție, și nu intră la poziții', () => {
  const r = reader({ release: 0.8 });
  const a = pressArticle(item({ glide: r, d3: r, luna: reader({ release: 0.2 }) }), true, 't');
  assert.equal(a.release, true);
  assert.equal(a.stance, null, 'nici „favorabil”, deși toți trei spun așa');
  assert.equal(stanceCounts([a]).supportive, 0);
});
