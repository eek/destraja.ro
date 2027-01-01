// Google Analytics pornește doar după ce vizitatorul acceptă statisticile. Până atunci nu se
// încarcă niciun script de la Google și nu se setează niciun cookie.
//
// Evenimentele se marchează pe elemente cu trackAttrs(); un singur ascultător de click din
// AnalyticsBoot le trimite. track() direct doar unde nu e un click (liste derulante, tastatură).
// Parametrii conțin doar identificatori publici (B563/2026, PSD, numele câmpului), niciodată
// texte scrise de vizitator: numele din .docx sau textele editate rămân în browser. Căutările de pe /cauta nu ajung la
// Google: le păstrează Worker-ul nostru, fără date care să identifice pe cineva (worker/search.ts, /confidentialitate#cautari).
//
// Adresa paginii poate cuprinde ce ai căutat (/cauta?q=…, /camera?q=…, /acte/cauta?q=… ca pagină anterioară), un token sau
// lista urmărită (după #). De aceea vizualizările de pagini le trimitem noi, cu adresa curățată (publicAddress), iar
// evenimentele pe care Google le-ar culege singur (AUTO_EVENTS) nu pornesc: ele citesc adresa direct din browser.
//
// Evenimente: senat_form_open, senat_portal_open, docx_download, text_copy, email_open, kit_tab, ai_model_view,
// official_source_open, bill_open, village_select, list_shortcut, bill_filter, party_select,
// party_chart_metric, coalition_select, press_copy, csv_download, mp_filter, theme_change, faq_open,
// report_open, report_sent, risk_reason_open, risk_info_open, news_open, news_more, flag_open, alerts_open, subscribe_sent,
// subscribe_confirmed, alert_level_change, unsubscribe, mp_contact (slugul parlamentarului și canalul:
// email, email_link, phone, office_phone, office_email, copy, profile), position_open (documentul sau pagina
// unei poziții a organizațiilor: bill_id, domain, link), position_signatories (lista semnatarilor deschisă),
// position_more (toate pozițiile unui proiect), news_filter (filtrul de poziție din presa unui proiect: bill_id, stance),
// tech_details_open (un detaliu pentru programatori deschis pe /metodologie: topic), source_open (un link spre
// codul de pe GitHub: link = repo, ai_cli, contributing, security, license_data), bill_share (butonul „Trimite” al unui
// proiect: bill_id, channel = native, menu, whatsapp, copy; place = header, end; niciodată mesajul sau destinatarul),
// case_share (la fel, pentru un caz de pe /trimiteri: case_id, channel, place = page, panel), case_open (banda din capul unui
// proiect, spre pagina cazului: bill_id, case_id), case_fix_copy (textul corectat al unui caz, copiat: case_id),
// home_azi_open (un rând de pe prima pagină: bill_id, from = termene pentru „Se închide curând” sau lista pentru „Ce e
// nou”, tier = treapta din ordine; și un rând de pe /termene, from = pagina-termene sau guvern), subscribe_sent are și from (abonare, acasa), mcp_copy (adresa sau o comandă
// copiată de pe /mcp: item), mcp_open (legătura spre /mcp, „Conectează-ți AI-ul”: from), bill_follow și bill_unfollow
// („Urmărește” pe pagina unui proiect și „Nu mai urmări” pe /urmarite: doar bill_id, trimise cu track() după ce lista
// chiar s-a salvat; niciodată lista urmărită și nici linkul ei).
// bill_action_jump (butonul principal din capul unui proiect, care duce la acțiunea de pe pagină: bill_id, target =
// kit, consultare, comisie).
// act_search (căutarea actelor trimisă spre /acte/cauta; niciodată textul căutat) și act_search_open
// (o sugestie deschisă: act_id, adică id-ul public al actului, rank).
// Niciodată adresa de e-mail.

export const GA_ID = 'G-237KQ8L2FE';
export const GA_COOKIES = ['_ga', `_ga_${GA_ID.slice(2)}`];
export const CONSENT_KEY = 'lastraja-consent';
export const CONSENT_EVENT = 'lastraja-consent';
// Cookie-urile _ga și alegerea expiră deodată, după 13 luni; apoi întrebăm din nou.
export const CONSENT_DAYS = 395;

export type Consent = 'granted' | 'denied';
type Param = string | number | boolean;

// „Măsurarea îmbunătățită” din Google Analytics și detectarea automată a adreselor de e-mail, după numele lor din gtag.js:
// căutarea pe site (search_term), schimbarea adresei fără reîncărcare, legăturile spre alte site-uri (și wa.me/?text=…),
// formularele, derularea, clipurile, descărcările. Rămân oprite de aici, orice setare ar avea contul.
const AUTO_EVENTS = [
  'ccd_em_site_search',
  'ccd_em_page_view',
  'ccd_em_outbound_click',
  'ccd_em_form',
  'ccd_em_scroll',
  'ccd_em_video',
  'ccd_em_download',
  'ogt_auto_events',
  'ogt_1p_data_v2',
];
// Etichetele puse de noi în linkurile din e-mailuri și de la „Trimite” (utm_source=alerte, share, raport).
const LINK_TAGS = ['utm_source', 'utm_medium', 'utm_campaign'];

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

let loaded = false;
let active = false;
// Adresa curățată a paginii numărate ultima dată.
let page: string | null = null;

// Alegerea din pagina curentă, pentru browserele care blochează stocarea locală: fără ea, banda cu întrebarea nu s-ar
// mai închide. Ține până la reîncărcarea paginii.
let pageChoice: Consent | null = null;

export function readConsent(): Consent | null {
  try {
    const [choice, at] = (localStorage.getItem(CONSENT_KEY) ?? '').split(':');
    if ((choice === 'granted' || choice === 'denied') && Date.now() - Number(at) < CONSENT_DAYS * 864e5) return choice;
  } catch {
    // Fără stocare locală nu avem acord salvat; rămâne cel din pagina curentă.
  }
  return pageChoice;
}

export function saveConsent(choice: Consent) {
  pageChoice = choice;
  try {
    localStorage.setItem(CONSENT_KEY, `${choice}:${Date.now()}`);
    // Mesajul vechi, doar informativ, din prima versiune a site-ului.
    localStorage.removeItem('lastraja-cookie-notice');
  } catch {
    // Fără stocare locală alegerea ține până la închiderea paginii.
  }
  if (choice === 'granted') startAnalytics();
  else stopAnalytics();
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT));
}

export function clearConsent() {
  pageChoice = null;
  try {
    localStorage.removeItem(CONSENT_KEY);
  } catch {
    // Nimic de șters dacă stocarea locală e blocată.
  }
  stopAnalytics();
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT));
}

/** O adresă așa cum poate ajunge la Google: fără ce e după ? și #, în afară de etichetele linkurilor noastre. */
export function publicAddress(href: string) {
  if (!href) return '';
  const url = new URL(href);
  const tags = String(new URLSearchParams([...url.searchParams].filter(([k, v]) => LINK_TAGS.includes(k) && /^[\w-]{1,40}$/.test(v))));
  return url.origin + url.pathname + (tags && `?${tags}`);
}

/** Numără pagina deschisă, o singură dată; evenimentele de după ea merg cu aceeași adresă curățată. */
export function trackPage() {
  const address = publicAddress(location.href);
  if (!active || address === page) return;
  window.gtag?.('set', { page_location: address, page_referrer: page ?? publicAddress(document.referrer) });
  window.gtag?.('event', 'page_view');
  page = address;
}

export function startAnalytics() {
  active = true;
  setDisabled(false);
  if (loaded) {
    window.gtag?.('consent', 'update', { analytics_storage: 'granted' });
    trackPage();
    return;
  }
  loaded = true;
  window.dataLayer = [{ 'gtm.blocklist': AUTO_EVENTS }];
  window.gtag = function gtag() {
    // gtag.js cere obiectul arguments, nu un array.
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  // Doar statistici: tot ce ține de reclame rămâne refuzat.
  window.gtag('consent', 'default', {
    analytics_storage: 'granted',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
  });
  window.gtag('js', new Date());
  window.gtag('config', GA_ID, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    cookie_expires: CONSENT_DAYS * 86400,
    cookie_flags: 'SameSite=Lax;Secure',
  });
  trackPage();
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
  document.head.appendChild(s);
}

function stopAnalytics() {
  active = false;
  setDisabled(true);
  window.gtag?.('consent', 'update', { analytics_storage: 'denied' });
  const domains = ['', location.hostname, `.${location.hostname.replace(/^www\./, '')}`];
  for (const name of GA_COOKIES) {
    for (const d of domains) document.cookie = `${name}=; Max-Age=0; path=/${d ? `; domain=${d}` : ''}`;
  }
}

function setDisabled(off: boolean) {
  (window as unknown as Record<string, boolean>)[`ga-disable-${GA_ID}`] = off;
}

export function track(event: string, params: Record<string, Param> = {}) {
  if (active) window.gtag?.('event', event, params);
}

/** Atributele data-track pentru un link sau buton; cheile parametrilor sunt în snake_case. */
export function trackAttrs(event: string, params: Record<string, Param> = {}) {
  const attrs: Record<string, string> = { 'data-track': event };
  for (const [k, v] of Object.entries(params)) attrs[`data-track-${k.replace(/_/g, '-')}`] = String(v);
  return attrs;
}

/** Citește înapoi parametrii scriși de trackAttrs: data-track-bill-id devine bill_id. */
export function paramsFromDataset(el: HTMLElement | SVGElement) {
  const params: Record<string, string> = {};
  for (const [k, v] of Object.entries(el.dataset)) {
    if (k === 'track' || !k.startsWith('track') || v === undefined) continue;
    params[k.slice(5).replace(/[A-Z]/g, (c, i) => (i ? '_' : '') + c.toLowerCase())] = v;
  }
  return params;
}
