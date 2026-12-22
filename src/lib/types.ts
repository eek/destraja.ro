import type { ScoreHistoryEntry } from './score-history';
export type RiskLevel = 'red' | 'yellow' | 'green';

export interface Initiator {
  name: string;
  role: string;
  party: string;
  note?: string;
}

export interface BillPdf {
  type: 'forma_initiatorului' | 'expunere_motive' | 'adresa_inaintare' | 'aviz' | 'other';
  label: string;
  url: string;
}

export interface TimelineItem {
  date: string;
  action: string;
}

export interface PublicOpinion {
  regNo: string;
  date: string;
  author: string;
  text: string;
}

export interface SenatFormKit {
  articleRef: string; // max 50 chars
  proposalContent: string; // max 400 chars
  argumentation: string; // max 400 chars
  otherComments: string; // max 400 chars
}

export interface AiVerdict {
  model: 'agy' | 'claude' | 'codex';
  modelName: string;
  /** Versiunea lui Gemini (de exemplu gemini-4-hydrogen-high); lipsește la analizele de dinainte de 13 noiembrie 2026. */
  modelId?: string;
  cliCommand: string;
  status: 'ok' | 'error';
  riskScore: number;
  riskLevel: RiskLevel;
  verdictShort: string;
  keyFindings: string[];
  blindSpotsCaught: string;
  constitutionalityNote: string;
  euLawNote: string;
  senatForm?: SenatFormKit;
}

export interface BillAnalysis {
  billId: string;
  slug: string;
  updatedAt: string;
  consensus: {
    riskScore: number;
    riskLevel: RiskLevel;
    plainTitle: string;
    citizenOneLiner?: string;
    summaryTlDr: string;
    initiatorClaim: string;
    realityCheck: string;
    affectedGroups: string[];
    senatForm: SenatFormKit;
  };
  council: {
    agy: AiVerdict;
    claude: AiVerdict;
    codex: AiVerdict;
  };
  // Analize refăcute după rapoarte de cititori confirmate de toate cele trei modele
  // (scripts/straja-reports.mjs). Nu conțin textul raportului.
  corrections?: AnalysisCorrection[];
  /** Forma analizată, la Cameră (și la analizele pe forme de la Senat). */
  version?: string;
  /** Cât din text au primit modelele (de la whole-text-v1, 19 noiembrie 2026: tot textul normativ). */
  coverage?: { method: string; form?: string; billChars?: number; ordinanceChars?: number; memoChars?: number; memoSupplied?: number; marker?: string | null };
  /** Rezultatele de dinainte, când analiza a fost refăcută (cel mai nou primul; src/lib/score-history.ts). */
  history?: ScoreHistoryEntry[];
  /** Titlul, rezumatul și „ce face în realitate”, comparate cu textul și cu cele trei răspunsuri; lipsește până la verificare. */
  check?: AnalysisCheck;
}

/** Verificarea rezumatului (scripts/straja-rezumat.mjs). Textele corectate sunt deja în `consensus`. */
export interface AnalysisCheck {
  /** `updatedAt` al analizei verificate; dacă analiza are altul, verificarea se reface. */
  analysis: string;
  checkedAt: string;
  model: ModelKey;
  modelId: string;
  corrected: {
    field: 'plainTitle' | 'summaryTlDr' | 'realityCheck';
    /** Textul scris de model, dinainte de corectură. */
    before: string;
    /** Pentru fiecare schimbare, citatul din text. La un lucru care lipsea (`wrong` null), `found` e modelul care îl găsise. */
    proofs: { wrong: string | null; why: string | null; article: string | null; quote: string; found?: ModelKey }[];
  }[];
  /** Cel mult trei puncte pe care modelele se contrazic. */
  disagreements: ModelDisagreement[];
}

export interface ModelDisagreement {
  topic: string;
  /** Ce susține fiecare, pe scurt (`says`), și vorbele din răspunsul lui (`said`), găsite acolo cuvânt cu cuvânt. */
  positions: { model: ModelKey; says: string; said: string }[];
  /** Ce spune textul oficial, cu articolul și citatul găsit cuvânt cu cuvânt în proiect sau în legea în vigoare. */
  text: string;
  article: string | null;
  quote: string;
}

export interface AnalysisCorrection {
  date: string;
  target: 'consensus' | 'agy' | 'claude' | 'codex';
  reportId: string;
  /** Pentru corecturile făcute de mână: ce s-a schimbat, afișat în locul textului standard. */
  note?: string;
}

/** Articole de presă găsite de scripts/straja-news.mjs și verificate pe pagina sursei. */
export interface BillNews {
  /** Ultima căutare pe web cu cele trei modele; null la proiectele găsite doar din indexul de știri (Camera, legile). */
  checkedAt: string | null;
  /** Ultima rulare din indexul de știri (straja-news --index), când e mai nouă decât căutarea pe web. */
  indexCheckedAt?: string;
  /** Articolele chiar despre proiect: pe ele le numărăm peste tot. */
  articles: PressArticle[];
  /** Articolele care doar pomenesc proiectul, pe pagina lui, separat. */
  mentions: PressMention[];
}

/** Ce predomină în articol față de proiect, clasificat de cei trei cititori (scripts/straja-stance.mjs). */
export type PressStance = 'critical' | 'supportive' | 'neutral' | 'mixed';

export interface PressMention {
  url: string;
  title: string;
  outlet: string;
  domain: string;
  publishedAt: string | null;
}

export interface PressArticle extends PressMention {
  /** Null dacă nu l-au clasificat la fel cel puțin doi cititori sau dacă e doar un comunicat (`release`). */
  stance: PressStance | null;
  /** Comunicatul sau declarațiile cuiva, publicate ca știre: pe site, „Doar comunicat”, fără poziție. */
  release: boolean;
}

/**
 * Presa pe scurt, pentru carduri și liste. Păstrăm datele de publicare, nu doar numărul celor noi, ca
 * browserul să recalculeze „nou” pentru ziua de azi între două build-uri.
 */
export interface PressSummary {
  count: number;
  dates: string[];
  recent: number;
  latest: PressArticle | null;
  stances: Record<PressStance, number>;
}

/** Avizul negativ CES: număr și dată din cronologia Senatului, PDF-ul și motivele pe scurt (scripts/straja-ces.mjs). */
export interface CesOpinion {
  number: string | null;
  date: string | null;
  pdfUrl: string | null;
  /** Fiecare motiv are un citat găsit, cuvânt cu cuvânt, în textul avizului. */
  reasons: { text: string; quote: string }[];
}

export type PositionStance = 'retragere' | 'respingere' | 'modificare' | 'sustinere';

/**
 * Poziția publică a unei organizații despre proiect (scripts/straja-positions.mjs): o scrisoare, o petiție, un
 * punct de vedere. Verificată pe documentul original: pomenește proiectul și conține citatul.
 */
export interface CivicPosition {
  issuer: string;
  stance: PositionStance;
  /** Cere eliminarea unor prevederi, nu doar schimbarea lor (reiese din citat). */
  removesProvisions?: boolean;
  documentType: string | null;
  title: string | null;
  quote: string;
  date: string | null;
  pageUrl: string | null;
  documentUrl: string | null;
  domain: string;
  /** Sursa e o publicație din lista de presă urmărită. */
  viaPress: boolean;
  /** Pagina e pe site-ul emitentului (domeniul e numele, acronimul sau inițialele lui); altfel e o relatare. */
  ownSite: boolean;
  /** Din lista numerotată a documentului: doar organizațiile cu nume, persoanele fizice doar numărate. */
  signatories: { organizations: number; individuals: number; names: string[] } | null;
  /** Câte organizații au semnat după document („peste 1.100 de organizații”), când n-are o listă pe care s-o numărăm noi. */
  claimed: { organizations: number; relation: 'peste' | 'cel-putin' | 'aproape' | 'circa' | 'exact' } | null;
  verifiedAt: string;
}

export interface BillPositions {
  checkedAt: string | null;
  positions: CivicPosition[];
}

/** Pozițiile pe scurt, pentru carduri și /presa: câte organizații distincte cer ce, și propoziția de afișat. */
export interface PositionsSummary {
  count: number;
  /** Cer retragerea, respingerea sau modificarea, fiecare organizație o singură dată. */
  against: number;
  /** `against`, ca text: „376”, „peste 1.100” (`claimed`) sau null când a semnat și cine nu știm câți sunt. */
  againstLabel: string | null;
  /** Numărul e cel scris în document, nu numărat de noi dintr-o listă. */
  claimed: boolean;
  line: string | null;
}

/** Rezumatul din BillBalance pentru casetele din liste: cât cântărește fiecare punct, problema cea mai gravă și reparația. */
export type BalanceSummary = {
  good: BalanceItem['weight'][];
  bad: BalanceItem['weight'][];
  worst: string | null;
  fix: BillBalance['fix'];
} | null;

export interface EnrichedBill {
  cesNegative: boolean;
  balance: BalanceSummary;
  ces: CesOpinion | null;
  positions: BillPositions | null;
  id: string;
  slug: string;
  cod: string;
  officialTitle: string;
  consultationDeadline: string;
  /** Termenul afișat inițial de Senat, când proiectul a ieșit din consultare înainte de el (vezi leftListAt). */
  announcedDeadline?: string;
  /** Ziua în care proiectul nu mai era în lista de consultare, înainte de termenul anunțat. */
  leftListAt?: string;
  daysRemaining: number;
  opinionsCount: number;
  sheetUrl: string;
  opinionsUrl: string;
  initiators: Initiator[];
  parties: string[];
  isCrossParty: boolean;
  emergencyRequested: boolean;
  emergencyApproved: boolean;
  stage: string;
  pdfs: BillPdf[];
  timeline: TimelineItem[];
  publicOpinions: PublicOpinion[];
  analysis: BillAnalysis;
  news: BillNews | null;
  /** Numărul de la Senat (B… sau, după prezentarea în Biroul permanent, L…), din antetul fișei. */
  senatNr?: string | null;
  /** „Senat” pentru toate proiectele din consultare: Camera Deputaților decide la final. */
  firstChamber?: string | null;
  lawType?: string | null;
  /** Fișa aceluiași proiect la Camera Deputaților, legată și verificată de scripts/straja-camera.mjs. */
  camera: CameraLink | null;
}

export interface CameraLink {
  idp: number;
  /** „BP760/2026” (propunere a deputaților, trimisă întâi la Senat) sau „PL-x 691/2026”. */
  numar: string;
  tip: string;
  /** Data înregistrării la Cameră (YYYY-MM-DD). */
  inregistrat: string;
  url: string;
  cameraDecizionala: string | null;
  stadiu: string;
  stadiuData: string | null;
}

type ModelKey = 'agy' | 'claude' | 'codex';

/** Cât trebuie dintr-un proiect pentru statisticile parlamentarilor; BillLite (Senat) și CdepSigned (Cameră) se potrivesc. */
export interface Signed {
  id: string;
  initiators: Initiator[];
  analysis: { consensus: Pick<BillAnalysis['consensus'], 'riskScore' | 'riskLevel'> };
}

/** Un proiect de la Camera Deputaților cu analiză, cu inițiatorii lui, pentru paginile parlamentarilor. */
export interface CdepSigned extends Signed {
  slug: string;
  officialTitle: string;
  stadiu: string;
  /** A devenit lege sau e la promulgare. */
  passed: boolean;
  /** Încotro a mers textul la ultima schimbare de fond (din comparația formelor) și după ce cameră. */
  textChange: { direction: 'mai_riscant' | 'mai_putin_riscant'; after: 'senat' | 'camera' } | null;
  analysis: { consensus: Pick<BillAnalysis['consensus'], 'riskScore' | 'riskLevel' | 'plainTitle'> };
}

/** Autorul unui amendament, cum apare în raportul comisiei; `site` e numele lui de pe site, când potrivirea e sigură. */
export interface AmendmentAuthor {
  name: string;
  role: string | null;
  party: string | null;
  site: string | null;
}

/** Un amendament din anexele raportului de comisie (scripts/straja-amendments.mjs). */
export interface Amendment {
  nr: string | null;
  article: string | null;
  status: 'admis' | 'respins';
  authors: AmendmentAuthor[];
  /** Când l-a propus comisia, nu un parlamentar anume. */
  byCommittee: string | null;
  /** Când l-a propus un grup parlamentar întreg („Grupul parlamentar AUR”); lipsește în fișierele mai vechi. */
  byGroup?: string | null;
  summary: string;
  quote: string | null;
  /** Efectul schimbărilor din text produse de amendament (doar la cele admise și legate de comparația formelor). */
  effects?: ('mai_bine' | 'mai_rau' | 'neutru')[];
}

export interface BillAmendments {
  slug: string;
  billId: string;
  model: string;
  updatedAt: string;
  reports: string[];
  counts: { admise: number; respinse: number };
  amendments: Amendment[];
  /** Ce schimbare din comparația formelor („2:0” = schimbarea 2, punctul 0) a venit din ce amendamente admise. */
  matches: { change: string; amendments: string[] }[];
}

/** O formă a textului unui proiect (a inițiatorului, adoptată de Senat, adoptată de Cameră), cu analiza ei. */
export interface BillVersion {
  /** La Senat, „actualizata” e forma actualizată a inițiatorului, care o înlocuiește pe cea inițială („initiator”). */
  key: 'initiator' | 'senat' | 'camera' | 'actualizata';
  label: string;
  url: string;
  source: string;
  riskScore: number;
  riskLevel: RiskLevel;
  plainTitle: string;
  summaryTlDr: string;
  scores: Record<ModelKey, number | null>;
  /** Când a apărut forma (AAAA-LL-ZZ), dacă știm (formele de la Senat). */
  date?: string | null;
  /** Cum a fost citită: metoda (whole-text-v1 sau first-14k) și modelul Gemini; lipsesc la comparațiile mai vechi. */
  method?: string;
  agyModel?: string | null;
  /** Din 22 decembrie 2026; mai vechi, e mereu Opus 5.5. */
  claudeModel?: string | null;
}

/**
 * O schimbare dintre două forme. Titlul, importanța, articolul și citatele vin de la comparațiile cu schema 2; citatele
 * sunt doar cele găsite cuvânt cu cuvânt în textul formei (altfel null).
 */
export interface VersionItem {
  text: string;
  effect: 'mai_bine' | 'mai_rau' | 'neutru';
  title?: string;
  major?: boolean;
  article?: string | null;
  before?: string | null;
  after?: string | null;
  /** Schema 3: modelul a spus că prevederea nu exista în forma veche, respectiv că a fost scoasă din cea nouă. */
  beforeAbsent?: boolean;
  afterAbsent?: boolean;
}

/** O problemă sau o parte bună din forma nouă, din inventarul comparației. */
export interface RemainingItem {
  text: string;
  major: boolean;
  article: string | null;
}

/** Comparația a două forme la rând, făcută de un model pe diferențele de text. */
export interface VersionChange {
  from: BillVersion['key'];
  to: BillVersion['key'];
  direction: 'mai_riscant' | 'mai_putin_riscant' | 'la_fel';
  /** Cea mai importantă schimbare, într-o propoziție (schema 2). */
  headline?: string;
  summary: string;
  changes: VersionItem[];
  /** Ce e acum în forma nouă, schimbat sau nu (schema 2); partial = modelul a văzut doar începutul unui text lung. */
  remaining?: { problems: RemainingItem[]; good: RemainingItem[]; partial?: boolean } | null;
  /** Fraze adăugate și scoase, partea neschimbată (0–1); schema 4: `cut` din `of` articole schimbate n-au încăput întregi în prompt. */
  diff: { added: number; removed: number; same: number; cut?: number; of?: number };
  model: string;
  schema?: number;
  updatedAt: string;
}

/** data/analyses/versions/<slug>.json (scripts/straja-council.mjs --versions). */
export interface BillVersions {
  slug: string;
  billId: string;
  updatedAt: string;
  versions: BillVersion[];
  changes: VersionChange[];
  /** Pus la build (src/lib/fresh.ts): comparația sau o formă e din analiza anterioară și se reface. */
  stale?: boolean;
}

/** Ce ajunge în browser pe paginile de listă: fără PDF-uri, cronologie, opinii și kitul de acțiune. */
export interface BillLite {
  id: string;
  scoreMove?: import('./score-history').ListMove | null;
  slug: string;
  cod: string;
  officialTitle: string;
  consultationDeadline: string;
  daysRemaining: number;
  opinionsCount: number;
  sheetUrl: string;
  initiators: Initiator[];
  parties: string[];
  isCrossParty: boolean;
  emergencyRequested: boolean;
  emergencyApproved: boolean;
  cesNegative: boolean;
  ces: CesOpinion | null;
  press: PressSummary;
  positions: PositionsSummary;
  balance: BalanceSummary;
  analysis: {
    consensus: Pick<
      BillAnalysis['consensus'],
      'riskScore' | 'riskLevel' | 'plainTitle' | 'citizenOneLiner' | 'summaryTlDr' | 'affectedGroups'
    >;
    council: Record<ModelKey, Pick<AiVerdict, 'riskScore' | 'riskLevel' | 'verdictShort'>>;
  };
}

/** Un lucru bun sau o problemă din textul unui proiect, cu locul și citatul verificat (scripts/straja-balance.mjs). */
export interface BalanceItem {
  text: string;
  article: string | null;
  quote: string | null;
  /** Fragment din textul în vigoare al legii modificate (de exemplu un alineat abrogat), verificat cuvânt cu cuvânt; din 26 noiembrie 2026. */
  lawQuote?: string;
  /** 3 = esențial, 2 = important, 1 = mărunt. */
  weight: 1 | 2 | 3;
}

/** Ce e bine și ce strică tot într-un proiect: toate prevederile, ordonate după importanță. */
export interface BillBalance {
  slug: string;
  model: string;
  /** Versiunea lui Gemini, când model e agy; lipsește la listele de dinainte de 13 noiembrie 2026 (Argon). */
  modelId?: string;
  updatedAt: string;
  summary: string | null;
  good: BalanceItem[];
  bad: BalanceItem[];
  /** Schimbarea care ar face proiectul acceptabil și riscul estimat după ea; null dacă e problematic în ansamblu. */
  fix: { text: string; removes: number[]; levelAfter: RiskLevel | null; scoreAfter: number | null } | null;
}

/** Votul unui parlamentar, cum îl scrie camera: „fără vot” = listat la Senat, dar fără niciun vot înregistrat. */
export type VoteChoice = 'pentru' | 'contra' | 'abtinere' | 'nu a votat' | 'fără vot';

export interface VoteTotals {
  prezenti: number;
  pentru: number;
  contra: number;
  abtineri: number;
  /** Prezenți care n-au votat. */
  nuAuVotat: number;
  /** Doar la Senat: senatorii listați fără niciun vot (absenții nu apar în lista Camerei). */
  faraVot?: number;
}

export interface VoteMember {
  name: string;
  party: string;
  vote: VoteChoice;
  /** Slug-ul paginii lui de pe site (/parlamentari/<mp>), dacă are una. */
  mp: string;
  afiliat?: boolean;
}

/** Un vot nominal din plen (scripts/straja-votes.mjs → data/votes/<slug>.json). */
export interface PlenaryVote {
  chamber: 'cdep' | 'senat';
  /** Ședință comună a celor două camere (bugetul): votul e pe cdep.ro, dar e al Parlamentului. */
  joint?: true;
  id: string;
  /** Pagina oficială a votului. */
  url: string;
  date: string;
  time: string | null;
  /** Subiectul, cum îl scrie camera („Vot final, Respingere”, „raport de respingere”). */
  subject: string;
  /** Ce înseamnă „pentru”: pentru adoptare sau pentru respingere. */
  question: 'adoptare' | 'respingere';
  result: 'adoptat' | 'respins' | 'fara-majoritate' | null;
  /** Rândul din fișa proiectului, cu rezultatul oficial. */
  official: string;
  billNumber: string | null;
  totals: VoteTotals;
  parties: (Omit<VoteTotals, 'faraVot'> & { party: string })[];
  members: VoteMember[];
}

/** Ce spune raportul unei comisii despre votul ei (comisiile nu votează nominal). */
export interface CommitteeStatement {
  report: string | null;
  majority: 'unanimitate' | 'majoritate';
  proposal: 'adoptare' | 'respingere' | null;
  /** Raport preliminar, trimis comisiei care face raportul, nu plenului. */
  preliminary: boolean;
  quote: string;
  billNumber?: string;
}

export interface BillVotes {
  slug: string;
  page: string;
  updatedAt: string | null;
  committee: CommitteeStatement[];
  votes: PlenaryVote[];
}
