import type { Metadata } from 'next';
import { Container } from '@/components/ui';
import FollowedBills from '@/components/follow/FollowedBills';

export const metadata: Metadata = {
  title: 'Proiecte urmărite',
  description: 'Proiectele de lege pe care le urmărești, cu ce s-a schimbat de la ultima ta verificare: stadiul, pașii oficiali noi și termenele.',
  alternates: { canonical: '/urmarite' },
  // Lista e a fiecărui cititor și se citește în browser; pagina statică n-are nimic de indexat (ca /cauta, nu intră în sitemap).
  robots: { index: false, follow: true },
};

// Pagina e statică; lista vine din localStorage, iar starea proiectelor din /urmarite/stare.json (FollowedBills).
export default function FollowedPage() {
  return (
    <Container className="max-w-[920px] py-10 sm:py-14">
      <h1 className="font-display text-[clamp(2.4rem,5vw,3.6rem)] font-normal leading-[1.05] tracking-[-0.02em]">Proiecte urmărite</h1>
      <p className="mt-4 max-w-[60ch] text-lg leading-8 text-muted">
        Aici vezi schimbările de la ultima verificare: stadiul, pașii oficiali noi și termenele care urmează.
      </p>
      <p className="mt-3 max-w-[68ch] text-sm leading-6 text-body">
        Nu primești notificări: intră pe pagina asta când vrei să vezi ce s-a schimbat. Proiectele urmărite se păstrează în acest browser; nu trimitem lista
        către server. Lista nu se sincronizează între dispozitive și se poate pierde: dacă ștergi datele browserului sau, pe iPhone, în Safari, după 7 zile
        fără vizite. Linkul listei, de la finalul paginii, o poate aduce la loc.
      </p>
      <div className="mt-8">
        <FollowedBills />
      </div>
    </Container>
  );
}
