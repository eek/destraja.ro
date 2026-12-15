// Clientul pentru vllm-sr/d3-ultra (27B, Apache-2.0) prin System One, serviciul gratuit al vLLM: o stare, întrebări cu
// variante fixe, câte un răspuns cu probabilități pe întrebare. Îl folosesc comparația pe perechi (scripts/lib/pairwise.mjs)
// și poziția articolelor de presă (scripts/straja-stance.mjs). Cheia, VLLM_API_KEY, vine din .env sau din mediu.
import fs from 'node:fs';
import path from 'node:path';

export const MODEL = 'vllm-sr/d3-ultra';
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

/**
 * Un client cu cel mult `concurrency` cereri deodată și cel mult `rpm` pe minut: planul gratuit limitează tokenii pe
 * minut pe adresă (450.000 la d3-ultra), deci 90 pe minut lasă loc și altor procese. Reîncearcă de 3 ori la 408/5xx și
 * la conexiuni căzute (2, 4, 8 s) și la 429 (15, 30, 60 s); dacă nici atunci nu merge, aruncă EndpointDown, iar
 * apelantul se oprește liniștit cu ce are. Nu punem o limită de timp pe răspunsul modelului (de obicei vine în sub o
 * secundă); o conexiune moartă o închide oricum fetch-ul lui Node, după 5 minute fără date.
 *
 * `request(state, questions, read)`: `read(answers)` scoate din răspuns ce trebuie apelantului, sau null dacă e
 * incomplet (atunci reîncercăm, ca la o eroare).
 */
export function client({ root, concurrency = 8, rpm = 90, fetchImpl = fetch } = {}) {
  const [key] = keys(root);
  let nextStart = 0;
  const pace = async () => {
    const now = Date.now();
    const at = Math.max(now, nextStart);
    nextStart = at + 60_000 / rpm;
    if (at > now) await new Promise((r) => setTimeout(r, at - now));
  };
  let inFlight = 0;
  const waiting = [];
  const acquire = () => (inFlight < concurrency ? (inFlight++, Promise.resolve()) : new Promise((r) => waiting.push(r)));
  const release = () => (waiting.length ? waiting.shift()() : inFlight--);
  async function request(state, questions, read) {
    if (!key) throw new EndpointDown('lipsește VLLM_API_KEY');
    await acquire();
    try {
      for (let i = 0; ; i++) {
        let res, body, err;
        await pace();
        try {
          res = await fetchImpl(URL, {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ model: MODEL, state, questions }),
          });
          if (res.ok) body = await res.json();
        } catch (e) {
          err = e;
        }
        const value = body?.answers ? read(body.answers) : null;
        if (value != null) return value;
        // Un 200 cu răspuns incomplet nu se repară reîncercând: eroare pentru cererea asta, nu serviciu căzut.
        const retry = err || !res || [408, 429, 500, 502, 503, 504].includes(res.status);
        if (!retry) throw new Error(res.ok ? 'răspuns incomplet' : `HTTP ${res.status}`);
        if (i >= 3) throw new EndpointDown(err ? String(err.message ?? err) : `HTTP ${res.status}`);
        await new Promise((r) => setTimeout(r, (res?.status === 429 ? 15_000 : 2000) * 2 ** i));
      }
    } finally {
      release();
    }
  }
  return { request, hasKey: Boolean(key) };
}
