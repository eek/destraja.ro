import { MODELS } from './site';

/** Câte modele au dat un răspuns valid; scorul proiectului e media lor. La Cameră, multe analize au doar unul. */
export const modelsAnswered = (council: Partial<Record<(typeof MODELS)[number]['key'], { status?: string } | undefined>> | undefined) =>
  MODELS.filter((m) => council?.[m.key]?.status === 'ok').length;

/** „1 din 3 modele”: stă lângă orice scor la care n-au răspuns toate; null când au răspuns toate. */
export const modelsNote = (answered: number) => (answered < MODELS.length ? `${answered} din ${MODELS.length} modele` : null);
