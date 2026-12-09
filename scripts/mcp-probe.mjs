#!/usr/bin/env node
// Proba MCP-ului de la capăt la capăt, ca un client adevărat (initialize, notifications/initialized, tools/list,
// tools/call), cu cazurile reale ale actelor și proiectelor. Pentru `wrangler dev` (implicit) sau pentru producție:
//   node scripts/mcp-probe.mjs                                   # http://127.0.0.1:8787/api/mcp
//   node scripts/mcp-probe.mjs https://destraja.ro/api/mcp
//   node scripts/mcp-probe.mjs <url> --full                      # tot JSON-ul fiecărui răspuns
// Iese cu 1 dacă un caz nu dă ce așteaptă. Nu trimite nimic în afară de cererile MCP.

const args = process.argv.slice(2);
const URL_ = args.find((a) => /^https?:/.test(a)) ?? 'http://127.0.0.1:8787/api/mcp';
const FULL = args.includes('--full');
const H = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
let id = 0;

async function rpc(method, params, headers = {}) {
  const res = await fetch(URL_, { method: 'POST', headers: { ...H, ...headers }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
  const body = await res.json();
  if (body.error) throw new Error(`${method}: ${body.error.message}`);
  return body.result;
}

const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'mcp-probe', version: '1' } });
const V = { 'mcp-protocol-version': init.protocolVersion };
await fetch(URL_, { method: 'POST', headers: { ...H, ...V }, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) });
const { tools } = await rpc('tools/list', {}, V);
console.log(`${init.serverInfo.title} ${init.serverInfo.version}, protocol ${init.protocolVersion}: ${tools.map((t) => t.name).join(', ')}\n`);

const CASES = [
  ['search_acts', { query: 'Legea 95/2006', limit: 3 }, (r) => r.results[0]?.act_id === 'lege-95-2006'],
  ['search_acts', { query: 'codul fiscal', limit: 3 }, (r) => r.results[0]?.act_id === 'cod-fiscal-2015'],
  ['search_acts', { query: 'HG 1/2016', limit: 3 }, (r) => r.results[0]?.act_id === 'hg-1-2016'],
  ['search_acts', { query: 'Decretul 770/1966', limit: 3 }, (r) => r.results[0]?.act_id === 'decret-770-1966'],
  ['get_act', { id: 'OUG 57/2019' }, (r) => r.act.act_id === 'oug-57-2019' && r.changes.confirmed_changes > 0],
  ['get_act', { id: 'Legea 48/2026' }, (r) => r.act.act_id === 'lege-48-2026' && r.changes_made_by_this_act.length > 0],
  ['get_act', { id: 'codul-fiscal' }, (r) => r.act.act_id === 'cod-fiscal-2015'],
  ['get_act', { id: 'decret-770-1966' }, (r) => r.act.status.value === 'necunoscut' || r.act.status.confirmed === true],
  ['get_act_text', { id: 'Legea 95/2006', unit: 'art. 652' }, (r) => r.units?.[0]?.id === 'art-652'],
  ['get_act_text', { id: 'codul muncii', unit: 'art. 82' }, (r) => r.units?.[0]?.id === 'art-82'],
  ['get_act_text', { id: 'cod-fiscal-2015', toc: true }, (r) => r.toc?.length > 100],
  ['get_act_text', { id: 'lege-53-2003', max_chars: 4000 }, (r) => r.units?.length > 0 && r.next_cursor],
  // Alineatul și litera, cum citează oamenii: tăiate din textul articolului, nu „lipsă”.
  ['get_act_text', { id: 'Codul fiscal', unit: 'art. 291 alin. (2) lit. a)' }, (r) => r.units?.[0]?.id === 'art-291/alin-2/lit-a' && !r.missing?.length],
  // Normele Codului fiscal: anexa HG nr. 1/2016, publicată ca act separat, numerotată pe puncte în fiecare titlu.
  ['get_act_text', { id: 'HG 1/2016', unit: 'pct. 12 din titlul IV' }, (r) => r.act?.act_id === 'act-174823' && r.units?.[0]?.id === 'titlul-4/pct-12'],
  ['get_act_relations', { id: 'oug-57-2019', direction: 'in', confidence: 'unconfirmed', limit: 3 }, (r) => r.items.every((x) => x.confidence === 'neconfirmat')],
  ['search', { query: 'codul muncii', limit: 3 }, (r) => r.acts.results?.length > 0 && Array.isArray(r.bills.results ?? [])],
  ['search_bills', { query: 'Codul muncii', limit: 3 }, (r) => Array.isArray(r.results)],
];

let failed = 0;
for (const [name, a, check] of CASES) {
  const t0 = Date.now();
  let line;
  try {
    const r = await rpc('tools/call', { name, arguments: a }, V);
    const data = r.isError ? {} : (r.structuredContent ?? JSON.parse(r.content[0].text));
    const ok = !r.isError && check(data);
    if (!ok) failed++;
    const gist = r.isError
      ? r.content[0].text
      : (data.results?.slice(0, 3).map((x) => x.act_id ?? x.id).join(', ') ??
        (data.act ? `${data.act.cite}${data.version ? ` · ${data.version.label}` : ''}${data.units ? ` · ${data.units.map((u) => u.id).slice(0, 4).join(', ')}` : ''}` : '') ??
        '');
    line = `${ok ? 'ok  ' : 'FAIL'} ${name} ${JSON.stringify(a)} (${Date.now() - t0} ms): ${gist || Object.keys(data).join(', ')}`;
    if (FULL) line += `\n${JSON.stringify(data, null, 1)}\n`;
  } catch (err) {
    failed++;
    line = `FAIL ${name} ${JSON.stringify(a)}: ${err.message}`;
  }
  console.log(line);
}
console.log(failed ? `\n${failed} cazuri picate` : '\ntoate cazurile au trecut');
process.exit(failed ? 1 : 0);
