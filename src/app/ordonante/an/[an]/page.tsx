import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getOugYears } from '@/lib/ordonante';
import OugYearPage from '@/components/ordonante/OugYearPage';

interface PageProps {
  params: Promise<{ an: string }>;
}

export const dynamicParams = false;

// Anul cel mai nou e la /ordonante; aici sunt ceilalți.
export async function generateStaticParams() {
  return (await getOugYears()).slice(1).map((y) => ({ an: String(y.year) }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { an } = await params;
  return {
    alternates: { canonical: `/ordonante/an/${an}` },
    title: `Ordonanțele de urgență din ${an}`,
    description: `Ordonanțele de urgență ale Guvernului din ${an}: ce face fiecare, riscul dat de trei modele AI, ce schimbă fără legătură cu titlul și legea de aprobare.`,
  };
}

export default async function OrdonanteYearPage({ params }: PageProps) {
  const { an } = await params;
  const years = await getOugYears();
  if (!years.slice(1).some((y) => String(y.year) === an)) notFound();
  return <OugYearPage year={Number(an)} />;
}
