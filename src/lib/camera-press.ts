import fs from 'node:fs/promises';
import path from 'node:path';
import type { BillNews, RiskLevel } from './types';
import { getBillNews } from './bills';
import { getCdepAnalysis, getCdepIndex } from './cdep';

/** Presa unui proiect al Camerei, cu ce trebuie listelor de presă (/presa și „Ce e nou” de pe prima pagină). */
export interface ChamberPress {
  id: string;
  slug: string;
  href: string;
  plainTitle: string;
  riskLevel: RiskLevel;
  news: BillNews;
}

let cache: Promise<Map<string, ChamberPress>> | null = null;

/**
 * Presa proiectelor Camerei cu analiză (data/news/plx-*.json, din indexul de știri: scripts/straja-news.mjs --index), după
 * slug. Proiectele trecute întâi pe la Senat au presa pe pagina lor de la Senat, ca restul paginii.
 */
export function getChamberPress(): Promise<Map<string, ChamberPress>> {
  cache ??= (async () => {
    const dir = path.join(process.cwd(), 'data', 'news');
    const files = (await fs.readdir(dir).catch(() => [] as string[])).filter((f) => /^plx-.+\.json$/.test(f));
    const viaSenate = new Set(((await getCdepIndex())?.proiecte ?? []).filter((r) => r.senat).map((r) => r.slug));
    const out = new Map<string, ChamberPress>();
    for (const f of files) {
      const slug = f.slice(0, -5);
      if (viaSenate.has(slug)) continue;
      const [news, analysis] = await Promise.all([getBillNews(slug), getCdepAnalysis(slug)]);
      if (!news || !analysis) continue;
      const raw = JSON.parse(await fs.readFile(path.join(dir, f), 'utf8')) as { billId?: string };
      const c = analysis.consensus;
      out.set(slug, { id: raw.billId ?? slug, slug, href: `/camera/${slug}`, plainTitle: c.plainTitle, riskLevel: c.riskLevel, news });
    }
    return out;
  })();
  return cache;
}
