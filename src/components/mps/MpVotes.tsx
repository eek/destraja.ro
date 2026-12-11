import type { MpVote } from '@/lib/votes';
import { splitFirst, toMpVoteItem } from '@/lib/liste';
import { countWord } from '@/lib/format';
import MpVoteList from './MpVoteList';

/**
 * Cum a votat parlamentarul la proiectele pe care le urmărim, cele mai noi întâi: proiectul, riscul lui, votul și data.
 * Primele voturi sunt în pagină; restul vin din /parlamentari/<slug>/liste.json la „Arată toate” (MpVoteList).
 */
export default function MpVotes({ votes, role, src }: { votes: MpVote[]; role: string; src: string }) {
  if (!votes.length) return null;
  const chamber = votes.every((v) => v.chamber === 'senat') ? 'în plenul Senatului' : votes.every((v) => v.chamber === 'cdep') ? 'în plenul Camerei' : 'în plen';
  const [first, rest] = splitFirst(votes);
  return (
    <section aria-labelledby="voturi-title" className="mt-12">
      <h2 id="voturi-title" className="font-display text-3xl font-normal">
        Cum a votat
      </h2>
      <p className="mt-2 mb-6 max-w-[70ch] text-sm leading-6 text-muted">
        Voturile nominale {chamber} la {countWord(new Set(votes.map((v) => v.slug)).size, 'proiect urmărit', 'proiecte urmărite')} de noi, cele mai noi întâi.
        „Pentru respingere” înseamnă că a votat ca proiectul să fie respins.
        {role === 'deputat' && ' Camera publică doar voturile celor prezenți, așa că absențele nu apar aici.'}
      </p>
      {/* Adresa fișierului doar când lista chiar are rest: un șir spre un fișier care nu există ar ajunge în datele paginii. */}
      <MpVoteList first={first.map(toMpVoteItem)} total={votes.length} src={rest.length ? src : ''} />
    </section>
  );
}
