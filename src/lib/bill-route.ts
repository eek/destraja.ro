import type { Chamber, Stage } from './open-data-stage';
import { formatDateRo } from './format';
import { isoDate } from './bill-ids';
import { registeredAtChamber } from './cdep-text';

/**
 * Drumul unui proiect prin Parlament, pentru „Unde este proiectul” de pe /legi și /camera: pașii și cel de acum, din
 * stadiul hotărât de senateStage/chamberStage (src/lib/open-data-stage.ts), același ca în datele deschise. Funcții pure,
 * testate în scripts/lib/bill-route.test.mjs.
 */
export interface RouteStep {
  label: string;
  detail: string;
}
export interface Route {
  steps: RouteStep[];
  /** Pasul de acum; steps.length când drumul s-a încheiat cu o lege. */
  now: number;
}

const NAME: Record<Chamber, string> = { senat: 'Senatul', camera: 'Camera Deputaților' };
const other = (c: Chamber): Chamber => (c === 'senat' ? 'camera' : 'senat');
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export interface RouteInput {
  stage: Pick<Stage, 'phase' | 'current_chamber'>;
  /** Camera care votează prima; cealaltă decide la final. */
  first: Chamber;
  /** Camera cu pașii pe rând (comisii, plen); cealaltă e un singur pas. */
  open: Chamber;
  filed: string;
  /** Consultarea publică a Senatului; doar pe /legi. */
  consultation?: string;
  /** Comisiile camerei cu pașii pe rând: „raport până pe 29 decembrie 2026”. */
  committees: string;
  /** Votul fiecărei camere, din fișe (chamberVotes). */
  votes: Partial<Record<Chamber, string>>;
  /** Întors la Parlament: „la cererea Președintelui, pe 14 decembrie 2026”. */
  returned?: string | null;
  /** Legea publicată: „Legea nr. 224/2026, din 11 decembrie 2026”. */
  law?: string | null;
}

/** null când procedura s-a încheiat fără lege (retras, respins, clasat): nu mai e niciun drum de arătat. */
export function billRoute(i: RouteInput): Route | null {
  const { phase, current_chamber: at } = i.stage;
  if (phase === 'withdrawn' || phase === 'rejected' || phase === 'closed') return null;
  const order: Chamber[] = [i.first, other(i.first)];
  const promulgation: [string, RouteStep] = [
    'promulgare',
    { label: 'Promulgare', detail: i.law ?? (phase === 'constitutional_court' ? 'contestată la Curtea Constituțională' : 'și Monitorul Oficial') },
  ];

  if (phase === 'reexamination') {
    const steps: RouteStep[] = [
      { label: 'Depus', detail: i.filed },
      { label: 'Votat de Parlament', detail: 'de amândouă camerele' },
      { label: 'Întors la Parlament', detail: i.returned ?? 'pentru reexaminare' },
      { label: NAME[order[0]], detail: order[0] === 'senat' ? 'votează primul din nou' : 'votează prima din nou' },
      { label: NAME[order[1]], detail: 'decide la final' },
      promulgation[1],
    ];
    return { steps, now: at === order[0] ? 3 : 4 };
  }

  const vote = (c: Chamber) => {
    const v = i.votes[c];
    if (c === i.first) return v ? `prima cameră; ${v}` : 'prima cameră';
    return v ?? 'decide la final';
  };
  const legs = order.flatMap((c): [string, RouteStep][] =>
    c === i.open
      ? [
          ['comisii', { label: c === 'senat' ? 'Comisiile Senatului' : 'Comisiile Camerei', detail: i.committees }],
          ['plen', { label: c === 'senat' ? 'Votul Senatului' : 'Plenul Camerei', detail: vote(c) }],
        ]
      : [['cealalta', { label: NAME[c], detail: vote(c) }]],
  );
  const steps: [string, RouteStep][] = [
    ['depus', { label: 'Depus', detail: i.filed }],
    ...(i.consultation ? [['consultare', { label: 'Consultare publică', detail: i.consultation }] as [string, RouteStep]] : []),
    ...legs,
    promulgation,
  ];
  const now =
    phase === 'law'
      ? null
      : phase === 'after_final_vote' || phase === 'constitutional_court'
        ? 'promulgare'
        : phase === 'public_consultation'
          ? 'consultare'
          : at !== i.open
            ? 'cealalta'
            : phase === 'report' || phase === 'plenary'
              ? 'plen'
              : 'comisii';
  return { steps: steps.map(([, s]) => s), now: now ? steps.findIndex(([k]) => k === now) : steps.length };
}

/** „l-a respins pe 16 noiembrie 2026”, „l-a adoptat tacit pe …”: ultimul vot al fiecărei camere, din pașii fișei. */
export function chamberVotes(timeline: { date: string; action: string }[]): Partial<Record<Chamber, string>> {
  const out: Partial<Record<Chamber, string>> = {};
  const registered = registeredAtChamber(timeline.map((t) => ({ data: t.date, actiune: t.action })));
  for (const t of timeline) {
    const p = fold(t.action);
    const m = p.match(/(?:^|\s)(adoptat|respins)a? de (?:catre )?(senat|camera deputatilor)/);
    const on = isoDate(t.date);
    // Pe fișa Camerei, un vot dinaintea înregistrării e al Senatului, orice cameră ar scrie rândul (registeredAtChamber).
    if (m && on) out[m[2] === 'senat' || (registered && on < registered) ? 'senat' : 'camera'] = `l-a ${m[1]}${/depasirii termenului/.test(p) ? ' tacit' : ''} pe ${formatDateRo(on)}`;
  }
  return out;
}
