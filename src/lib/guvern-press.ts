import fs from 'node:fs/promises';
import path from 'node:path';
import type { BillNews } from './types';
import type { ChamberPress } from './camera-press';
import { getBillNews } from './bills';
import { getGuvernAnalysis, getGuvernIndex, tipLabel } from './guvern';
import { addDays, todayISO } from './format';

// Cât timp după publicare mai caută indexul de știri articole despre un proiect (DRAFT_FOR din news.py, pe VM-ul de căutare).
const SEARCHED_DAYS = 120;

/**
 * Presa unui proiect al unui minister, din indexul de știri. Un proiect despre care n-am găsit nimic n-are fișier: pagina
 * spune și asta, cu ziua ultimei căutări. null la proiectele mai vechi, pe care nu le mai căutăm.
 */
export async function getGuvernNews(slug: string, published: string): Promise<BillNews | null> {
  const news = await getBillNews(slug);
  if (news || published < addDays(todayISO(), -SEARCHED_DAYS)) return news;
  const run = await fs.readFile(path.join(process.cwd(), 'data', 'news-index-run.json'), 'utf8').then((s) => JSON.parse(s).lastRun as string, () => null);
  // Publicat după ultima căutare: încă nu știm nimic.
  if (!run || run.slice(0, 10) < published) return null;
  return { checkedAt: null, indexCheckedAt: run, articles: [], mentions: [] };
}

let cache: Promise<Map<string, ChamberPress>> | null = null;

/** Presa proiectelor de la ministere cu analiză, pentru listele de presă; proiectul n-are număr, așa că îl numim după fel și minister. */
export function getGuvernPress(): Promise<Map<string, ChamberPress>> {
  cache ??= (async () => {
    const out = new Map<string, ChamberPress>();
    for (const p of (await getGuvernIndex()).proiecte) {
      const [news, analysis] = await Promise.all([getBillNews(p.slug), getGuvernAnalysis(p.slug)]);
      if (!news || !analysis) continue;
      const c = analysis.consensus;
      out.set(p.slug, { id: `${tipLabel(p.tip)} · ${p.institutie}`, slug: p.slug, href: `/guvern/${p.slug}`, plainTitle: c.plainTitle, riskLevel: c.riskLevel, news });
    }
    return out;
  })();
  return cache;
}
