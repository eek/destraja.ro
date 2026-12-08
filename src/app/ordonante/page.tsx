import type { Metadata } from 'next';
import OugYearPage from '@/components/ordonante/OugYearPage';

export const metadata: Metadata = {
  alternates: { canonical: '/ordonante' },
  title: 'Ordonanțele de urgență ale Guvernului',
  description:
    'Toate ordonanțele de urgență ale Guvernului, de la cea mai nouă: ce face fiecare, riscul dat de trei modele AI, ce schimbă fără legătură cu titlul și unde a ajuns legea de aprobare.',
};

export default function OrdonantePage() {
  return <OugYearPage year={null} />;
}
