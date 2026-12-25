import { describe, it, expect } from 'vitest';
import { workResearchPayload } from '../work-research-core';
import { groundedFindings } from '@/lib/install-guide/manual-core';

const work = {
  name: 'Τοποθέτηση πέτρας σε αυλή',
  areaKind: 'OUTDOOR' as const,
  kind: 'STONE' as const,
  materials: [{ code: 'P100', name: 'Πέτρα Καρύστου' }, { code: null, name: 'Ρητινούχα κόλλα λίθων' }],
};

describe('workResearchPayload', () => {
  it('στέλνει τα ονόματα των υλικών, το είδος και τον χώρο', () => {
    const p = workResearchPayload(work, null);
    const text = JSON.stringify(p);
    expect(text).toContain('Πέτρα Καρύστου');
    expect(text).toContain('Ρητινούχα κόλλα λίθων');
    expect(text).toContain('εξωτερικός');
    expect(p.work.name).toBe(work.name);
  });

  it('βάζει το ερώτημα του χρήστη όταν υπάρχει, αλλιώς φτιάχνει ένα από την εργασία', () => {
    expect(workResearchPayload(work, 'χρόνος στεγνώματος').search).toBe('χρόνος στεγνώματος');
    expect(workResearchPayload(work, '  ').search).toContain('Πέτρα Καρύστου');
  });

  it('δεν στέλνει υλικό χωρίς όνομα', () => {
    const p = workResearchPayload({ ...work, materials: [{ code: 'X', name: '  ' }] }, null);
    expect(p.work.materials).toEqual([]);
  });
});

describe('ευρήματα χωρίς πηγή', () => {
  it('κόβονται: πηγή που δεν επέστρεψε η αναζήτηση δεν είναι τεκμηρίωση', () => {
    const sources = [{ url: 'https://isomat.gr/ak-rapid.pdf', title: 'ISOMAT AK-RAPID' }];
    const r = groundedFindings([
      { topic: 'Κόλλα', instruction: 'Βάλε 5 κιλά στο τετραγωνικό.', sourceUrl: 'https://isomat.gr/ak-rapid.pdf', evidence: '5 kg/m²' },
      { topic: 'Στέγνωμα', instruction: 'Περίμενε 24 ώρες.', sourceUrl: 'https://forum.example.com/thread', evidence: '24h' },
    ], sources);
    expect(r).toHaveLength(1);
    expect(r[0].sourceTitle).toBe('ISOMAT AK-RAPID');
  });
});
