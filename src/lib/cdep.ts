// Proiectele de la Camera Deputaților, din data/cdep (scripts/straja-cdep.mjs): lista anului, fișele citite și adresele
// comisiilor. Analizele modelelor, când există, stau ca la Senat în data/analyses/<slug>.json; acolo `senatForm`
// ține propunerea de amendament pentru comisie (aceleași patru câmpuri: articol, text propus, motivare, observații).
import fs from 'node:fs/promises';
import path from 'node:path';
import { type ListMove, claudeOf, listMove } from './score-history';
import type { Amendment, BalanceSummary, BillAmendments, BillAnalysis, BillVersion, BillVersions, CdepSigned } from './types';
import { isStale, staleness } from './fresh';
import { getBalanceSummary } from './balance';
import { getMpContacts } from './mp-contacts';
import { countWord, slugify, todayISO } from './format';
import { modelsAnswered } from './models-answered';
import { handedToSenate, stageOf, type StageKey } from './cdep-text';
import { resolveStatus } from './bill-status';
import { isoDate } from './bill-ids';
import { openSenateConsultation, senateReportCommittees, type SenateInput } from './open-data-stage';
import { handovers } from '../../scripts/lib/senat-link.mjs';

export type { StageKey };

const DIR = path.join(process.cwd(), 'data', 'cdep');
const ANALYSES_DIR = path.join(process.cwd(), 'data', 'analyses');

export interface CdepCommittee {
  idc: number;
  nume: string;
}

export interface CdepSheet {
  bpi: string | null;
  numarCamera: string | null;
  numarSenat: string | null;
  cameraDecizionala: string | null;
  caracter: string | null;
  urgenta: string | null;
  stadiu: string | null;
  /** rol: din eticheta grupului („deputati - PSD:”); lipsește pe fișele citite înainte să-l păstrăm. */
  initiatori: { idm: number; nume: string; partid: string | null; rol?: 'deputat' | 'senator' }[];
  obiect: string | null;
  /** idv: votul din plen (lista nominală de pe cdep.ro), pe fișele citite din noiembrie 2026; vezi data/votes. */
  timeline: { camera: string | null; data: string; actiune: string; idv?: number }[];
  documente?: { url: string; eticheta: string }[];
  comisii?: {
    raport: CdepCommittee[];
    aviz: CdepCommittee[];
    termenAmendamente: string | null;
    termenRaport: string | null;
    /** Termenele scoase de getCdepBill fiindcă sunt dinaintea primului pas al proiectului (greșeli de tipar pe cdep.ro). */
    suspecte?: { label: string; date: string }[];
  } | null;
  /** Consultarea publică de la Cameră (când e prima sesizată): termenul, câte propuneri s-au trimis și formularul de pe cdep.ro. */
  consultare?: { termen: string; propuneri: number; formular: string | null } | null;
  /** Rapoartele comisiilor (PDF pe cdep.ro), cu anexele de amendamente; lipsește pe fișele citite înainte să le păstrăm. */
  rapoarte?: string[];
}

export interface CdepRow {
  slug: string;
  idp: number;
  /** „PL-x 703/2026” sau „Pl-x 668/2026”. */
  numar: string;
  tip: string;
  /** Data înregistrării la Cameră (YYYY-MM-DD). */
  inregistrat: string;
  titlu: string;
  /** Stadiul din lista Camerei („la comisii”, „raport”, „pe ordinea de zi”…) și data lui (ZZ.LL.AAAA). */
  stadiu: string;
  stadiuData: string | null;
  url: string;
  /** Slug-ul proiectului urmărit de la Senat, când e același proiect: atunci are deja pagina lui. */
  senat?: string;
}

export interface CdepBill extends CdepRow {
  cititLa: string;
  fisa: CdepSheet;
  /** Doar la un proiect pe care Camera l-a dat Senatului: unde continuă. */
  urmare?: Handover;
}

/** Ce știm despre un proiect după ce Camera l-a dat Senatului (handovers din scripts/lib/senat-link.mjs). */
export interface Handover {
  /** Ziua în care Camera l-a trimis (YYYY-MM-DD). */
  on: string;
  /** Fișa de la Senat; `path` e pagina ei de pe site, null cât n-are analiză. */
  senat: (SenateInput & { id: string; slug: string; path: string | null; url: string; opinii: number; /** Ziua ultimului pas. */ last: string | null }) | null;
  /** Numărul nou de la Cameră, când s-a întors de la Senat. */
  camera: { slug: string; numar: string } | null;
}

/** Rândul din listă, cu ce afișăm din fișă și din analiză, pentru pagina /camera. */
export interface CdepListItem extends Omit<CdepRow, 'tip' | 'stadiu' | 'stadiuData'> {
  /** Anul înregistrării la Cameră; mai mic decât anul listei pentru proiectele din anii trecuți încă în dezbatere. */
  an: number;
  stage: StageKey;
  /** Pagina proiectului pe site: a lui de la Cameră sau cea de la Senat; null cât timp fișa nu e citită. */
  page: string | null;
  /** Numărul de la Senat de pe fișă („L621/2026”), pentru căutare. */
  senatNr: string | null;
  initiator: string | null;
  raport: string[];
  termenAmendamente: string | null;
  /** oneLiner: rezumatul modelelor, tăiat cât încape pe un card. */
  risk: { level: BillAnalysis['consensus']['riskLevel']; score: number; plainTitle: string; oneLiner: string; move: ListMove | null; models: number } | null;
  /** Încotro a mers textul la ultima schimbare de fond și după ce cameră (din comparația formelor). */
  textChange: { direction: 'mai_riscant' | 'mai_putin_riscant'; after: 'senat' | 'camera' } | null;
  /** Ce e bine și ce strică în textul proiectului, pe scurt (scripts/straja-balance.mjs). */
  balance: BalanceSummary;
  /** Consultarea publică: termenul și câte propuneri s-au trimis. A Senatului (`stage` „senat”) la un proiect dat lui de Cameră. */
  consultare: { termen: string; propuneri: number } | null;
  /** Numărul nou, când proiectul a fost la Senat și s-a întors: „Pl-x 748/2026”. */
  numarNou?: string;
}

/** „Guvernul”, „12 parlamentari” sau „22 de parlamentari”: fișa Camerei scrie „Initiator: Guvern” fără nume, altfel listează parlamentarii. */
export function initiatorLabel(fisa: CdepSheet): string | null {
  const n = fisa.initiatori.length;
  if (!n) return fisa.timeline.length ? 'Guvernul' : null;
  return countWord(n, 'parlamentar', 'parlamentari');
}

/** „L630/22.12.2025” (numărul de la Senat, cu data înregistrării) → „L630/2025”. */
export const senateNumber = (s: string | null | undefined) => {
  const m = s?.match(/^([A-Za-z]+)\s*(\d+)\/(?:\d{1,2}\.\d{1,2}\.)?(\d{4})/);
  return m ? `${m[1].toUpperCase()}${m[2]}/${m[3]}` : null;
};

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

export interface CdepIndex {
  /** Anul curent: lista din data/cdep/index.json. */
  an: number;
  cititLa: string;
  proiecte: CdepRow[];
}

/** Anul înregistrării la Cameră, din „2025-10-20”. */
export const registeredYear = (row: Pick<CdepRow, 'inregistrat'>) => Number(row.inregistrat.slice(0, 4));

/**
 * Lista anului curent (data/cdep/index.json, scripts/straja-cdep.mjs), apoi proiectele din anii trecuți încă în
 * dezbatere sau urmărite deja (data/cdep/ani/<an>.json, scripts/straja-cdep-vechi.mjs). Slug-ul conține anul
 * (plx-400-2025), deci rândurile nu se ciocnesc. `an` și `cititLa` sunt ale anului curent.
 */
export async function getCdepIndex(): Promise<CdepIndex | null> {
  const current = await readJson<CdepIndex>(path.join(DIR, 'index.json'));
  if (!current) return null;
  const files = (await fs.readdir(path.join(DIR, 'ani')).catch(() => [] as string[])).filter((f) => /^\d{4}\.json$/.test(f)).sort().reverse();
  const years = await Promise.all(files.map((f) => readJson<{ proiecte: CdepRow[] }>(path.join(DIR, 'ani', f))));
  const seen = new Set(current.proiecte.map((p) => p.slug));
  const old = years.flatMap((y) => y?.proiecte ?? []).filter((p) => !seen.has(p.slug));
  return { ...current, proiecte: [...current.proiecte, ...old] };
}

export async function getCdepBill(slug: string): Promise<CdepBill | null> {
  const bill = await readJson<CdepBill>(path.join(DIR, 'proiecte', `${slug}.json`));
  return bill && withHandover(saneDeadlines(bill));
}

let handed: ReturnType<typeof handovers> | null = null;

/**
 * Un proiect dat de Cameră Senatului: legătura cu fișa de acolo sau cu numărul nou, dacă s-a întors. Fișa Camerei a rămas
 * cum era: comisiile și consultarea ei nu mai sunt valabile, iar camera care decide la final e acum Camera.
 */
async function withHandover(bill: CdepBill): Promise<CdepBill> {
  if (!/[îi]ncetat/i.test(bill.fisa.stadiu ?? '')) return bill;
  const next = (handed ??= handovers(path.join(process.cwd(), 'data'))).get(bill.slug);
  const on = next?.on ?? handedToSenate(bill.fisa);
  if (!on) return bill;
  const b = next?.senat;
  const senat = b && {
    id: b.id,
    slug: b.slug,
    path: (await getCdepAnalysis(b.slug)) ? `/legi/${b.slug}` : null,
    url: b.sheetUrl,
    opinii: b.opinionsCount,
    last: isoDate(b.timeline.at(-1)?.date),
    stage: b.stage,
    consultationDeadline: isoDate(b.consultationDeadline),
    reportCommittees: senateReportCommittees(b.timeline),
  };
  const camera = next?.camera && { slug: next.camera.slug, numar: next.camera.numar };
  return {
    ...bill,
    urmare: { on, senat: senat || null, camera: camera || null },
    fisa: {
      ...bill.fisa,
      numarSenat: bill.fisa.numarSenat ?? b?.id ?? null,
      cameraDecizionala: camera ? bill.fisa.cameraDecizionala : 'Camera Deputaților',
      comisii: null,
      consultare: null,
    },
  };
}

/**
 * Fișa Camerei are uneori greșeli de tipar la termene: PL-x 738/2026 are „termen depunere amendamente: 18.11.2016”, la un
 * proiect ajuns la Cameră în 2026. Un termen dinaintea primului pas din fișă nu poate fi adevărat, așa că nu-l folosim ca
 * termen (nici în pagină, nici în liste); îl păstrăm în `comisii.suspecte`, ca pagina să-l arate ca notă, cu data din fișă.
 */
export function saneDeadlines(bill: CdepBill): CdepBill {
  const c = bill.fisa.comisii;
  const first = bill.fisa.timeline
    .map((t) => t.data.replace(/^(\d{2})\.(\d{2})\.(\d{4})$/, '$3-$2-$1'))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort()[0];
  if (!c || !first) return bill;
  const bad = (d: string | null) => Boolean(d && d < first);
  if (!bad(c.termenAmendamente) && !bad(c.termenRaport)) return bill;
  const suspecte = [
    ...(bad(c.termenAmendamente) ? [{ label: 'amendamente', date: c.termenAmendamente! }] : []),
    ...(bad(c.termenRaport) ? [{ label: 'raport', date: c.termenRaport! }] : []),
  ];
  const comisii = {
    ...c,
    termenAmendamente: bad(c.termenAmendamente) ? null : c.termenAmendamente,
    termenRaport: bad(c.termenRaport) ? null : c.termenRaport,
    suspecte,
  };
  return { ...bill, fisa: { ...bill.fisa, comisii } };
}

export async function getCdepAnalysis(slug: string): Promise<BillAnalysis | null> {
  return readJson(path.join(ANALYSES_DIR, `${slug}.json`));
}

/** Formele textului și comparațiile lor, dacă proiectul are cel puțin două forme analizate. */
export async function getBillVersions(slug: string): Promise<BillVersions | null> {
  const v = await readJson<BillVersions>(path.join(ANALYSES_DIR, 'versions', `${slug}.json`));
  if (!v || v.versions.length < 2) return null;
  // Forma analizei principale are scorul analizei de acum, ca pagina să nu arate două scoruri pentru același text; până
  // se reface comparația, restul e din analiza anterioară (stale).
  const main = await readJson<BillAnalysis>(path.join(ANALYSES_DIR, `${slug}.json`));
  const mainKey = /^b\d/.test(slug) ? 'actualizata' : main?.version;
  const scores = (a: BillAnalysis) => Object.fromEntries((['agy', 'claude', 'codex'] as const).map((k) => [k, a.council[k]?.status === 'ok' ? a.council[k].riskScore : null]));
  const versions = v.versions.map((x) =>
    main && x.key === mainKey ? { ...x, riskScore: main.consensus.riskScore, riskLevel: main.consensus.riskLevel, scores: scores(main) as BillVersion['scores'], method: main.coverage?.method ?? x.method, agyModel: main.council.agy?.status === 'ok' ? (main.council.agy.modelId ?? x.agyModel) : null, claudeModel: claudeOf(main) } : x,
  );
  return { ...v, versions, stale: isStale(staleness(slug).versions) };
}

/** Primul an pe care îl avem întreg de la Cameră; de aici încep statisticile parlamentarilor și ale partidelor. */
export const COUNTED_SINCE = 2026;

/**
 * Direcția ultimei schimbări de text, pentru carduri, filtre și liste; o comparație învechită nu spune nimic. null și când
 * comparația spune una, iar scorurile celor două forme spun invers cu cel puțin 0,5 puncte (17 comparații pe 22 decembrie
 * 2026): pagina proiectului explică nepotrivirea, dar pe un card „mai riscant” lângă un scor care a scăzut doar încurcă.
 */
export function listChange(v: BillVersions | null | undefined): { direction: 'mai_riscant' | 'mai_putin_riscant'; after: 'senat' | 'camera' } | null {
  const last = v?.changes.at(-1);
  if (!v || v.stale || !last || last.direction === 'la_fel' || last.to === 'initiator' || last.to === 'actualizata') return null;
  const score = (key: string) => v.versions.find((x) => x.key === key)?.riskScore;
  const before = score(last.from);
  const after = score(last.to);
  if (before != null && after != null && (last.direction === 'mai_riscant' ? before - after : after - before) >= 0.5) return null;
  return { direction: last.direction, after: last.to };
}

/** Amendamentele din rapoartele comisiilor, cu autorii lor (data/cdep/amendamente, scris de straja-amendments.mjs). */
export async function getBillAmendments(slug: string): Promise<BillAmendments | null> {
  return readJson<BillAmendments>(path.join(DIR, 'amendamente', `${slug}.json`));
}

export interface MpAmendment {
  slug: string;
  billId: string;
  summary: string;
  status: Amendment['status'];
  effects: NonNullable<Amendment['effects']>;
}

let byMp: Promise<Map<string, MpAmendment[]>> | null = null;
/** Amendamentele fiecărui parlamentar, după slug-ul paginii lui (doar autorii potriviți sigur cu un nume de pe site). */
export function getAmendmentsByMp() {
  byMp ??= (async () => {
    const dir = path.join(DIR, 'amendamente');
    const files = (await fs.readdir(dir).catch(() => [])).filter((f) => f.endsWith('.json'));
    const out = new Map<string, MpAmendment[]>();
    for (const f of files) {
      const data = await readJson<BillAmendments>(path.join(dir, f));
      for (const a of data?.amendments ?? []) {
        for (const who of new Set(a.authors.flatMap((x) => (x.site ? [slugify(x.site)] : [])))) {
          out.set(who, [...(out.get(who) ?? []), { slug: data!.slug, billId: data!.billId, summary: a.summary, status: a.status, effects: a.effects ?? [] }]);
        }
      }
    }
    return out;
  })();
  return byMp;
}

/** Cât mai e de comparat între forme (data/cdep/versions-status.json, scris de straja-council.mjs --versions). */
export async function getVersionsStatus(): Promise<{ comparable: number; compared: number; pending: string[] } | null> {
  return readJson(path.join(DIR, 'versions-status.json'));
}

export async function getCommittees(): Promise<Record<string, { nume: string; url: string; email: string | null }>> {
  return (await readJson(path.join(DIR, 'comisii.json'))) ?? {};
}

/** Proiectele care primesc pagină la noi: fișa citită și neurmărite deja de la Senat. */
export async function getCdepSlugs(): Promise<string[]> {
  const index = await getCdepIndex();
  if (!index) return [];
  const read = new Set((await fs.readdir(path.join(DIR, 'proiecte')).catch(() => [])).map((f) => f.replace(/\.json$/, '')));
  return index.proiecte.filter((p) => !p.senat && read.has(p.slug)).map((p) => p.slug);
}

// Pe card intră trei rânduri; restul rezumatului e pe pagina proiectului.
const clip = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max).replace(/[\s,;:]+\S*$/, '')}…`);

export async function getCdepList(): Promise<CdepListItem[]> {
  const index = await getCdepIndex();
  if (!index) return [];
  return Promise.all(
    index.proiecte.map(async (row) => {
      const bill = await getCdepBill(row.slug);
      // Un proiect al Senatului ajuns la Cameră își păstrează analiza de acolo, ca pe pagina lui (/legi/<proiect>).
      const page = row.senat ?? row.slug;
      const [analysis, versions] = await Promise.all([getCdepAnalysis(page), getBillVersions(page)]);
      const c = analysis?.consensus;
      const { tip: _tip, stadiu: _stadiu, stadiuData: _data, ...rest } = row;
      const status = bill && resolveStatus({ ...bill, stadiu: row.stadiu }, todayISO());
      const atSenate = status && openSenateConsultation(status, todayISO());
      return {
        ...rest,
        an: registeredYear(row),
        stage: status?.stage ?? stageOf(row.stadiu),
        page: row.senat ? `/legi/${row.senat}` : bill ? `/camera/${row.slug}` : null,
        senatNr: senateNumber(bill?.fisa.numarSenat),
        initiator: bill ? initiatorLabel(bill.fisa) : null,
        raport: bill?.fisa.comisii?.raport.map((c) => c.nume) ?? [],
        termenAmendamente: bill?.fisa.comisii?.termenAmendamente ?? null,
        risk: c ? { level: c.riskLevel, score: c.riskScore, plainTitle: c.plainTitle, oneLiner: clip(c.citizenOneLiner || c.summaryTlDr, 260), move: listMove(analysis, todayISO()), models: modelsAnswered(analysis?.council) } : null,
        textChange: listChange(versions),
        balance: await getBalanceSummary(page),
        consultare: atSenate
          ? { termen: atSenate, propuneri: bill?.urmare?.senat?.opinii ?? 0 }
          : bill?.fisa.consultare && status?.stage !== 'senat'
            ? { termen: bill.fisa.consultare.termen, propuneri: bill.fisa.consultare.propuneri }
            : null,
        ...(bill?.urmare?.camera && { numarNou: bill.urmare.camera.numar }),
      };
    }),
  );
}

/** Partidul de pe fișa Camerei, cu numele de pe site: „neafiliati” → Neafiliați, „Minoritati” → Minorități, „SOS RO” → SOS. */
export function cdepParty(raw: string | null): string {
  const p = raw?.trim() ?? '';
  if (!p) return '';
  if (/^neafilia/i.test(p)) return 'Neafiliați';
  if (/^minorit/i.test(p)) return 'Minorități';
  if (/^SOS\b/i.test(p)) return 'SOS';
  return p.toUpperCase();
}

/**
 * Proiectele de la Cameră care au analiză, cu inițiatorii, pentru statisticile parlamentarilor (cele mai noi întâi).
 * Pe fișele citite înainte să păstrăm camera fiecăruia, rolul vine din datele de contact; un partid lipsă rămâne gol,
 * iar computeMpStats îl ia din alt proiect al aceluiași parlamentar.
 */
async function loadSigned(): Promise<CdepSigned[]> {
  const index = await getCdepIndex();
  if (!index) return [];
  const contacts = await getMpContacts();
  // Camera o știm doar când numele s-a potrivit pe lista oficială (în funcție sau cu mandat încetat).
  const chamberOf = new Map(
    Object.entries(contacts)
      .filter(([, c]) => c.matched || c.endedOn)
      .map(([name, c]) => [slugify(name), c.chamber === 'senat' ? 'senator' : 'deputat']),
  );
  // Proiectele înregistrate de la COUNTED_SINCE încoace: cele mai vechi (multe din legislatura 2020–2024) ar aduce în
  // statistici foști deputați. Nu „anul curent”: pe 1 ianuarie ar fi rămas 4.056 din 23.080 de semnături numărate.
  const rows = [...index.proiecte].filter((r) => !r.senat && registeredYear(r) >= COUNTED_SINCE).sort((a, b) => b.inregistrat.localeCompare(a.inregistrat));
  const out = await Promise.all(
    rows.map(async (row): Promise<CdepSigned | null> => {
      const [bill, analysis, versions] = await Promise.all([getCdepBill(row.slug), getCdepAnalysis(row.slug), getBillVersions(row.slug)]);
      if (!bill || !analysis || !bill.fisa.initiatori.length) return null;
      const c = analysis.consensus;
      return {
        id: row.numar,
        slug: row.slug,
        officialTitle: row.titlu,
        stadiu: row.stadiu,
        passed: ['lege', 'promulgare'].includes(resolveStatus({ ...bill, stadiu: row.stadiu }, todayISO()).stage),
        textChange: listChange(versions),
        initiators: bill.fisa.initiatori.map((i) => ({
          name: i.nume,
          role: i.rol ?? chamberOf.get(slugify(i.nume)) ?? '',
          party: cdepParty(i.partid),
        })),
        analysis: { consensus: { riskScore: c.riskScore, riskLevel: c.riskLevel, plainTitle: c.plainTitle } },
      };
    }),
  );
  return out.filter((b) => b !== null);
}

// Pagina fiecărui proiect și a fiecărui parlamentar o cere; o citim o singură dată pe build, ca getAllBills.
let signed: Promise<CdepSigned[]> | null = null;
export function getCdepSigned() {
  signed ??= loadSigned();
  return signed;
}
