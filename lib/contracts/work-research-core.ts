// Τι στέλνουμε στην αναζήτηση για ΜΙΑ εργασία — καθαρή λογική, χωρίς δίκτυο.
import { RECIPE_KIND_META, type RecipeKind } from '@/lib/install-recipes-core';
import { AREA_KIND_LABEL, type AreaKind } from './areas-core';

export type ResearchWork = {
  name: string;
  areaKind: AreaKind;
  kind: RecipeKind | null;
  materials: { code: string | null; name: string }[];
};

/**
 * Το ερώτημα φέρνει ό,τι ξεχωρίζει ΑΥΤΗ την τοποθέτηση: τα ονόματα των υλικών (από εκεί βγαίνει η
 * μάρκα), το είδος και τον χώρο — μια πέτρα σε αυλή δεν τοποθετείται όπως μέσα.
 */
export function workResearchPayload(work: ResearchWork, query: string | null): {
  work: { name: string; kind: string | null; area: string; materials: { code: string | null; name: string }[] };
  search: string;
} {
  const materials = work.materials.map((m) => ({ code: m.code, name: m.name.trim() })).filter((m) => m.name);
  const area = AREA_KIND_LABEL[work.areaKind];
  const q = (query ?? '').trim();
  return {
    work: { name: work.name, kind: work.kind ? RECIPE_KIND_META[work.kind].label : null, area, materials },
    search: q || [materials.map((m) => m.name).join(', '), 'οδηγίες εφαρμογής', area].filter(Boolean).join(' · '),
  };
}
