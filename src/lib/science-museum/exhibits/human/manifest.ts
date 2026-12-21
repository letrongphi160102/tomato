import { HUMAN_EXHIBIT_ID, HUMAN_STAGES } from '@/lib/science-museum/exhibits/human/stages';
import type { ExhibitContent, ExhibitManifest } from '@/lib/science-museum/types';

const contentCache = new Map<'vi' | 'en', ExhibitContent>();
const pendingLoads = new Map<'vi' | 'en', Promise<ExhibitContent>>();

async function loadHumanContent(locale: 'vi' | 'en'): Promise<ExhibitContent> {
  const cached = contentCache.get(locale);
  if (cached) {
    return cached;
  }

  const pending = pendingLoads.get(locale);
  if (pending) {
    return pending;
  }

  const loadPromise = (
    locale === 'en'
      ? import('./content/en').then((mod) => mod.humanContentEn)
      : import('./content/vi').then((mod) => mod.humanContentVi)
  )
    .then((content) => {
      contentCache.set(locale, content);
      return content;
    })
    .finally(() => {
      pendingLoads.delete(locale);
    });

  pendingLoads.set(locale, loadPromise);
  return loadPromise;
}

export const HUMAN_EXHIBIT_MANIFEST: ExhibitManifest<typeof HUMAN_EXHIBIT_ID> = {
  id: HUMAN_EXHIBIT_ID,
  route: '/science_museum/human',
  stages: HUMAN_STAGES,
  loadContent: loadHumanContent,
};
