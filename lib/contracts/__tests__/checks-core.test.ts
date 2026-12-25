import { describe, it, expect } from 'vitest';
import { checkWork } from '../checks-core';
import { requiredRoles } from '@/lib/install-recipes-core';

const base = { kind: 'STONE' as const, areaKind: 'INDOOR' as const, scope: 'FULL', floorM2: 10, wallsM2: 0, norms: [] };
const line = (role: string, qty: number, unit = 'Κιλά') => ({ role, qty, unit } as never);

describe('requiredRoles', () => {
  it('η πέτρα θέλει αστάρι, κόλλα, αρμόστοκο και προστασία', () => {
    expect(requiredRoles('STONE', 'INDOOR', 'FULL').sort()).toEqual(['ADHESIVE', 'GROUT', 'PRIMER', 'SEALER']);
  });

  it('το μωσαϊκό ζητά ό,τι και η πέτρα', () => {
    expect(requiredRoles('MOSAIC', 'INDOOR', 'FULL').sort()).toEqual(requiredRoles('STONE', 'INDOOR', 'FULL').sort());
  });

  it('ο υγρός και ο εξωτερικός χώρος θέλουν στεγάνωση', () => {
    expect(requiredRoles('TILE', 'WET', 'FULL')).toContain('WATERPROOFING');
    expect(requiredRoles('TILE', 'OUTDOOR', 'FULL')).toContain('WATERPROOFING');
    expect(requiredRoles('TILE', 'INDOOR', 'FULL')).not.toContain('WATERPROOFING');
  });

  it('χωρίς υλικά εγκατάστασης δεν ζητά τίποτε βοηθητικό', () => {
    expect(requiredRoles('STONE', 'WET', 'MATERIAL')).toEqual([]);
    expect(requiredRoles('STONE', 'WET', 'NO_ACCESSORIES')).toEqual([]);
  });
});

describe('checkWork — τι λείπει', () => {
  it('λέει ότι λείπει η κόλλα σε τοποθέτηση πέτρας', () => {
    const r = checkWork({ ...base, lines: [line('PRIMER', 3), line('GROUT', 2), line('SEALER', 1)] });
    expect(r).toContainEqual(expect.objectContaining({ level: 'MISSING', role: 'ADHESIVE' }));
    expect(r.filter((x) => x.level === 'MISSING')).toHaveLength(1);
  });

  it('δεν γκρινιάζει για βοηθητικά όταν το σενάριο είναι μόνο υλικά', () => {
    expect(checkWork({ ...base, scope: 'MATERIAL', lines: [] })).toEqual([]);
  });

  it('ζητά στεγάνωση σε υγρό χώρο, όχι σε εσωτερικό', () => {
    const wet = checkWork({ ...base, kind: 'TILE', areaKind: 'WET', lines: [line('ADHESIVE', 40), line('GROUT', 5)] });
    expect(wet).toContainEqual(expect.objectContaining({ level: 'MISSING', role: 'WATERPROOFING' }));
    const indoor = checkWork({ ...base, kind: 'TILE', areaKind: 'INDOOR', lines: [line('ADHESIVE', 40), line('GROUT', 5)] });
    expect(indoor).toEqual([]);
  });

  it('μετρά μια γραμμή με μηδενική ποσότητα σαν να λείπει', () => {
    const r = checkWork({ ...base, kind: 'TILE', lines: [line('ADHESIVE', 0), line('GROUT', 5)] });
    expect(r).toContainEqual(expect.objectContaining({ level: 'MISSING', role: 'ADHESIVE' }));
  });
});

describe('checkWork — τι περισσεύει', () => {
  const norm = { role: 'ADHESIVE', minPerSqm: 4, maxPerSqm: 5, unit: 'Κιλά', source: 'DATASHEET', sourceQuote: '4-5 kg/m²' } as never;
  const full = { ...base, kind: 'TILE' as const, lines: [line('ADHESIVE', 60), line('GROUT', 5)], norms: [norm] };

  it('βρίσκει υπερβολή όταν η κατανάλωση ξεπερνά το μέγιστο του προτύπου', () => {
    const r = checkWork(full);
    expect(r).toContainEqual(expect.objectContaining({ level: 'HIGH', role: 'ADHESIVE' }));
    expect(r.find((x) => x.level === 'HIGH')?.text).toContain('4-5 kg/m²');
  });

  it('βρίσκει έλλειμμα όταν η κατανάλωση πέφτει κάτω από το ελάχιστο', () => {
    const r = checkWork({ ...full, lines: [line('ADHESIVE', 10), line('GROUT', 5)] });
    expect(r).toContainEqual(expect.objectContaining({ level: 'LOW', role: 'ADHESIVE' }));
  });

  it('σωπαίνει όταν η κατανάλωση είναι μέσα στα όρια', () => {
    expect(checkWork({ ...full, lines: [line('ADHESIVE', 45), line('GROUT', 5)] })).toEqual([]);
  });

  it('σιωπά όταν ο χώρος δεν έχει τετραγωνικά', () => {
    expect(checkWork({ ...full, floorM2: 0, wallsM2: 0 })).toEqual([]);
  });

  it('μετρά και τους τοίχους στην επιφάνεια αναφοράς', () => {
    expect(checkWork({ ...full, floorM2: 6, wallsM2: 6, lines: [line('ADHESIVE', 54), line('GROUT', 5)] })).toEqual([]);
  });

  it('αγνοεί πρότυπο με άλλη μονάδα από τη γραμμή', () => {
    expect(checkWork({ ...full, lines: [line('ADHESIVE', 60, 'Λίτρα'), line('GROUT', 5)] })).toEqual([]);
  });

  it('δέχεται πρότυπο χωρίς μονάδα — ισχύει όπως και να μετριέται η γραμμή', () => {
    const r = checkWork({ ...full, norms: [{ ...(norm as object), unit: null } as never] });
    expect(r).toContainEqual(expect.objectContaining({ level: 'HIGH' }));
  });
});
