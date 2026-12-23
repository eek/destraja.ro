import fs from 'node:fs/promises';
import path from 'node:path';

// Datele paginii /trimiteri/legi-ca-date, scrise de mână cu scripts/trimiteri/legi-ca-date.mjs. Nu se refac zilnic: pagina
// spune data la care au fost făcute.

export interface LawXmlFile {
  slug: string;
  kind: 'act' | 'bill';
  name: string;
  title: string;
  /** Forma legii (data ultimei modificări prinse) sau ziua formei proiectului. */
  form: string | null;
  articles: number;
  refs: number;
  bytes: number;
  file: string;
}

export interface LawXmlPart {
  slug: string;
  name: string;
  file: string;
  /** Textul din lege, câte un rând pentru fiecare paragraf. */
  text: string[];
  code: string;
  /** Bucățile din XML de subliniat. */
  mark: string[];
}

/** Un tip de semnalare: câte erau, câte au fost trase la întâmplare și câte s-au confirmat. */
export interface SampleRow {
  check: string;
  pool_size: number;
  n: number;
  tp: number;
}

export interface LawsAsData {
  run_on: string;
  data_date: string;
  /** Commitul în care se găsesc exportul și proiectul Lean; din main au plecat pe 22 decembrie 2026. */
  commit: string;
  whole: { acts: number; articles: number; bytes: number; fines: number; prison_terms: number; deadlines: number };
  files: LawXmlFile[];
  examples: { id: string; parts: LawXmlPart[] }[];
  lean: {
    toolchain: string;
    theorems: number;
    on_facts: number;
    on_models: number;
    examples: { id: string; kind: 'regula' | 'fapte' | 'model'; file: string; code: string }[];
  };
  sample: { drawn_on: string; judged_by: string; laws: SampleRow[]; bills: SampleRow[] };
}

export async function getLawsAsData(): Promise<LawsAsData | null> {
  try {
    return JSON.parse(await fs.readFile(path.join(process.cwd(), 'data/legi-ca-date.json'), 'utf8')) as LawsAsData;
  } catch {
    return null;
  }
}
