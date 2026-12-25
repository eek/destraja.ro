// Versiunea contractului datelor bibliotecii de acte (rândul `contract` din meta; monitorul-oficial/docs/acte/contract.md).
// Lipsește din generațiile de dinaintea lui 1.14.
//
// De la 1.14: `art-<n>` e mereu un articol al actului, articolele citate și cele ale anexelor sunt text, notele portalului sunt
// blocuri separate, iar `status_from` e ziua din care se aplică abrogarea, citită din lege. Înainte, un act „abrogat” putea fi
// în vigoare: Legea nr. 2/1968, Legea nr. 94/1992, OUG nr. 30/2007.
export const contractAtLeast = (contract, minor) => {
  const [major, own] = String(contract ?? '').split('.').map(Number);
  return major > 1 || (major === 1 && own >= minor);
};
