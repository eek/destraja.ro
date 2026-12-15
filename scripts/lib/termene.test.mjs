import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDeadlines } from '../../src/lib/termene.ts';

const item = (key, level, score, deadlines) => ({
  key,
  chamber: key.startsWith('b') ? 'senat' : 'camera',
  href: `/x/${key}`,
  numar: key,
  title: key,
  level,
  score,
  events: [],
  deadlines,
  attention: { press: 0, positions: 0, opinions: 0 },
});

test('termenele deschise: de la cel care se închide primul, la aceeași zi întâi riscul mai mare', () => {
  const items = [
    item('b1', 'green', 2, [{ kind: 'consultare-senat', date: '2026-12-16', href: '/legi/b1' }]),
    item('b2', 'red', 8, [{ kind: 'consultare-senat', date: '2026-12-20', href: '/legi/b2' }]),
    item('b3', 'yellow', 5, [{ kind: 'consultare-senat', date: '2026-12-16', href: '/legi/b3' }]),
    item('p1', 'red', 7, [{ kind: 'consultare-camera', date: '2026-12-15', href: '/camera/p1#consultare' }]),
  ];
  const got = openDeadlines(items, '2026-12-15');
  assert.deepEqual(got.map((d) => d.item.key), ['p1', 'b3', 'b1', 'b2']);
  assert.deepEqual(got.map((d) => d.days), [0, 1, 1, 5]);
});

test('un rând pe termen; termenele trecute ies din listă', () => {
  const items = [
    item('p2', 'yellow', 5, [
      { kind: 'consultare-camera', date: '2026-12-14', href: '/camera/p2#consultare' },
      { kind: 'amendamente', date: '2026-12-18', href: '/camera/p2' },
    ]),
    item('p3', 'green', 1, [
      { kind: 'consultare-camera', date: '2026-12-17', href: '/camera/p3#consultare' },
      { kind: 'amendamente', date: '2026-12-22', href: '/camera/p3' },
    ]),
  ];
  const got = openDeadlines(items, '2026-12-15');
  assert.deepEqual(got.map((d) => d.key), ['p3:consultare-camera', 'p2:amendamente', 'p3:amendamente']);
});
