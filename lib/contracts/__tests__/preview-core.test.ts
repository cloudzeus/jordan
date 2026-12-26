import { describe, expect, it } from 'vitest';
import { PREVIEW_AUDIENCES, lineGroup, rfpPreviewParts, type PreviewDraft } from '../preview-core';

const draft: PreviewDraft = {
  title: 'Μπάνιο & κουζίνα — Αντωνακάκη',
  summary: 'Τοποθέτηση πέτρας CARDO σε σαλόνι και κουζίνα.',
  kind: 'PRODUCT_INSTALL',
  customerName: 'ΑΝΤΩΝΑΚΑΚΗ ΕΛΕΝΗ',
  site: { district: 'Κηφισιά', city: 'Αθήνα' },
  areas: [{ key: 'a1', name: 'Σαλόνι' }],
  tasks: [{
    key: 't1', name: 'Τοποθέτηση δαπέδου', areaKey: 'a1', description: 'Πέτρα 100x60 με αρμολόγηση.',
    deliverables: ['Έτοιμο δάπεδο'], wantedFrom: '2027-02-01', wantedTo: '2027-02-10', weatherDependent: true,
  }],
  lines: [
    { kind: 'MATERIAL', code: 'CRD-1060', name: 'Πέτρα CARDO 100x60', qty: 35, unit: 'm²', notes: null, taskKey: 't1', optionGroup: 'room:1', option: 'A' },
    { kind: 'SERVICE', code: null, name: 'Τοποθέτηση πέτρας', qty: 35, unit: 'm²', notes: null, taskKey: 't1', optionGroup: null, option: null },
    { kind: 'MATERIAL', code: 'ALT', name: 'Πέτρα εναλλακτική', qty: 35, unit: 'm²', notes: null, taskKey: 't1', optionGroup: 'room:1', option: 'B' },
  ],
  optionChoices: { 'room:1': 'A' },
  validUntil: null,
};

describe('lineGroup', () => {
  it('γράφει «χώρος · εργασία» και μια γραμμή με παραδοτέα, διάστημα και καιρό', () => {
    const g = lineGroup({ key: 't1', name: 'Τοποθέτηση δαπέδου', areaName: 'Σαλόνι', deliverables: ['Έτοιμο δάπεδο'], from: '01/02/2027', to: '10/02/2027', weatherDependent: true });
    expect(g.group).toBe('Σαλόνι · Τοποθέτηση δαπέδου');
    expect(g.groupKey).toBe('t1');
    expect(g.groupNote).toBe('Παραδοτέα: Έτοιμο δάπεδο · Διάστημα: 01/02/2027 – 10/02/2027 · Θέλει καλό καιρό');
  });

  it('χωρίς εργασία δεν φτιάχνει ομάδα', () => {
    expect(lineGroup(null)).toEqual({ groupKey: null, group: null, groupNote: null });
  });

  it('χωρίς χώρο κρατά σκέτο το όνομα της εργασίας', () => {
    const g = lineGroup({ key: 't1', name: 'Καθαρισμός', areaName: null, deliverables: [], from: null, to: null, weatherDependent: false });
    expect(g.group).toBe('Καθαρισμός');
    expect(g.groupNote).toBeNull();
  });
});

describe('rfpPreviewParts', () => {
  it('στον προμηθευτή δείχνει μόνο τα υλικά', () => {
    const p = rfpPreviewParts(draft, 'SUPPLIER', { fromPlace: 'Λ. Κηφισίας 1, Αθήνα' });
    expect(p.lines.map((l) => l.name)).toEqual(['Πέτρα CARDO 100x60']);
    expect(p.title).toContain('Υλικά');
  });

  it('στο συνεργείο δείχνει μόνο τις εργασίες, ανά χώρο', () => {
    const p = rfpPreviewParts(draft, 'CREW', { fromPlace: 'Λ. Κηφισίας 1, Αθήνα' });
    expect(p.lines.map((l) => l.name)).toEqual(['Τοποθέτηση πέτρας']);
    expect(p.title).toContain('Σαλόνι');
  });

  it('στη μεταφορική δείχνει τα υλικά και τη διαδρομή', () => {
    const p = rfpPreviewParts(draft, 'TRANSPORT', { fromPlace: 'Λ. Κηφισίας 1, Αθήνα' });
    expect(p.lines.map((l) => l.name)).toEqual(['Πέτρα CARDO 100x60']);
    expect(p.route).toBe('Λ. Κηφισίας 1, Αθήνα → Κηφισιά, Αθήνα');
  });

  it('η γραμμή της εναλλακτικής που δεν διαλέχτηκε δεν φτάνει σε κανέναν', () => {
    for (const a of ['SUPPLIER', 'CREW', 'TRANSPORT'] as const) {
      const p = rfpPreviewParts(draft, a, { fromPlace: 'Αθήνα' });
      expect(p.lines.map((l) => l.name)).not.toContain('Πέτρα εναλλακτική');
    }
  });

  it('κανένα από τα τρία δεν γράφει πουθενά το όνομα του πελάτη', () => {
    for (const a of ['SUPPLIER', 'CREW', 'TRANSPORT'] as const) {
      const p = rfpPreviewParts(draft, a, { fromPlace: 'Αθήνα' });
      const all = [p.title, p.scope, p.route ?? '', ...p.lines.map((l) => `${l.name} ${l.notes ?? ''}`)].join(' ');
      expect(all).not.toContain('ΑΝΤΩΝΑΚΑΚΗ');
      expect(all).not.toContain('Αντωνακάκη');
    }
  });

  it('τα τέσσερα κοινά έχουν ετικέτα και σειρά', () => {
    expect(PREVIEW_AUDIENCES.map((a) => a.key)).toEqual(['CUSTOMER', 'SUPPLIER', 'CREW', 'TRANSPORT']);
  });
});
