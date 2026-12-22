/** Un raport, atât cât contează pentru bifă: are adresă și ce status are salvat. */
type Saved = { hasEmail: boolean; status: string };

/**
 * Bifa „Trimite-i cititorului rezultatul pe e-mail”. Apare la o decizie (rezolvat sau respins), dacă cititorul și-a lăsat
 * adresa, și e pusă din start când decizia se ia acum. La un raport decis deja (îi schimbi doar nota) nu se pune singură,
 * ca să nu plece un e-mail pe nevăzute. `choice`: ce ai ales tu; null cât n-ai atins bifa.
 */
export function readerMail(saved: Saved | null, status: string, choice: boolean | null) {
  const offered = !!saved?.hasEmail && (status === 'fixed' || status === 'rejected');
  return { offered, ticked: offered && (choice ?? status !== saved.status) };
}
