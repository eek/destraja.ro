import { AlignmentType, BorderStyle, Document, HeadingLevel, Paragraph, TextRun, type IParagraphOptions, type IRunOptions } from 'docx';
import type { BillAnalysis, SenatFormKit } from './types';
import { formatDeadline } from './format';
import { ADDRESSEE, REQUEST, aboutBill, opinionLines, petition, type KitCouncil, type KitVerdict, type OpinionBill, type OpinionChamber, type Signer } from './opinie';

/**
 * Memoriul Word al unui proiect. Același document iese din scripts/straja-docx.mjs (fișierele din public/docs, nesemnate)
 * și din browser (src/lib/docx-client.ts, cu numele și textele cititorului).
 */
export interface MemoInput {
  bill: OpinionBill;
  analysis: { consensus: Pick<BillAnalysis['consensus'], 'initiatorClaim' | 'realityCheck'>; council: KitCouncil };
  /** Cele patru texte ale formularului, cum le-a lăsat cititorul. */
  form: SenatFormKit;
  /** Fără nume: la final rămâne loc de completat de mână. */
  signer?: Signer | null;
  chamber?: OpinionChamber;
}

// Câte o evaluare de fiecare model care a răspuns, fără numele lui: documentul e al cetățeanului care îl semnează. Până pe
// 22 decembrie 2026 aveau titluri de specialitate („Constituționalitate și drept european”), deși toate trei primesc
// aceeași cerere, deci titlul nu se potrivea cu textul de sub el.
const MODEL_KEYS: (keyof KitCouncil)[] = ['agy', 'claude', 'codex'];
const ORDINAL = ['Prima evaluare', 'A doua evaluare', 'A treia evaluare'];
const MODELS_WORD = ['', 'unui model AI', 'a două modele AI', 'a trei modele AI'];

/** Un model care n-a răspuns (limită, eroare) n-are verdict: B731/2026 avea în memoriu „undefined — undefined undefined”. */
const answered = (v: KitVerdict | undefined): v is KitVerdict => v?.status === 'ok';

function perspective(label: string, v: KitVerdict) {
  const notes = [v.constitutionalityNote, v.euLawNote].filter((s) => s?.trim()).join(' ');
  return `${label}: ${v.verdictShort}${notes ? ` — ${notes}` : ''}`;
}

const run = (text: string, opts: IRunOptions = {}) => new TextRun({ text, size: 22, font: 'Calibri', ...opts });
const par = (children: string | TextRun[], opts: IParagraphOptions = {}) =>
  new Paragraph({ spacing: { after: 160 }, alignment: AlignmentType.JUSTIFIED, ...opts, children: typeof children === 'string' ? [run(children)] : children });
const heading = (text: string) => new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 240, after: 120 }, children: [run(text, { bold: true, size: 24 })] });

export function buildMemo({ bill, analysis, form, signer, chamber = 'senat' }: MemoInput): Document {
  const c = analysis.consensus;
  const name = signer?.name.trim();
  const role = signer?.role.trim();
  const views = MODEL_KEYS.map((key) => analysis.council[key])
    .filter(answered)
    .map((v, i, all) => perspective(all.length === 1 ? 'Evaluare' : ORDINAL[i], v));
  const lines = opinionLines(form);

  const children = [
    par([run(`PUNCT DE VEDERE PRIVIND PROIECTUL ${bill.id}`, { bold: true, size: 28 })], { alignment: AlignmentType.CENTER, spacing: { after: 120 } }),
    par([run(`${bill.officialTitle} (cod Senat ${bill.cod}, consultare publică până pe ${formatDeadline(bill.consultationDeadline)})`, { italics: true, size: 20, color: '444444' })], {
      alignment: AlignmentType.CENTER,
      spacing: { after: 300 },
      border: { bottom: { color: '999999', space: 8, style: BorderStyle.SINGLE, size: 6 } },
    }),
    par([run(ADDRESSEE[chamber], { bold: true })], { alignment: AlignmentType.LEFT, spacing: { before: 200, after: 200 } }),
    par(`${petition(name && `${name}${role ? ` (${role})` : ''}`)}, formulez prezentul punct de vedere referitor la ${aboutBill(bill)}.`, { spacing: { after: 240 } }),

    heading('I. Sinteză'),
    par([run('Ce susțin inițiatorii: ', { bold: true }), run(c.initiatorClaim)]),
    par([run('Efectul real în practică: ', { bold: true }), run(c.realityCheck)], { spacing: { after: 240 } }),

    heading('II. Analiza textului'),
    ...views.map((t) => par(t)),

    heading('III. Propunerea și argumentarea'),
    ...lines.map((t) => par(t)),

    heading('IV. Ce solicit'),
    par([run(REQUEST, { bold: true })]),

    par('Cu deosebită considerație,', { spacing: { before: 360, after: 120 } }),
    par([run(name || 'Nume și prenume: ……………………………………', { bold: true })], { spacing: { after: 80 } }),
    ...(name && role ? [par([run(role, { italics: true, size: 20, color: '444444' })])] : []),
    par([run(`Pregătit cu destrajă.ro, pe baza analizei ${MODELS_WORD[views.length]} • Referință proiect: ${bill.id} (cod Senat ${bill.cod})`, { italics: true, size: 18, color: '666666' })], {
      alignment: AlignmentType.LEFT,
      spacing: { before: 240 },
    }),
  ];

  return new Document({ sections: [{ children }] });
}
