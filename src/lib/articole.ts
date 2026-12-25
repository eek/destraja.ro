import fs from 'node:fs/promises';
import path from 'node:path';
import { getBillSummaries, type BillSummary, type Deadline, type Phase } from './open-data';

/**
 * „Acest articol ar putea fi modificat”: pentru fiecare articol dintr-o lege în vigoare, proiectele aflate încă în
 * Parlament care îl modifică. E indexul data/baseline (proiect → act → articole) întors pe dos: act → articol → proiecte.
 *
 * După recenzia din destraja-eval/ideas-gpt63 (Gemini 4 Neon și GPT 6.1 Sol, 14 decembrie 2026):
 * - „încă în Parlament” = în dezbatere la una dintre camere (un proiect respins de prima cameră merge la cea decizională,
 *   deci rămâne), plus cele adoptate care așteaptă promulgarea sau Curtea Constituțională, arătate separat;
 * - spunem doar că mai multe proiecte vizează același articol, nu că „se contrazic”: o inserare după alin. (1) și
 *   înlocuirea alin. (3) nu se bat cap în cap doar pentru că ating același articol;
 * - fiecare potrivire are dovada ei: forma textului citită și instrucțiunea citată din proiect.
 *
 * Se folosește la build: în /date/articole/<id>.json (citit de biblioteca de acte, sub fiecare articol) și pe paginile
 * proiectelor (care articole au în comun cu alte proiecte).
 */

/** Tipul actului din data/baseline („ORDONANȚĂ DE URGENȚĂ”) → cheia din src/lib/acts.ts („oug-…”). */
const KIND: Record<string, string> = { LEGE: 'lege', 'ORDONANȚĂ DE URGENȚĂ': 'oug', ORDONANȚĂ: 'og', HOTĂRÂRE: 'hg', 'DECRET-LEGE': 'decret-lege', DECRET: 'decret' };

/** Fazele în care proiectul a trecut de Parlament, dar nu e încă lege: textul se mai poate schimba la reexaminare sau la CCR. */
const ADOPTED: Phase[] = ['after_final_vote', 'constitutional_court'];

/**
 * Fazele în care un proiect poate rămâne blocat ani de zile (comisii, raport nevotat). Un proiect în una dintre ele, cu
 * cel mai nou număr de înregistrare de acum doi ani sau mai vechi, e „vechi”: apare la urmă, strâns, ca să nu acopere
 * proiectele care chiar se mișcă (la Cameră sunt sute din legislaturile trecute, încă formal în dezbatere).
 */
const CAN_STALL: Phase[] = ['public_consultation', 'committees', 'report', 'plenary'];

/** Ordinea „cât de aproape e de lege”: întâi cele adoptate, apoi plenul și raportul, apoi comisiile și consultarea. */
const MOMENTUM: Phase[] = ['after_final_vote', 'constitutional_court', 'reexamination', 'plenary', 'report', 'sent_to_other_chamber', 'committees', 'public_consultation'];

export interface ArticleBill {
  slug: string;
  /** „B563/2026”, „PL-x 12/2026”. */
  id: string;
  url: string;
  title: string;
  phase: Phase;
  /** Stadiul pe înțeles, ca pe pagina proiectului. */
  status: string;
  /** Adoptat de Parlament, înainte de promulgare sau la CCR. */
  adopted: boolean;
  /** Anul celui mai nou număr de înregistrare (la Senat sau la Cameră). */
  year: number | null;
  /** Blocat: încă la comisii sau cu raportul nevotat, înregistrat acum doi ani sau mai demult. */
  stalled: boolean;
  risk: BillSummary['risk'];
  /** Termenul cel mai apropiat, cu sensul lui (opinii, amendamente, raport), dacă există. */
  next: Pick<Deadline, 'type' | 'audience' | 'label' | 'date'> | null;
  /** Forma textului din care e luată modificarea: „forma inițiatorului”, „forma adoptată de Senat”. */
  form: string | null;
  /** Instrucțiunile din proiect pentru acest articol, citate („La articolul 456, alineatul (1) se modifică…”). */
  instructions: string[];
}

export interface ActArticles {
  /** „portal:171282”, ca id-urile actelor din MCP și din biblioteca de acte. */
  id: string;
  portal_id: number;
  /** „lege-227-2015”, ca în src/lib/acts.ts. */
  key: string | null;
  /** „Legea nr. 227/2015”, cum e citat în proiecte. */
  reference: string;
  acte_url: string;
  /** Articolul („art-456”, „art-76^1”) → proiectele, în ordinea „cât de aproape e de lege”. */
  units: Record<string, ArticleBill[]>;
}

type BaselineFile = {
  slug?: string;
  form?: string;
  acts?: {
    reference?: string;
    tipAct?: string;
    numar?: string;
    an?: string;
    status?: string;
    url?: string;
    articles?: { num?: string; status?: string; instructions?: string[] }[];
  }[];
};

const FORM_LABEL: Record<string, string> = {
  initiator: 'forma inițiatorului',
  actualizata: 'forma actualizată a inițiatorului',
  senat: 'forma adoptată de Senat',
  camera: 'forma adoptată de Camera Deputaților',
};

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();
/** Id-ul unității, ca în biblioteca de acte: „art-76^1”; numerotarea rămâne text („76^1” nu devine „761”). */
export const unitId = (num: string) => `art-${num.toLowerCase().replace(/\s+/g, '')}`;

function nextDeadline(b: BillSummary, today: string): ArticleBill['next'] {
  const d = b.deadlines.filter((x) => x.date >= today).sort((x, y) => x.date.localeCompare(y.date))[0];
  return d ? { type: d.type, audience: d.audience, label: d.label, date: d.date } : null;
}

const rank = (b: ArticleBill) => {
  const i = MOMENTUM.indexOf(b.phase);
  return (b.stalled ? MOMENTUM.length + 1 : 0) + (i < 0 ? MOMENTUM.length : i);
};

/** Anul cel mai nou din numerele proiectului („B604/2026”, „Pl-x 755/2026” → 2026). */
function newestYear(numbers: string[]): number | null {
  const ys = numbers.map((n) => Number(/\/(\d{4})\b/.exec(n)?.[1])).filter((y) => y > 1989);
  return ys.length ? Math.max(...ys) : null;
}

let index: Promise<Map<number, ActArticles>> | null = null;

/** Indexul întreg, o dată pe build: id-ul actului pe Portalul Legislativ → articolele lui vizate de proiecte în curs. */
export function getArticleIndex(): Promise<Map<number, ActArticles>> {
  index ??= (async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date());
    const thisYear = Number(today.slice(0, 4));
    const bySlug = new Map((await getBillSummaries()).map((b) => [b.slug, b]));
    const dir = path.join(process.cwd(), 'data', 'baseline');
    const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.json') && !f.startsWith('_')).sort();
    const acts = new Map<number, ActArticles>();
    for (const f of files) {
      const slug = f.replace(/\.json$/, '');
      const bill = bySlug.get(slug);
      if (!bill || !(bill.in_debate || ADOPTED.includes(bill.phase))) continue;
      let file: BaselineFile;
      try {
        file = JSON.parse(await fs.readFile(path.join(dir, f), 'utf8')) as BaselineFile;
      } catch {
        continue;
      }
      const form = (file.form && FORM_LABEL[file.form]) || file.form || null;
      const year = newestYear(bill.numbers);
      for (const a of file.acts ?? []) {
        const pid = Number(/DetaliiDocument(?:Afis)?\/(\d{1,9})/.exec(a.url ?? '')?.[1]);
        if (a.status !== 'found' || !pid) continue;
        const kind = a.tipAct ? KIND[a.tipAct.toUpperCase()] : undefined;
        const act =
          acts.get(pid) ??
          acts
            .set(pid, {
              id: `portal:${pid}`,
              portal_id: pid,
              key: kind && a.numar && a.an ? `${kind}-${a.numar}-${a.an}` : null,
              reference: tidy(a.reference ?? `${a.tipAct ?? 'Actul'} nr. ${a.numar}/${a.an}`),
              acte_url: `/acte/p/${pid}`,
              units: {},
            })
            .get(pid)!;
        for (const ar of a.articles ?? []) {
          if (ar.status !== 'found' || !ar.num || !/^[0-9a-z^]{1,12}$/i.test(ar.num)) continue;
          const id = unitId(ar.num);
          const list = (act.units[id] ??= []);
          if (list.some((x) => x.slug === slug)) continue;
          list.push({
            slug,
            id: bill.numbers[0] ?? bill.id,
            url: bill.url.replace(/^https:\/\/destraja\.ro/, ''),
            title: clip(tidy(bill.plain_title ?? bill.title), 160),
            phase: bill.phase,
            status: bill.status,
            adopted: ADOPTED.includes(bill.phase),
            year,
            stalled: CAN_STALL.includes(bill.phase) && year != null && year <= thisYear - 2,
            risk: bill.risk,
            next: nextDeadline(bill, today),
            form,
            instructions: (ar.instructions ?? []).map((s) => clip(tidy(s), 400)).slice(0, 4),
          });
        }
      }
    }
    for (const act of acts.values()) {
      for (const list of Object.values(act.units)) list.sort((x, y) => rank(x) - rank(y) || (y.risk?.score ?? 0) - (x.risk?.score ?? 0) || x.id.localeCompare(y.id));
    }
    return acts;
  })();
  return index;
}

/** Articolele unui act vizate de proiecte în curs, pentru /date/articole/<id>.json; null dacă niciunul. */
export async function getActArticles(portalId: number): Promise<ActArticles | null> {
  return (await getArticleIndex()).get(portalId) ?? null;
}

/** Actele cu cel puțin un articol vizat (id-urile de pe Portalul Legislativ), pentru rutele statice. */
export async function getArticleActIds(): Promise<number[]> {
  return [...(await getArticleIndex()).keys()].sort((a, b) => a - b);
}

let unitsOfAct: Promise<Map<string, Map<string, Set<string>>>> | null = null;

/**
 * Cheia actului („lege-227-2015”) → articolul → proiectele în curs care îl schimbă. După act, nu după numărul de pe portal:
 * aceeași lege are acolo un număr pentru forma publicată și altele pentru formele la zi, iar proiectele au fost citite din
 * surse diferite (pe 25 decembrie 2026, 106 legi aveau două sau mai multe numere, iar articolele comune nu se găseau).
 */
function getUnitsByAct() {
  unitsOfAct ??= getArticleIndex().then((index) => {
    const out = new Map<string, Map<string, Set<string>>>();
    for (const act of index.values()) {
      if (!act.key) continue;
      const units = out.get(act.key) ?? out.set(act.key, new Map()).get(act.key)!;
      for (const [unit, bills] of Object.entries(act.units)) {
        const slugs = units.get(unit) ?? units.set(unit, new Set()).get(unit)!;
        for (const b of bills) slugs.add(b.slug);
      }
    }
    return out;
  });
  return unitsOfAct;
}

/** act → alt proiect → articolele comune. `changes` spune dacă proiectul de pe pagină schimbă articolul. */
async function sharedUnits(slug: string, changes: (act: string, unit: string, bills: Set<string>) => boolean) {
  const out = new Map<string, Map<string, string[]>>();
  for (const [act, units] of await getUnitsByAct()) {
    for (const [unit, bills] of units) {
      if (!changes(act, unit, bills)) continue;
      const byBill = out.get(act) ?? out.set(act, new Map()).get(act)!;
      for (const other of bills) if (other !== slug) byBill.set(other, [...(byBill.get(other) ?? []), unit]);
    }
  }
  return out;
}

/**
 * Articolele pe care două proiecte le modifică amândouă, după cheia actului („lege-227-2015” → [„art-456”]), pentru
 * „Alte proiecte care modifică aceeași lege” de pe pagina proiectului. Doar proiectele încă în Parlament sunt în index.
 */
export const sharedArticles = (slug: string) => sharedUnits(slug, (_act, _unit, bills) => bills.has(slug));

/** La fel, pentru un proiect care nu e în Parlament (al unui minister): articolele lui, din data/baseline/<slug>.json. */
export async function sharedWithDraft(slug: string) {
  const file = await fs.readFile(path.join(process.cwd(), 'data', 'baseline', `${slug}.json`), 'utf8').then((s) => JSON.parse(s) as BaselineFile, () => null);
  const own = new Set(
    (file?.acts ?? []).flatMap((a) => {
      const kind = a.tipAct ? KIND[a.tipAct.toUpperCase()] : undefined;
      return a.status === 'found' && kind ? (a.articles ?? []).filter((x) => x.status === 'found' && x.num).map((x) => `${kind}-${a.numar}-${a.an}|${unitId(x.num!)}`) : [];
    }),
  );
  return sharedUnits(slug, (act, unit) => own.has(`${act}|${unit}`));
}

/** „art-76^1” → „art. 76¹”, „art-xxi” → „art. XXI”, pentru afișare. */
export function unitLabel(id: string) {
  const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
  return id.replace(/^art-([ivxlc]+)$/, (_, r: string) => `art. ${r.toUpperCase()}`).replace(/^art-/, 'art. ').replace(/\^(\d+)/, (_, d: string) => [...d].map((c) => SUP[c]).join(''));
}
