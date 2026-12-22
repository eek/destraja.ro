import { ImageResponse } from 'next/og';
import { getTrimiteriData } from '@/lib/trimiteri';
import { Frame, OG, OG_SIZE, logoSrc, ogFonts } from '@/og/og';

export const dynamic = 'force-static';
export const alt =
  'Trimiteri rupte în legislație, pe destrajă.ro: legi în vigoare care trimit la articole abrogate sau inexistente și proiecte din Parlament cu aceeași problemă, verificate caz cu caz';
export const size = OG_SIZE;
export const contentType = 'image/png';

const nr = (n: number) => n.toLocaleString('ro-RO');

export default async function Image() {
  const [fonts, logo, data] = await Promise.all([ogFonts(), logoSrc(), getTrimiteriData()]);
  // Doar cele rupte efectiv; cele acoperite de o clauză de redirecționare (cl = 'r') nu sunt rupte.
  const laws = data?.verified_rows.broken.filter((r) => r.cl === 'b').length ?? 0;
  // Fără proiectele depășite de o lege nouă: acelea erau corecte când au fost depuse.
  const bills = data?.verified_rows.bills.filter((r) => !r.dp).length ?? 0;

  return new ImageResponse(
    (
      <Frame logo={logo} kicker="Trimiteri rupte · verificate caz cu caz" url="destraja.ro/trimiteri">
        <div style={{ display: 'flex', width: '100%', gap: 52, alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', flexDirection: 'column', width: 560 }}>
            <span style={{ fontFamily: 'Serif', fontSize: 58, lineHeight: 1.05, color: OG.ink, fontWeight: 600, letterSpacing: -1.3 }}>
              Legi care trimit la articole care nu mai există
            </span>
            <span style={{ fontSize: 23, lineHeight: 1.45, color: OG.body, marginTop: 20 }}>
              {`${nr(laws)} trimiteri rupte în legile în vigoare și ${nr(bills)} greșeli de trimitere în proiectele din Parlament, fiecare cu textul și sursa.`}
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, padding: 26, borderRadius: 22, background: OG.brand }}>
            <span style={{ fontSize: 18, color: '#c3cde0' }}>Legea nr. 265/2022, art. 90</span>
            <span style={{ fontFamily: 'Serif', fontSize: 30, lineHeight: 1.3, color: '#f3f5fa', marginTop: 12 }}>
              „… sunt cele prevăzute la art. 90”
            </span>
            <span style={{ fontSize: 19, lineHeight: 1.45, color: '#c3cde0', marginTop: 18 }}>
              Articolul 90 trimite la el însuși, așa cum a apărut în Monitorul Oficial.
            </span>
          </div>
        </div>
      </Frame>
    ),
    { ...size, fonts },
  );
}
