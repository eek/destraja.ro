import { ImageResponse } from 'next/og';
import { Frame, OG, OG_SIZE, logoSrc, ogFonts } from '@/og/og';

/** Imaginea de previzualizare a paginilor din /trimiteri: titlul și fraza în stânga, un caz adevărat în dreapta. */
export async function trimiteriImage({ url, title, lead, card }: { url: string; title: string; lead: string; card: { where: string; quote: string; note: string } }) {
  const [fonts, logo] = await Promise.all([ogFonts(), logoSrc()]);
  return new ImageResponse(
    (
      <Frame logo={logo} kicker="Trimiteri rupte · verificate caz cu caz" url={url}>
        <div style={{ display: 'flex', width: '100%', gap: 52, alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', flexDirection: 'column', width: 560 }}>
            <span style={{ fontFamily: 'Serif', fontSize: 58, lineHeight: 1.05, color: OG.ink, fontWeight: 600, letterSpacing: -1.3 }}>{title}</span>
            <span style={{ fontSize: 23, lineHeight: 1.45, color: OG.body, marginTop: 20 }}>{lead}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, padding: 26, borderRadius: 22, background: OG.brand }}>
            <span style={{ fontSize: 18, color: '#c3cde0' }}>{card.where}</span>
            <span style={{ fontFamily: 'Serif', fontSize: 30, lineHeight: 1.3, color: '#f3f5fa', marginTop: 12 }}>{card.quote}</span>
            <span style={{ fontSize: 19, lineHeight: 1.45, color: '#c3cde0', marginTop: 18 }}>{card.note}</span>
          </div>
        </div>
      </Frame>
    ),
    { ...OG_SIZE, fonts },
  );
}
