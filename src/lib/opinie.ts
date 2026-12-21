import type { AiVerdict, BillAnalysis, EnrichedBill, SenatFormKit } from './types';
import { formatDeadline } from './format';

/**
 * Opinia despre un proiect, scrisă o singură dată: formularul Senatului, memoriul Word (src/lib/memoriu.ts) și e-mailul
 * iau de aici aceleași patru texte și aceeași cerere. Până pe 22 decembrie 2026 memoriul își făcea singur cererea după
 * culoarea riscului: la toate cele nouă proiecte roșii cerea „raport de respingere”, iar formularul cerea modificări.
 * Fără importuri mari: fișierul ajunge în pagină, biblioteca docx doar la cerere.
 */

export type OpinionBill = Pick<EnrichedBill, 'id' | 'cod' | 'officialTitle' | 'consultationDeadline'>;

const VERDICT = ['status', 'modelId', 'riskScore', 'verdictShort', 'keyFindings', 'blindSpotsCaught', 'constitutionalityNote', 'euLawNote'] as const;
export type KitVerdict = Pick<AiVerdict, (typeof VERDICT)[number]>;
export type KitCouncil = Record<keyof BillAnalysis['council'], KitVerdict>;

/** Ce folosește trusa din proiect; restul (documente, opinii, presă) ar pleca degeaba în pagină. */
export type KitBill = OpinionBill &
  Pick<EnrichedBill, 'slug' | 'daysRemaining' | 'sheetUrl' | 'opinionsUrl'> & {
    analysis: {
      consensus: Pick<BillAnalysis['consensus'], 'riskLevel' | 'riskScore' | 'initiatorClaim' | 'realityCheck' | 'senatForm'>;
      council: KitCouncil;
    };
  };

export function kitBill({ id, slug, cod, officialTitle, consultationDeadline, daysRemaining, sheetUrl, opinionsUrl, analysis }: KitBill): KitBill {
  const { riskLevel, riskScore, initiatorClaim, realityCheck, senatForm } = analysis.consensus;
  const { agy, claude, codex } = analysis.council;
  const pick = (v: KitVerdict) => Object.fromEntries(VERDICT.map((k) => [k, v[k]])) as unknown as KitVerdict;
  return {
    id,
    slug,
    cod,
    officialTitle,
    consultationDeadline,
    daysRemaining,
    sheetUrl,
    opinionsUrl,
    analysis: { consensus: { riskLevel, riskScore, initiatorClaim, realityCheck, senatForm }, council: { agy: pick(agy), claude: pick(claude), codex: pick(codex) } },
  };
}

export type OpinionChamber = 'senat' | 'camera';

/** Unde e proiectul acum și cui i se scrie, din același dosar ca datele deschise și MCP-ul (src/lib/open-data.ts). */
export interface KitTarget {
  /** Camera la care e în dezbatere; null: e lege, retras sau respins, deci nu mai e nimic de trimis. */
  chamber: OpinionChamber | null;
  /** „Legea nr. 224/2026”, „Retras de inițiator”. */
  status: string;
  /** Comisiile sesizate în fond, apoi registratura; gol când comisia de la Cameră nu se știe. */
  to: { name: string; email: string; committee: boolean }[];
  /** De ce pot fi depășite textele pregătite (proiectul a trecut la Cameră după analiză). */
  outdated: string | null;
  /** Fișa de la Camera Deputaților, dacă o știm. */
  chamberSheet: string | null;
  /** „Pl-x 774/2026”: comisia de la Cameră știe proiectul după numărul ei. */
  chamberNumber: string | null;
}

/** Cui i se scrie. La Senat, aceeași formulă și pentru proiectele care n-au încă o comisie sesizată. */
export const ADDRESSEE: Record<OpinionChamber, string> = {
  senat: 'Către: Biroul Permanent al Senatului României și comisiile permanente sesizate în fond și pentru aviz',
  camera: 'Către: Camera Deputaților, comisiile sesizate în fond',
};

/** Adevărată și în timpul consultării, și după ea: memoriul descărcat azi poate fi trimis peste o lună. */
export const aboutBill = (b: OpinionBill) => `propunerea legislativă ${b.id}, supusă consultării publice la Senat până pe ${formatDeadline(b.consultationDeadline)}`;

const PETITION = 'exercitarea dreptului de petiționare prevăzut de art. 51 din Constituția României';
/** Începutul memoriului și al e-mailului, cu sau fără numele celui care scrie. */
export const petition = (name?: string) => (name ? `Subsemnatul/a ${name}, în ${PETITION}` : `În ${PETITION}`);

/** Cererea de la final, în memoriu și în e-mail: trimite la propunerea scrisă, nu adaugă alta. */
export const REQUEST = 'Solicit comisiilor sesizate în fond să analizeze acest punct de vedere și să țină seama, în raport, de propunerea de mai sus.';

/** Cele patru câmpuri ale formularului, cu numele lor din memoriu și din e-mail; un câmp golit de cititor nu apare. */
export function opinionLines(form: SenatFormKit): string[] {
  return (
    [
      ['Articol vizat', form.articleRef],
      ['Conținutul propunerii', form.proposalContent],
      ['Argumentare', form.argumentation],
      ['Observații suplimentare', form.otherComments],
    ] as const
  )
    .filter(([, text]) => text.trim())
    .map(([label, text]) => `${label}: ${text.trim()}`);
}

export interface Signer {
  name: string;
  role: string;
}

export function opinionEmail(bill: OpinionBill, form: SenatFormKit, signer: Signer, chamber: OpinionChamber) {
  const lines = opinionLines(form).map((l, i) => `${i + 1}. ${l}`);
  return {
    subject: `Punct de vedere privind propunerea legislativă ${bill.id}${chamber === 'senat' ? ` (cod Senat ${bill.cod})` : ''}`,
    body: [
      ADDRESSEE[chamber],
      `Subiect: Punct de vedere privind ${bill.id}, ${bill.officialTitle}`,
      chamber === 'senat' ? 'Stimați senatori,' : 'Stimați deputați,',
      `${petition()}, vă transmit următorul punct de vedere despre ${aboutBill(bill)}:`,
      lines.join('\n'),
      `${REQUEST} Vă rog să îl înregistrați la dosarul propunerii legislative și să îl transmiteți inițiatorilor.`,
      ['Cu considerație,', signer.name.trim() || '[Numele dvs.]', signer.role.trim()].filter(Boolean).join('\n'),
    ].join('\n\n'),
  };
}
