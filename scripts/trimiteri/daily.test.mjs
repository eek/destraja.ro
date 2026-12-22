import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, TRIMITERI_AUDIT_DIR } from './paths.mjs';
import {
  billNaturalKey,
  conflictNaturalKey,
  buildDailyTriageQueue,
  formatDailyQueueMarkdown,
  leanStep,
} from '../straja-trimiteri-daily.mjs';

describe('straja-trimiteri-daily triage queue', () => {
  it('filters out already-audited bill findings and conflicts by natural key, keeping only new unverified items', () => {
    const billFindings = [
      {
        id: 'BL-0001',
        check: 'bill_insert_collision',
        bill: { slug: 'plx-121-2026', bill_id: 'PL-x 121/2026', chamber: 'camera', stage: 'la comisii', unit_id: 'art-i/pct-1' },
        target: { slug: 'cod-fiscal-2015', cite: 'Codul fiscal', unit_id: 'art-68/alin-4^3' },
        quote: 'Se introduce alin. (4^3)...',
      },
      {
        id: 'BL-0099',
        check: 'bill_targets_repealed_unit',
        bill: { slug: 'plx-999-2026', bill_id: 'PL-x 999/2026', chamber: 'camera', stage: 'la comisii', unit_id: 'art-i/pct-1' },
        target: { slug: 'cod-fiscal-2015', cite: 'Codul fiscal', unit_id: 'art-27' },
        quote: 'La art. 27 se modifică...',
      },
    ];
    const billAudit = {
      items: [
        {
          id: 'BL-OLD-ID',
          check: 'bill_insert_collision',
          bill_slug: 'plx-121-2026',
          target_slug: 'cod-fiscal-2015',
          target_unit_id: 'art-68/alin-4^3',
          verdict: 'TP',
        },
      ],
    };

    const conflicts = [
      {
        id: 'BC-0001',
        conflict_kind: 'concurrent_insert_collision',
        divergent_texts: true,
        target: { slug: 'cod-muncii-2003', cite: 'Codul muncii', unit_id: 'art-260/alin-1/lit-v' },
        bills: [
          { slug: 'plx-82-2026', bill_id: 'PL-x 82/2026', stage: 'raport', op: 'introduce', unit_id: 'art-i/pct-12' },
          { slug: 'plx-111-2026', bill_id: 'Pl-x 111/2026', stage: 'la comisii', op: 'introduce', unit_id: 'art-unic/pct-2' },
        ],
      },
      {
        id: 'BC-0099',
        conflict_kind: 'concurrent_repeal_vs_modify',
        divergent_texts: true,
        target: { slug: 'cod-penal-2009', cite: 'Codul penal', unit_id: 'art-200' },
        bills: [
          { slug: 'b700-2026', bill_id: 'B700/2026', stage: 'la Senat', op: 'abroga', unit_id: 'art-i/pct-1' },
          { slug: 'plx-888-2026', bill_id: 'PL-x 888/2026', stage: 'la comisii', op: 'modifica', unit_id: 'art-i/pct-2' },
        ],
      },
    ];
    const conflictAudit = {
      items: [
        {
          id: 'BC-0002',
          natural_key: 'concurrent_insert_collision|cod-muncii-2003|art-260/alin-1/lit-v|plx-111-2026,plx-82-2026',
          conflict_kind: 'concurrent_insert_collision',
          target_slug: 'cod-muncii-2003',
          target_unit_id: 'art-260/alin-1/lit-v',
          verdict: 'TP',
          bills: [{ slug: 'plx-111-2026' }, { slug: 'plx-82-2026' }],
        },
      ],
    };

    const q = buildDailyTriageQueue({ billFindings, billAudit, conflicts, conflictAudit, day: '2026-12-09' });
    assert.equal(q.totals.unverified_bill_findings, 1);
    assert.equal(q.unverified_bills[0].bill_slug, 'plx-999-2026');
    assert.equal(q.totals.unverified_conflicts, 1);
    assert.equal(q.unverified_conflicts[0].id, 'BC-0099');

    const md = formatDailyQueueMarkdown(q);
    assert.ok(md.includes('PL-x 999/2026'));
    assert.ok(md.includes('BC-0099'));
    assert.ok(!md.includes('PL-x 121/2026'));
  });

  it('produces order-independent natural keys for conflict bill pairs', () => {
    const k1 = conflictNaturalKey({
      conflict_kind: 'concurrent_insert_collision',
      target_slug: 'lege-18-1991',
      target_unit_id: 'art-27/alin-2^4',
      bills: [{ slug: 'plx-452-2026' }, { slug: 'b667-2026' }],
    });
    const k2 = conflictNaturalKey({
      conflict_kind: 'concurrent_insert_collision',
      target: { slug: 'lege-18-1991', unit_id: 'art-27/alin-2^4' },
      bills: [{ slug: 'b667-2026' }, { slug: 'plx-452-2026' }],
    });
    assert.equal(k1, k2);
    assert.equal(
      billNaturalKey({ check: 'bill_insert_collision', bill_slug: 'b1', target_slug: 't1', target_unit_id: 'art-1' }),
      'bill_insert_collision|b1|t1|art-1',
    );
  });
});

describe('leanStep', () => {
  const run = (over) => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lean-'));
    const status = leanStep({ outDir, generate: () => ({ sanctionsCount: 3 }), build: () => ({ ok: true, error: null }), ...over });
    const file = path.join(outDir, 'lean-status.json');
    const saved = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
    fs.rmSync(outDir, { recursive: true });
    return { status, saved };
  };

  it('un eșec, la generare sau la compilare, se întoarce și se ține minte, nu oprește ziua', () => {
    const build = run({ build: () => ({ ok: false, error: 'lake build, ieșire 1: type mismatch' }) });
    assert.deepEqual([build.status.ok, build.saved.ok], [false, false]);
    assert.match(build.status.error, /type mismatch/);
    const gen = run({
      generate: () => {
        throw new Error('amendă minimă peste maximă');
      },
    });
    assert.deepEqual([gen.status.ok, gen.status.error, gen.saved.ok], [false, 'amendă minimă peste maximă', false]);
  });

  it('trece, iar unde Lean nu e instalat nu e nici reușită, nici eșec', () => {
    assert.deepEqual(run({}).status, { ok: true, error: null, sanctions: 3 });
    assert.deepEqual(run({ build: () => null }), { status: { ok: null, error: null, sanctions: 3 }, saved: null });
  });
});

describe('datele publicate', () => {
  it('nu conțin niciun caz infirmat în registre (BV-0023, F-000773, Pl-x 144/2022)', () => {
    const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
    const audit = (f) => read(path.join(TRIMITERI_AUDIT_DIR, f));
    const { broken, bills, conflicts } = read(path.join(ROOT, 'data/trimiteri.json')).verified_rows;
    const fp = (list) => list.filter((x) => x.verdict !== 'TP');
    const laws = new Set(fp(audit('audit-results.json').items).map((x) => [x.bucket.split(':')[0], x.source_slug, x.source_unit, x.target_slug, x.target_unit ?? ''].join('|')));
    assert.deepEqual(broken.filter((r) => laws.has([r.ch, r.ss, r.su, r.ts, r.tu ?? ''].join('|'))).map((r) => r.id), []);
    const ba = audit('bill-audit-results.json');
    const rejected = new Set(fp([...ba.items, ...ba.auto_rejected]).map((x) => billNaturalKey(x)));
    assert.deepEqual(bills.filter((r) => rejected.has([r.ch, r.bs, r.ts, r.tu ?? ''].join('|'))).map((r) => r.id), []);
    const gone = new Set(audit('bill-conflicts-audit.json').rejected.map((x) => x.id));
    assert.deepEqual(conflicts.filter((c) => gone.has(c.id)).map((c) => c.id), []);
  });
});
