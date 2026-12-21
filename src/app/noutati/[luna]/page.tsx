import type { Metadata } from 'next';
import { changeMonths } from '@/lib/changelog-months';
import ChangeMonthPage from '@/components/site/ChangeMonthPage';

interface PageProps {
  params: Promise<{ luna: string }>;
}

export const dynamicParams = false;

// Luna cea mai nouă e la /noutati; aici sunt celelalte.
export function generateStaticParams() {
  return changeMonths()
    .slice(1)
    .map((m) => ({ luna: m.key }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { luna } = await params;
  const label = changeMonths().find((m) => m.key === luna)!.label;
  return {
    alternates: { canonical: `/noutati/${luna}` },
    title: `Ce era nou în ${label}`,
    description: `Ce am adăugat, schimbat și corectat pe destrajă.ro în ${label}.`,
    // Istoric al site-ului, nu ceva de găsit în Google: rămâne în afara sitemap-ului.
    robots: { index: false, follow: true },
  };
}

export default async function ChangelogMonthPage({ params }: PageProps) {
  return <ChangeMonthPage month={(await params).luna} />;
}
