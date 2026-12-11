// Modelele analizelor mai sunt oferite? Furnizorii retrag modele des: Gemini 4 Argon, încercat pe 19 noiembrie 2026, nu
// mai apărea în `agy models` pe 11 decembrie, iar GPT 5.6 Sol primise data retragerii (23 decembrie 2026). Catalogul codex
// (`codex debug models`) dă pentru fiecare model data retragerii și înlocuitorul propus (upgrade.retirement_at,
// upgrade.model); pentru Gemini avem doar lista din `agy models`. Funcțiile de aici sunt pure; citirea e în
// scripts/check-models.mjs.

const DAY_MS = 86_400_000;

/** „2026-12-23T20:00:00Z” → „23 decembrie 2026”, pe ora României. */
export function dateRo(iso) {
  return new Date(iso).toLocaleDateString('ro-RO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Bucharest' });
}

/** Rândurile „id<TAB>nume” din `agy models` → id-urile. */
export function parseAgyModels(text) {
  return text
    .split('\n')
    .map((line) => line.match(/^([a-z0-9][\w.-]*)\t/i)?.[1])
    .filter(Boolean);
}

/**
 * Ce nu e în regulă cu modelele folosite, în cuvinte gata de pus în jurnal și în notificare.
 * codexCatalog: obiectul din `codex debug models` ({ models: [...] }) sau null dacă n-a putut fi citit;
 * agyList: id-urile din `agy models` sau null. Întoarce { problems, notes }: problems cer o decizie (re-test, schimbare
 * de model), notes doar spun ce n-a putut fi verificat sau că totul e bine.
 */
export function modelProblems({ codexModel, codexCatalog, agyModel, agyList, now = new Date() }) {
  const problems = [];
  const notes = [];
  if (!codexCatalog?.models) {
    notes.push(`GPT: n-am putut citi catalogul codex; ${codexModel} rămâne neverificat azi`);
  } else {
    const entry = codexCatalog.models.find((m) => m.slug === codexModel);
    const retire = entry?.upgrade?.retirement_at;
    if (!entry) {
      problems.push(`GPT: ${codexModel} nu mai apare în catalogul codex, iar analizele ChatGPT vor da eroare`);
    } else if (retire) {
      const days = Math.ceil((new Date(retire) - now) / DAY_MS);
      const when = days > 0 ? `pe ${dateRo(retire)} (peste ${days} ${days === 1 ? 'zi' : 'zile'})` : `din ${dateRo(retire)}`;
      const next = entry.upgrade.model ? `; codex propune ${entry.upgrade.model}` : '';
      problems.push(`GPT: ${entry.display_name ?? codexModel} se retrage ${when}${next}`);
    } else if (entry.visibility === 'hide') {
      problems.push(`GPT: ${codexModel} e ascuns în catalogul codex, de obicei semn că urmează retragerea`);
    } else {
      notes.push(`GPT: ${codexModel} e oferit, fără dată de retragere`);
    }
  }
  if (!agyList) {
    notes.push(`Gemini: n-am putut citi agy models; ${agyModel} rămâne neverificat azi`);
  } else if (!agyList.includes(agyModel)) {
    problems.push(`Gemini: ${agyModel} nu mai apare în agy models, iar analizele Gemini vor da eroare`);
  } else {
    notes.push(`Gemini: ${agyModel} e oferit`);
  }
  return { problems, notes };
}

/**
 * Modelele apărute de la ultima verificare, candidați pentru re-test. seen: { codex: [...] | null, agy: [...] | null }
 * sau null. O sursă încă necitită (null) nu raportează nimic, doar se ține minte, ca la prima citire să nu apară totul
 * drept nou. Din catalogul codex contează doar modelele listate, nu cele ascunse.
 */
export function newModels({ seen, codexCatalog, agyList }) {
  const now = {
    codex: codexCatalog?.models ? codexCatalog.models.filter((m) => m.visibility !== 'hide').map((m) => m.slug) : null,
    agy: agyList ?? null,
  };
  const fresh = [];
  const next = {};
  for (const src of ['codex', 'agy']) {
    const before = Array.isArray(seen?.[src]) ? seen[src] : null;
    if (now[src] && before) fresh.push(...now[src].filter((m) => !before.includes(m)));
    // Ce n-a putut fi citit azi nu șterge ce știam.
    next[src] = now[src] ?? before;
  }
  return { fresh, next };
}
