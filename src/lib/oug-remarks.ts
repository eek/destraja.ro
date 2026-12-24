// Observații pe pagina unei ordonanțe (/ordonante/<slug>): ceva ce nu se vede din textul ei, găsit citind și legile de care
// depinde. Nu vin din analiza modelelor și nu schimbă scorul: sunt texte fixe, fiecare cu sursele ei și cu ziua până la care
// am verificat. Când apare un act care schimbă situația, observația se rescrie sau se scoate de aici.
import { formatDateRo } from './format';

export interface RemarkSource {
  label: string;
  href: string;
  /** Ce scrie acolo, pe scurt; citatele sunt din textul publicat. */
  says: string;
}

export interface OugRemark {
  /** Id-ul secțiunii, pentru legături directe. */
  id: string;
  title: string;
  /** `lead` e începutul îngroșat al paragrafului. */
  body: { lead?: string; text: string }[];
  sources: RemarkSource[];
  /** Ziua ultimei verificări (ISO) și ce am citit până atunci. */
  checked: string;
  covers: string;
  /** Din ziua asta (ISO) textul nu mai e de actualitate fără o nouă verificare; pagina o spune. */
  reviewFrom: string;
}

const REMARKS: Record<string, OugRemark> = {
  'oug-54-2026': {
    id: 'vouchere-2027',
    title: 'Voucherele de vacanță din 2027 stau pe o regulă care se abrogă la 1 ianuarie',
    body: [
      {
        text: 'Ordonanța prevede pentru 2027 vouchere de 1.000 de lei pentru angajații instituțiilor publice cu salariul de bază net de cel mult 6.000 de lei. Regula e scrisă în OUG nr. 8/2009, iar Legea nr. 165/2018 spune că OUG nr. 8/2009 se abrogă chiar la 1 ianuarie 2027. N-am găsit niciun act care să mute data.',
      },
      {
        lead: 'Dacă lucrezi la stat:',
        text: 'dacă nu se schimbă nimic, de la 1 ianuarie nu e sigur că mai ai dreptul la cei 1.000 de lei. Voucherele trec atunci la Legea nr. 165/2018, dar ordonanța nu lasă instituțiile publice să dea în 2027 bilete de valoare după această lege, în afară de tichetele de creșă.',
      },
      {
        lead: 'Pe cine nu privește:',
        text: 'militarii, polițiștii și ceilalți angajați din apărare, ordine publică și securitate au regula lor, în altă ordonanță, care rămâne. Angajatorii privați pot da vouchere după Legea nr. 165/2018.',
      },
      {
        lead: 'Ce nu știm:',
        text: 'cum vor aplica instituțiile cele două texte. Se poate susține că ordonanța, fiind mai nouă, ține regula în viață fără s-o spună. În 2018, 2020 și 2021 însă, ordonanțele care au prelungit voucherele au mutat și data abrogării. Un act nou poate lămuri lucrurile, înainte de 1 ianuarie sau după.',
      },
      {
        lead: 'Ce poți verifica din 1 ianuarie:',
        text: 'caută pe legislatie.just.ro forma la zi a Legii nr. 165/2018, la art. 36 alin. (2). Dacă acolo scrie o dată mai târzie, regula voucherelor a rămas. Dacă scrie tot 1 ianuarie 2027, întreabă la instituția ta dacă dă vouchere în 2027 și după ce text de lege.',
      },
    ],
    sources: [
      {
        label: 'OUG nr. 54/2026, art. 2, 3 și 37',
        href: '/acte/oug-54-2026',
        says: 'voucherele de 1.000 de lei, regula pentru apărare și ordine publică, biletele de valoare oprite în 2027',
      },
      {
        label: 'Legea nr. 165/2018, art. 36 alin. (2)',
        href: '/acte/lege-165-2018#art-36',
        says: '„La data de 1 ianuarie 2027 se abrogă Ordonanța de urgență a Guvernului nr. 8/2009”',
      },
      {
        label: 'Avizul Consiliului Legislativ la B616/2026',
        href: 'https://www.senat.ro/legis/PDF/2026/26L687LG.PDF',
        says: 'dat înainte de ordonanță, la un proiect despre vouchere: OUG nr. 8/2009 „urmează a fi abrogată începând cu data de 1 ianuarie 2027”',
      },
      {
        label: 'OUG nr. 226/2020, art. IX și X',
        href: '/acte/oug-226-2020',
        says: 'cum s-a făcut în 2020: suma voucherelor și data abrogării, schimbate împreună',
      },
    ],
    checked: '2026-12-24',
    covers: 'Monitorul Oficial până la nr. 1054 din 24 decembrie, fără numerele bis',
    reviewFrom: '2027-01-01',
  },
};

export const remarkSlugs = Object.keys(REMARKS);

/** Observația ordonanței, cu rândul despre verificare așa cum trebuie citit în ziua `today` (ISO); null când n-are. */
export function ougRemark(slug: string, today: string): (OugRemark & { status: string; outdated: boolean }) | null {
  const r = Object.hasOwn(REMARKS, slug) ? REMARKS[slug] : null;
  if (!r) return null;
  const outdated = today >= r.reviewFrom;
  const status = `Verificat pe ${formatDateRo(r.checked)}: ${r.covers}.`;
  return { ...r, outdated, status: outdated ? `${status} Textul e scris înainte de ${formatDateRo(r.reviewFrom)} și n-a mai fost verificat de atunci.` : status };
}
