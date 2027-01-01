import { ogImage } from '@/og/cache';
import { clip, logoSrc, OG, OG_SIZE, ogFonts } from '@/og/og';
import { getCase, getCaseIds } from '@/lib/trimiteri';
import { caseIdIn, KIND } from '@/lib/trimiteri-list';

// Ce se vede când cineva trimite un caz: fraza lui, mare, și dedesubt cine trimite, spre ce loc din lege și ce e acolo.

export const dynamic = 'force-static';
export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = 'O trimitere greșită dintr-o lege sau dintr-un proiect, pe destrajă.ro: ce nu se potrivește și unde';

export async function generateStaticParams() {
  return (await getCaseIds()).map((id) => ({ caz: id.toLowerCase() }));
}

const SHEETS = 3;

export default async function Image({ params }: { params: Promise<{ caz: string }> }) {
  const id = caseIdIn({ pathname: `/trimiteri/${(await params).caz}` }) ?? '';
  const [found, fonts, logo] = await Promise.all([getCase(id), ogFonts(), logoSrc()]);
  const { row, proof } = found ?? {};
  const tone = OG.risk[row?.kind === 'lege' ? 'red' : 'yellow'];
  const text = clip(row?.text ?? `Cazul ${id} nu mai e pe listă`, 150);
  const bills = proof?.bills;
  const from = bills ? bills.slice(0, bills.length > SHEETS ? SHEETS - 1 : SHEETS).map((b) => b.id) : proof ? [proof.from[0]] : [];
  if (bills && bills.length > SHEETS) from.push(`și încă ${bills.length - from.length}`);
  const many = from.length > 1;
  const sheet = { display: 'flex', flexDirection: 'column', background: '#ffffff', border: `2px solid ${OG.line}`, borderRadius: 14 } as const;

  return ogImage(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: OG.bg, fontFamily: 'Sans' }}>
        <div style={{ height: 14, background: tone.bar }} />
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, padding: '38px 64px 36px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 25 }}>
            <span style={{ display: 'flex', background: tone.soft, color: tone.text, fontWeight: 600, borderRadius: 999, padding: '8px 22px' }}>{row ? KIND[row.kind].one : 'Trimiteri greșite'}</span>
            <span style={{ color: OG.muted }}>{clip(row?.name ?? '', 46)}</span>
          </div>
          <div style={{ marginTop: 24, fontFamily: 'Serif', fontSize: text.length > 105 ? 44 : text.length > 70 ? 50 : 58, lineHeight: 1.14, color: OG.ink, letterSpacing: -1 }}>{text}</div>
          {proof && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 22, marginTop: 'auto' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: 400 }}>
                {from.map((name) => (
                  <div key={name} style={{ ...sheet, padding: many ? '9px 22px' : '20px 24px' }}>
                    <span style={{ fontSize: many ? 24 : 27, fontWeight: 600, color: OG.ink }}>{clip(name, 30)}</span>
                    {!many && proof.from[1] ? <span style={{ fontSize: 21, color: OG.muted, marginTop: 4 }}>{clip(proof.from[1], 40)}</span> : null}
                  </div>
                ))}
              </div>
              <svg width="96" height="32" viewBox="0 0 96 32">
                <circle cx="8" cy="16" r="7" fill={tone.bar} />
                <path d="M8 16H86M74 5l13 11-13 11" fill="none" stroke={tone.bar} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <div style={{ ...sheet, flex: 1, padding: '18px 22px 20px' }}>
                <span style={{ fontSize: 25, fontWeight: 600, color: OG.ink }}>{clip(proof.to[0] || proof.from[0], 44)}</span>
                <div style={{ display: 'flex', flexDirection: 'column', marginTop: 12, padding: '12px 18px', background: '#e6dfd0', borderRadius: 8 }}>
                  {proof.to[1] ? <span style={{ fontFamily: 'Serif', fontSize: 27, color: OG.ink }}>{clip(proof.to[1], 40)}</span> : null}
                  <span style={{ fontSize: 22, color: OG.body }}>{proof.hole || 'un singur loc'}</span>
                </div>
              </div>
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: proof ? 26 : 'auto', paddingTop: 18, borderTop: `2px solid ${OG.line}` }}>
            <img src={logo} width={160} height={54} alt="" />
            <span style={{ fontSize: 22, color: OG.muted }}>Cu textul exact și sursa oficială</span>
          </div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
