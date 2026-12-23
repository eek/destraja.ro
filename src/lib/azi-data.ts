// Datele pentru „Ce e nou” (src/lib/azi.ts) și pentru termene, adunate la build din aceleași fișiere ca restul site-ului: fișele Senatului
// (data/senat-bills.json), ale Camerei (data/cdep), analizele (data/analyses: prima analiză, refacerile, corecturile),
// presa verificată (data/news), pozițiile organizațiilor (data/positions), opiniile depuse pe senat.ro, publicarea în
// Monitorul Oficial (data/mo/legi.json) și ordonanțele de urgență (data/ordonante). Fără analiză intră doar un proiect al
// Camerei cu un termen deschis: lista termenelor le promite pe toate.
import type { BillAnalysis, EnrichedBill } from './types';
import { getAllBills } from './bills';
import { getChamberPress } from './camera-press';
import { getCdepAnalysis, getCdepBill, getCdepIndex, type CdepBill, type CdepRow } from './cdep';
import { STAGES } from './cdep-text';
import { resolveStatus } from './bill-status';
import { openSenateConsultation } from './open-data-stage';
import { getMoLaws, type MoLaw } from './mo';
import { getOugAnalysis, getOugRows, ougLabel, type OugItem } from './ordonante';
import { REASON_LABEL, bucharestDay, scoreMove } from './score-history';
import { countWord, fmt, todayISO } from './format';
import { daysBetween, type AziDeadline, type AziEvent, type AziItem } from './azi';

/** La build păstrăm două săptămâni de pași, ca lista să rămână plină și dacă site-ul nu se reface câteva zile. */
const KEEP_DAYS = 14;
const RECENT_DAYS = 7;
/** O poziție a unei organizații ține proiectul „în atenție” două săptămâni. */
const POSITION_DAYS = 14;
/** Un proiect analizat la cel mult atâtea zile de la înregistrare e „nou”; altfel e o analiză nouă a unui proiect mai vechi. */
const NEW_BILL_DAYS = 30;

const AT_CHAMBER = new Set(STAGES.filter((s) => s.atChamber).map((s) => s.key));

// „02-11-2026” (Senat) sau „02.11.2026” (Camera) → „2026-11-02”.
const iso = (d: string) => d.slice(0, 10).split(/[-.]/).reverse().join('-');
const commas = (s: string) => s.replace(/ş/g, 'ș').replace(/Ş/g, 'Ș').replace(/ţ/g, 'ț').replace(/Ţ/g, 'Ț');
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const longDay = (d: string) => new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));

/** Prima analiză a proiectului: cea mai veche dintre analiza de acum și rezultatele înlocuite. */
function firstAnalysed(a: BillAnalysis) {
  const all = [a.updatedAt, ...(a.history ?? []).map((h) => h.analyzedAt)].filter(Boolean).sort();
  return all[0] ? bucharestDay(all[0]) : null;
}

function votes(text: string) {
  const p = /pentru\s*=\s*(\d+)/i.exec(text);
  const c = /contra\s*=\s*(\d+)/i.exec(text);
  return p && c ? `: ${p[1]} pentru, ${c[1]} contra` : '';
}

// Comisia, fără „Comisia (pentru)”, cu literă mică: „comisia juridică, de numiri…”, „comisia pentru buget, finanțe…”.
const committee = (name: string) => `comisia ${commas(name.trim()).replace(/^Comisia\s+/i, '')}`;

/** Un rând din fișa Senatului care schimbă etapa, pe înțeles; null pentru restul (avize cerute, termene, adrese). */
export function senateStep(action: string): { text: string; weight: number } | null {
  const a = commas(action.replace(/\s+/g, ' ').trim());
  const p = plain(a);
  if (/^adoptat de senat/.test(p)) return { text: `Adoptat de Senat${votes(a)}`, weight: 90 };
  if (/^respins de senat/.test(p)) return { text: `Respins de Senat${votes(a)}`, weight: 90 };
  if (/aprobat trimiterea initiativei legislative la camera deputatilor/.test(p)) return { text: 'Trimis la Camera Deputaților, care îl dezbate prima', weight: 80 };
  if (/^adoptat[a]? de camera deputatilor/.test(p)) return { text: 'Adoptat de Camera Deputaților', weight: 90 };
  if (/^respins[a]? de camera deputatilor/.test(p)) return { text: 'Respins de Camera Deputaților', weight: 90 };
  if (/promulgat/.test(p)) return { text: 'Promulgat de președinte', weight: 95 };
  if (/^retras de catre initiator/.test(p)) return { text: 'Retras de inițiator', weight: 75 };
  const report = /^(comisia .+?) depune raportul (suplimentar )?cu nr\. ?\S*?-(favorabil|negativ)/i.exec(a);
  if (report) return { text: `Raport ${plain(report[3]) === 'favorabil' ? 'favorabil' : 'negativ'} de la ${committee(report[1])}`, weight: 45 };
  if (/^inscris pe ordinea de zi a plenului senatului/.test(p)) return { text: 'Pe ordinea de zi a plenului Senatului', weight: 30 };
  return null;
}

/** Un rând din fișa Camerei care schimbă etapa; null pentru avize, trimiteri la comisii, Biroul Permanent. */
export function chamberStep(action: string): { text: string; weight: number } | null {
  const a = commas(action.replace(/\s+/g, ' ').trim());
  const p = plain(a);
  if (/adoptat[a]? de camera deputatilor/.test(p))
    return { text: /depasirii termenului/.test(p) ? 'Adoptat tacit de Camera Deputaților (a trecut termenul)' : `Adoptat de Camera Deputaților${votes(a)}`, weight: 90 };
  if (/respins[a]? de (catre )?camera deputatilor/.test(p)) return { text: `Respins de Camera Deputaților${votes(a)}`, weight: 90 };
  if (/adoptat[a]? de senat/.test(p)) return { text: `Adoptat de Senat${votes(a)}`, weight: 90 };
  if (/respins[a]? de (catre )?senat/.test(p)) return { text: 'Respins de Senat', weight: 90 };
  const law = /devine legea nr\. ?(\d+\/\d{4})/i.exec(a);
  if (law) return { text: `A devenit Legea nr. ${law[1]}`, weight: 95 };
  const decree = /promulgat[aă]? prin decret nr\. ?(\d+\/\d{4})/i.exec(a);
  if (decree) return { text: `Promulgat prin decretul nr. ${decree[1]}`, weight: 95 };
  if (/trimitere la presedintele romaniei pentru promulgare/.test(p)) return { text: 'Trimis președintelui la promulgare', weight: 85 };
  if (/^primit de la senat/.test(p)) return { text: 'A ajuns la Cameră, de la Senat', weight: 80 };
  if (/retras/.test(p) && /initiator/.test(p)) return { text: 'Retras de inițiator', weight: 75 };
  const report = /^primire raport (suplimentar )?(favorabil|de respingere)[^:]*de la: ([^;—]+)/i.exec(a);
  if (report) return { text: `Raport ${plain(report[2]) === 'favorabil' ? 'favorabil' : 'de respingere'} de la ${committee(report[3])}`, weight: 45 };
  if (/^inscris pe ordinea de zi a plenului/.test(p) && !/sub rezerva/.test(p)) return { text: 'Pe ordinea de zi a plenului Camerei', weight: 30 };
  return null;
}

/** Pașii din fișă, din ultimele `KEEP_DAYS` zile; în aceeași zi, un singur rând de același fel (rapoartele mai multor comisii). */
function steps(rows: { date: string; action: string }[], parse: (a: string) => { text: string; weight: number } | null, since: string): AziEvent[] {
  const out: AziEvent[] = [];
  for (const r of rows) {
    if (r.date < since) continue;
    const s = parse(r.action);
    if (!s) continue;
    const same = out.find((e) => e.date === r.date && e.weight === s.weight);
    if (same && s.weight === 45) {
      // Mai multe rapoarte în aceeași zi: le numărăm, fără numele comisiilor.
      const n = (Number(/^(\d+) rapoarte/.exec(same.text)?.[1]) || 1) + 1;
      same.text = `${n} rapoarte de la comisii`;
      continue;
    }
    if (same && same.text === s.text) continue;
    out.push({ kind: 'etapa', date: r.date, ...s });
  }
  return out;
}

/** Ce spune analiza: proiect nou sau analiză nouă, scorul mutat de o refacere, o corectură. */
function analysisEvents(a: BillAnalysis, registered: string | null, since: string, newText: string): AziEvent[] {
  const out: AziEvent[] = [];
  const first = firstAnalysed(a);
  if (first && first >= since) {
    if (registered && daysBetween(registered, first) <= NEW_BILL_DAYS) out.push({ kind: 'nou', date: first, text: newText, weight: 70 });
    else out.push({ kind: 'analiza', date: first, text: `Analiză nouă${registered ? `, pentru un proiect din ${registered.slice(0, 4)}` : ''}`, weight: 55 });
  }
  const move = scoreMove(a);
  if (move?.notable && move.date >= since && move.date !== first) {
    const why = move.reasons.map((r) => REASON_LABEL[r].toLowerCase()).join(', ');
    out.push({ kind: 'analiza', date: move.date, text: `Scorul a ${move.to > move.from ? 'urcat' : 'coborât'} de la ${fmt(move.from)} la ${fmt(move.to)}${why ? ` (${why})` : ''}`, weight: 60 });
  }
  const fixed = (a.corrections ?? []).map((c) => c.date.slice(0, 10)).filter((d) => d >= since).sort().at(-1);
  if (fixed) out.push({ kind: 'analiza', date: fixed, text: 'Analiză corectată după semnalarea unui cititor, confirmată în textul oficial', weight: 50 });
  return out;
}

function moEvent(law: MoLaw | undefined, since: string): AziEvent[] {
  if (!law || law.mo.date < since) return [];
  return [{ kind: 'etapa', date: law.mo.date, text: `Publicată în Monitorul Oficial nr. ${law.mo.number}${law.mo.bis ? ' bis' : ''}: Legea nr. ${law.law}`, weight: 100 }];
}

function pressEvent(dates: string[], since: string): AziEvent[] {
  const recent = dates.filter((d) => d >= since).sort();
  if (!recent.length) return [];
  return [{ kind: 'presa', date: recent.at(-1)!, text: recent.length === 1 ? 'Un articol nou în presă' : `${countWord(recent.length, 'articol nou', 'articole noi')} în presă`, weight: 10 }];
}

/** Un proiect din lista Camerei, cu fișa lui. */
type ChamberSheet = { row: CdepRow; bill: CdepBill };

const atChamber = ({ row, bill }: ChamberSheet, today: string) => AT_CHAMBER.has(resolveStatus({ ...bill, stadiu: row.stadiu }, today).stage);

/** Termenele de pe fișa Camerei; contează doar cât proiectul e acolo (atChamber). */
function chamberDeadlines({ bill }: ChamberSheet, href: string): AziDeadline[] {
  const out: AziDeadline[] = [];
  if (bill.fisa.consultare?.termen) out.push({ kind: 'consultare-camera', date: bill.fisa.consultare.termen, href: `${href}#consultare` });
  if (bill.fisa.comisii?.termenAmendamente) out.push({ kind: 'amendamente', date: bill.fisa.comisii.termenAmendamente, href });
  return out;
}

/**
 * Un proiect din lista Senatului. `sheet`: fișa Camerei, dacă a ajuns și acolo; termenele și pașii ei intră în același
 * rând, spre pagina de la Senat, singura pe care o are.
 */
export function senateItem(b: EnrichedBill, law: MoLaw | undefined, since: string, recentSince: string, today: string, sheet?: ChamberSheet): AziItem {
  const c = b.analysis.consensus;
  const rows = b.timeline.map((t) => ({ date: iso(t.date), action: t.action }));
  const registered = rows.find((r) => /^înregistrat la senat/i.test(r.action))?.date ?? null;
  const pressDates = (b.news?.articles ?? []).flatMap((a) => (a.publishedAt ? [a.publishedAt.slice(0, 10)] : []));
  const deadline = iso(b.consultationDeadline);
  const href = `/legi/${b.slug}`;
  const deadlines: AziDeadline[] = b.leftListAt ? [] : [{ kind: 'consultare-senat', date: deadline, href }];
  // O fișă înregistrată la Cameră înaintea proiectului de la Senat e a altui proiect: Pl-x 182/2026, din martie, era legat
  // de B549/2026, din octombrie, fiindcă fișa scria greșit anul numărului de la Senat.
  const chamber = sheet && !(registered && sheet.row.inregistrat < registered) ? sheet : null;
  const there = chamber !== null && atChamber(chamber, today);
  // Fișa Camerei scrie și pașii de la Senat, pe care îi avem deja din fișa Senatului.
  const chamberRows = (chamber?.bill.fisa.timeline ?? []).filter((t) => !/senat/i.test(t.camera ?? '')).map((t) => ({ date: iso(t.data), action: t.actiune }));
  if (there) deadlines.push(...chamberDeadlines(chamber, href));
  return {
    key: b.slug,
    chamber: there ? 'camera' : 'senat',
    href,
    numar: chamber ? `${b.id} (${chamber.row.numar})` : b.id,
    title: c.plainTitle,
    level: c.riskLevel,
    score: c.riskScore,
    events: [
      ...analysisEvents(b.analysis, registered, since, `În consultare la Senat până pe ${longDay(deadline)}`),
      ...steps(rows, senateStep, since),
      ...steps(chamberRows, chamberStep, since),
      ...moEvent(law, since),
      ...pressEvent(pressDates, recentSince),
    ],
    deadlines,
    attention: {
      press: pressDates.filter((d) => d >= recentSince).length,
      positions: (b.positions?.positions ?? []).filter((p) => p.date && daysBetween(p.date.slice(0, 10), today) <= POSITION_DAYS).length,
      opinions: b.publicOpinions.filter((o) => iso(o.date) >= recentSince).length,
    },
  };
}

/**
 * `senat`: consultarea deschisă la Senat, la un proiect dat lui de Cameră, cât fișa de acolo n-are pagină pe site. Când are,
 * termenul e pe rândul ei (senateItem), ca proiectul să nu apară de două ori.
 */
export function chamberItem(sheet: ChamberSheet, a: BillAnalysis | null, law: MoLaw | undefined, since: string, recentSince: string, today: string, pressDates: string[]): AziItem {
  const { row, bill } = sheet;
  const next = bill.urmare?.senat;
  const senat = next && !next.path ? openSenateConsultation(resolveStatus({ ...bill, stadiu: row.stadiu }, today), today) : null;
  const rows = bill.fisa.timeline.map((t) => ({ date: iso(t.data), action: t.actiune }));
  const href = `/camera/${row.slug}`;
  return {
    key: row.slug,
    chamber: senat ? 'senat' : 'camera',
    href,
    numar: senat ? `${row.numar} (${next!.id})` : row.numar,
    title: a?.consensus.plainTitle ?? row.titlu,
    level: a?.consensus.riskLevel ?? null,
    score: a?.consensus.riskScore ?? null,
    events: [
      ...(a ? analysisEvents(a, row.inregistrat, since, `Înregistrat la Cameră pe ${longDay(row.inregistrat)}`) : []),
      ...steps(rows, chamberStep, since),
      ...moEvent(law, since),
      ...pressEvent(pressDates, recentSince),
    ],
    deadlines: senat ? [{ kind: 'consultare-senat', date: senat, href: `${href}#consultare` }] : atChamber(sheet, today) ? chamberDeadlines(sheet, href) : [],
    attention: { press: pressDates.filter((d) => d >= recentSince).length, positions: 0, opinions: 0 },
  };
}

/**
 * O ordonanță de urgență analizată: e deja lege, deci n-are termen. „Nouă” e în ziua analizei, ca un proiect: OUG 53/2026
 * a apărut pe 15 decembrie, iar analiza, pe 16; după ziua publicării, ajungea în listă deja veche.
 */
export function ougItem(x: Pick<OugItem, 'slug' | 'n' | 'year' | 'inForce'> & { mo: NonNullable<OugItem['mo']> }, a: BillAnalysis, since: string): AziItem {
  const c = a.consensus;
  return {
    key: x.slug,
    chamber: 'guvern',
    href: `/ordonante/${x.slug}`,
    numar: ougLabel(x),
    title: c.plainTitle,
    level: c.riskLevel,
    score: c.riskScore,
    events: analysisEvents(a, x.mo.date, since, `Ordonanță de urgență ${x.inForce ? `în vigoare din ${longDay(x.inForce)}` : `publicată pe ${longDay(x.mo.date)}`}`),
    deadlines: [],
    attention: { press: 0, positions: 0, opinions: 0 },
  };
}

const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * Toate proiectele cu ceva de spus în ultimele două săptămâni sau cu un termen încă deschis. Ordinea o face rankToday,
 * în pagină. Proiectele de la Senat ajunse la Cameră rămân pe pagina lor de la Senat (/legi), ca peste tot pe site, cu
 * termenele și pașii de la Cameră (B522/2026, PL-x 815/2026: amendamente până pe 28 decembrie, după votul Senatului).
 */
export async function getTodayItems(today = todayISO()): Promise<AziItem[]> {
  const since = shift(today, -KEEP_DAYS);
  const recentSince = shift(today, -RECENT_DAYS);
  const [senate, index, mo, chamberPress, ordinances] = await Promise.all([getAllBills(), getCdepIndex(), getMoLaws(), getChamberPress(), getOugRows()]);
  const sheets = await Promise.all((index?.proiecte ?? []).map(async (row) => ({ row, bill: await getCdepBill(row.slug), analysis: await getCdepAnalysis(row.slug) })));
  const items: AziItem[] = [];
  const linked = new Map<string, ChamberSheet>();
  for (const { row, bill, analysis } of sheets) {
    if (!bill) continue;
    const senat = row.senat ?? bill.senat;
    if (senat) {
      // Două fișe legate de același proiect: cea înregistrată mai târziu la Cameră.
      if (row.inregistrat >= (linked.get(senat)?.row.inregistrat ?? '')) linked.set(senat, { row, bill });
      continue;
    }
    const pressDates = (chamberPress.get(row.slug)?.news.articles ?? []).flatMap((x) => (x.publishedAt ? [x.publishedAt.slice(0, 10)] : []));
    items.push(chamberItem({ row, bill }, analysis, mo?.bills[row.slug], since, recentSince, today, pressDates));
  }
  items.push(...senate.map((b) => senateItem(b, mo?.bills[b.slug], since, recentSince, today, linked.get(b.slug))));
  for (const x of ordinances) {
    // `risk` lipsește și la o analiză învechită.
    const a = x.mo && x.risk && x.mo.date >= since ? await getOugAnalysis(x.slug) : null;
    if (a) items.push(ougItem({ ...x, mo: x.mo! }, a, since));
  }
  // Fără nimic recent și fără un termen deschis, proiectul nu are ce căuta în listă.
  return items.filter((i) => i.events.length > 0 || i.deadlines.some((d) => d.date >= today));
}
