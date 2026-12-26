// Clientul pentru modelele de decizie deschise ale vLLM Semantic Router, prin System One, serviciul lor gratuit: o stare,
// întrebări cu variante fixe, câte un răspuns cu probabilități pe întrebare. Îl folosesc comparația pe perechi
// (scripts/lib/pairwise.mjs) și poziția articolelor de presă (scripts/straja-stance.mjs), fiecare cu modelul lui. Cheia, VLLM_API_KEY, vine din .env sau din mediu.
import fs from 'node:fs';
import path from 'node:path';

export const MODEL = 'vllm-sr/mobius-1';
const URL = 'https://app.vllm-sr.ai/v1/systemone';

function keys(root) {
  let file = {};
  try {
    file = Object.fromEntries(
      fs.readFileSync(path.join(root, '.env'), 'utf8').split('\n').map((l) => l.replace(/\r$/, '').match(/^([A-Z0-9_]+)=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')]),
    );
  } catch {
    // fără .env: doar din mediu
  }
  const env = { ...file, ...process.env };
  // VLLM_API_KEY_2 trece în rularea mare printr-un releu de pe VM (altă adresă, alt buget de tokeni); aici, pentru
  // câteva mii de cereri pe zi, ajunge cheia principală.
  return env.VLLM_API_KEY ? [env.VLLM_API_KEY] : [];
}

export class EndpointDown extends Error {}

/** Limitele planului gratuit, din antetele x-ratelimit-* (26 decembrie 2026: 20 de cereri și 60.000 de tokeni pe minut). */
const PLAN = { requests: 20, tokens: 60_000 };
const num = (res, name) => {
  const v = Number(res?.headers?.get?.(name) ?? NaN);
  return Number.isFinite(v) && v > 0 ? v : null;
};

/**
 * Un client cu cel mult `concurrency` cereri deodată, în ritmul pe care îl permite planul: cererile și tokenii pe minut
 * vin în antetele fiecărui răspuns, iar noi folosim 90% din ele, ca să rămână loc și altor procese. Până pe 26 decembrie
 * 2026 ritmul era scris aici, 90 de cereri pe minut; când serviciul a coborât limita la 20, presa și comparația pe
 * perechi se opreau la jumătate, cu „nu răspunde”.
 *
 * Reîncearcă de 3 ori la 408/5xx și la conexiuni căzute (2, 4, 8 s). La 429 așteaptă toate cererile, cât spune serviciul
 * sau un minut, de cel mult 6 ori la rând. Dacă nici atunci nu merge, aruncă EndpointDown, iar apelantul se oprește
 * liniștit cu ce are. Nu punem o limită de timp pe răspunsul modelului (de obicei vine în sub o secundă); o conexiune
 * moartă o închide oricum fetch-ul lui Node, după 5 minute fără date.
 *
 * Răspunsul spune ce model l-a dat. Dacă e altul decât cel cerut, tot EndpointDown: pe 23 decembrie 2026 serviciul a mutat
 * toate numele vechi pe mobius-1, iar noi am continuat să scriem pe site d3-ultra.
 *
 * `request(state, questions, read)`: `read(answers)` scoate din răspuns ce trebuie apelantului, sau null dacă e
 * incomplet (atunci e o eroare a cererii).
 */
export function client({ root, model = MODEL, concurrency = 8, fetchImpl = fetch } = {}) {
  const [key] = keys(root);
  const plan = { ...PLAN };
  let nextStart = 0;
  let heldUntil = 0; // după un 429, până atunci nu mai cerem nimic
  let tokens = 0; // media tokenilor pe cerere, din răspunsurile de până acum
  const interval = () => Math.max(60_000 / (0.9 * plan.requests), (60_000 * tokens) / (0.9 * plan.tokens));
  const pace = async () => {
    const now = Date.now();
    const at = Math.max(now, nextStart);
    nextStart = at + interval();
    if (at > now) await new Promise((r) => setTimeout(r, at - now));
    // Cât așteptam, altă cerere poate să fi primit 429: pauza e a tuturor.
    const held = heldUntil - Date.now();
    if (held > 0) await new Promise((r) => setTimeout(r, held));
  };
  let inFlight = 0;
  const waiting = [];
  const acquire = () => (inFlight < concurrency ? (inFlight++, Promise.resolve()) : new Promise((r) => waiting.push(r)));
  const release = () => (waiting.length ? waiting.shift()() : inFlight--);
  async function request(state, questions, read) {
    if (!key) throw new EndpointDown('lipsește VLLM_API_KEY');
    await acquire();
    try {
      for (let i = 0, busy = 0; ; ) {
        let res, body, err;
        await pace();
        try {
          res = await fetchImpl(URL, {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ model, state, questions }),
          });
          plan.requests = num(res, 'x-ratelimit-limit-requests') ?? plan.requests;
          plan.tokens = num(res, 'x-ratelimit-limit-tokens') ?? plan.tokens;
          if (res.ok) body = await res.json();
        } catch (e) {
          err = e;
        }
        if (body?.model && body.model !== model) throw new EndpointDown(`răspunde alt model, ${body.model}, în loc de ${model}`);
        const used = body?.usage?.input_tokens;
        if (used) tokens = tokens ? 0.8 * tokens + 0.2 * used : used;
        const value = body?.answers ? read(body.answers) : null;
        if (value != null) return value;
        // Un 200 cu răspuns incomplet nu se repară reîncercând: eroare pentru cererea asta, nu serviciu căzut.
        const retry = err || !res || [408, 429, 500, 502, 503, 504].includes(res.status);
        if (!retry) throw new Error(res.ok ? 'răspuns incomplet' : `HTTP ${res.status}`);
        if (res?.status === 429) {
          if (++busy > 6) throw new EndpointDown('HTTP 429 după 6 pauze');
          const wait = Math.max(1000 * (num(res, 'retry-after') ?? num(res, 'x-ratelimit-reset') ?? 60), 5000);
          heldUntil = Math.max(heldUntil, Date.now() + wait);
          nextStart = Math.max(nextStart, heldUntil);
          continue;
        }
        if (i >= 3) throw new EndpointDown(err ? String(err.message ?? err) : `HTTP ${res.status}`);
        await new Promise((r) => setTimeout(r, 2000 * 2 ** i));
        i++;
      }
    } finally {
      release();
    }
  }
  return { request, hasKey: Boolean(key) };
}
