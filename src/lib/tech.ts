// Datele părții tehnice din /metodologie: ce rulează, unde și cu ce. Cifrele se calculează la build din aceleași
// date ca restul site-ului (getAllBills); ce nu se poate număra din date nu apare pe pagină.
import fs from 'node:fs/promises';
import path from 'node:path';
import { getAllBills, getBillExtractedTexts } from './bills';
import { getCdepSlugs } from './cdep';
import { getChamberPress } from './camera-press';
import { getGuvernPress } from './guvern-press';
import { getGuvernIndex } from './guvern';
import { getOugItems } from './ordonante';
import { countOrganisations } from './positions';
import { FEATURED_ID, MODELS, type ModelKey } from './site';
import type { BillAnalysis } from './types';

/**
 * Cum citește scripts/lib/pdf-text.mjs PDF-urile Senatului: MinerU (OpenDataLab) pe tot documentul, cu titluri și
 * tabele, iar Tesseract, prin ocrmypdf, verifică fiecare pagină și o preia unde MinerU sare text sau intră în buclă.
 * Un singur loc de schimbat dacă se schimbă motorul.
 */
export const OCR_ENGINE = { name: 'MinerU', maker: 'OpenDataLab', check: 'Tesseract', via: 'ocrmypdf', language: 'română' } as const;

/**
 * Modelul de decizie care rulează local, pe Mac-ul întreținătorului (scripts/local-models). Răspunde la întrebările
 * fixe din PRESS_QUESTIONS, cu o probabilitate pentru fiecare variantă. (Până pe 15 decembrie 2026, și d1-3B, de la
 * Liquid AI; acum d3-ultra, prin System One, ține locul lui.)
 */
export const LOCAL_MODELS = [
  {
    name: 'GLiDE',
    maker: 'Fastino',
    license: 'Fastino Community License',
    params: '27 de miliarde',
    runtime: 'MLX, pe 8 biți',
    engine: 'MLX',
    weights: 'fastino/GLiDE v1.2, convertit de noi',
  },
] as const;

/** Al doilea cititor al presei: model de decizie deschis, întrebat prin System One, același serviciu ca la comparația pe perechi. */
export const OPEN_READER = { name: 'd3-ultra', maker: 'vLLM', license: 'Apache-2.0', params: '27 de miliarde', runtime: 'prin System One, serviciul gratuit al vLLM' } as const;

/** Al treilea cititor al presei: nu e local, rulează prin Codex, în același mediu izolat ca Gemini, Claude și ChatGPT. */
export const REMOTE_READER = { name: 'GPT-6 Luna', maker: 'OpenAI', runtime: 'prin Codex CLI, fără unelte' } as const;

/** Eticheta apare doar unde cel puțin doi din trei cititori aleg aceeași variantă, fiecare cu atâta încredere (src/lib/press.ts). */
export const LABEL_MIN_CONFIDENCE = 0.6;

export const PRESS_QUESTIONS = [
  { q: 'Ce poziție are față de proiect?', options: ['critic', 'favorabil', 'neutru', 'mixt'] },
  { q: 'Ce fel de sursă e?', options: ['presă națională', 'presă locală', 'de specialitate', 'partid sau politician', 'preluare', 'blog', 'ONG sau instituție'] },
  { q: 'Vorbește chiar despre proiect?', options: ['da', 'nu'] },
  { q: 'E comunicatul de presă al unui partid?', options: ['da', 'nu'] },
] as const;

const ROOT = process.cwd();

/** Versiunea instalată a unui pachet npm, ca „15.5”; null dacă nu se poate citi. */
async function installed(pkg: string) {
  try {
    const { version } = JSON.parse(await fs.readFile(path.join(ROOT, 'node_modules', pkg, 'package.json'), 'utf8'));
    return String(version).split('.').slice(0, 2).join('.');
  } catch {
    return null;
  }
}

const readJson = async <T,>(...file: string[]): Promise<T> => JSON.parse(await fs.readFile(path.join(ROOT, 'data', ...file), 'utf8')) as T;

/** Câte analize publicate a făcut fiecare model și câte au trei, două sau o singură lectură. */
async function readings() {
  const files = (await fs.readdir(path.join(ROOT, 'data', 'analyses'))).filter((f) => f.endsWith('.json'));
  const byModel: Record<ModelKey, number> = { agy: 0, claude: 0, codex: 0 };
  const byCount = { 1: 0, 2: 0, 3: 0 };
  const alone = new Set<ModelKey>();
  for (const f of files) {
    const { council } = await readJson<BillAnalysis>('analyses', f);
    const read = MODELS.map((m) => m.key).filter((k) => council[k]?.status === 'ok');
    for (const k of read) byModel[k] += 1;
    byCount[read.length as 1 | 2 | 3] += 1;
    if (read.length === 1) alone.add(read[0]);
  }
  return { total: files.length, byModel, byCount, alone: MODELS.filter((m) => alone.has(m.key)).map((m) => m.name) };
}

/** Greșelile semnalate de cititori și corectate după ce le-au confirmat toate cele trei modele (scripts/straja-reports.mjs). */
async function fixedReports() {
  const files = (await fs.readdir(path.join(ROOT, 'data', 'reports'))).filter((f) => f.endsWith('.json'));
  const items = (await Promise.all(files.map((f) => readJson<{ items: { status: string }[] }>('reports', f)))).flatMap((r) => r.items);
  return items.filter((i) => i.status === 'fixed').length;
}

export async function getTechFacts() {
  const bills = await getAllBills();
  const feeds = Object.values((await readJson<{ outlets: Record<string, unknown[]> }>('news-feeds.json')).outlets).filter((f) => f.length);
  const guvern = await getGuvernIndex();
  const ordinances = await getOugItems();

  let documents = 0;
  let ocr = 0;
  for (const b of bills) {
    for (const t of await getBillExtractedTexts(b)) {
      documents += 1;
      if (t.ocr) ocr += 1;
    }
  }

  // Presa verificată la ambele camere și la ministere (acolo și la Cameră, din indexul de știri).
  const articles = [...bills.map((b) => b.news), ...[...(await getChamberPress()).values(), ...(await getGuvernPress()).values()].map((p) => p.news)].flatMap((n) => n?.articles ?? []);
  const positions = bills.flatMap((b) => b.positions?.positions ?? []);

  const example = bills.find((b) => b.id === FEATURED_ID) ?? bills[0] ?? null;

  const versions = Object.fromEntries(
    await Promise.all(
      ['next', 'react', 'tailwindcss', 'typescript', 'three', 'docx', 'wrangler', 'pdf-parse'].map(async (p) => [p, await installed(p)] as const),
    ),
  ) as Record<string, string | null>;

  return {
    bills: bills.length,
    /** Proiectele Camerei cu fișă citită (anul curent și cei trecuți), fără cele urmărite deja de la Senat. */
    chamber: (await getCdepSlugs()).length,
    open: bills.filter((b) => b.daysRemaining >= 0).length,
    documents,
    ocr,
    articles: articles.length,
    outlets: new Set(articles.map((a) => a.outlet)).size,
    allowlisted: Object.keys(await readJson<Record<string, unknown>>('news-outlets.json')).length,
    /** Feed-urile citite de indexul de știri și publicațiile lor (data/news-feeds.json). */
    feeds: { count: feeds.reduce((n, f) => n + f.length, 0), outlets: feeds.length },
    ordinances: { count: ordinances.length, since: Math.min(...ordinances.map((o) => o.year)) },
    ministries: { open: guvern.proiecte.filter((p) => p.deschis).length, names: Object.values(guvern.surse).map((s) => s.institutie) },
    readings: await readings(),
    positions: positions.length,
    organisations: countOrganisations(positions),
    corrected: await fixedReports(),
    example,
    versions,
  };
}

export type TechFacts = Awaited<ReturnType<typeof getTechFacts>>;
