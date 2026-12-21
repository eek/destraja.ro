import { Packer } from 'docx';
import { buildMemo, type MemoInput } from './memoriu';

/** Memoriul făcut în browser, cu numele și textele cititorului; nimic nu pleacă de pe dispozitivul lui. */
export async function downloadMemo(slug: string, input: MemoInput): Promise<void> {
  const url = URL.createObjectURL(await Packer.toBlob(buildMemo(input)));
  const a = document.createElement('a');
  a.href = url;
  a.download = `Punct_de_vedere_${slug.toUpperCase()}.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
