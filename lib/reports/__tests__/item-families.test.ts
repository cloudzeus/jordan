import { describe, it, expect } from 'vitest';
import { buildFamilies, nameSimilarity, nameTokens, normalizeItemName, pickPrimary, isSupplierCode, m2PerPiece, proposeFactor } from '../item-families-core';

const item = (mtrl: number, code: string, name: string, purchasedValue: number, soldValue: number) =>
  ({ mtrl, code, name, purchasedValue, soldValue });

describe('οικογένειες ειδών', () => {
  it('τόνοι και σημεία στίξης δεν χωρίζουν το ίδιο όνομα', () => {
    expect(normalizeItemName('Ασβεστόχρωμα')).toBe(normalizeItemName('ΑΣΒΕΣΤΟΧΡΩΜΑ'));
    expect(normalizeItemName('Natural/Stone')).toBe('NATURAL STONE');
  });

  it('μία κοινή λέξη δεν αρκεί — αλλιώς η πέτρα γίνεται ασβεστόχρωμα', () => {
    const stone = nameTokens('St. George natural stone 60 x 90 x 2 cm');
    const lime = nameTokens('Υλικό & συντονισμός Ασβεστοχρώματος White');
    expect(nameSimilarity(stone, lime)).toBe(0);
  });

  it('ο ίδιος κωδικός σε δύο είδη γίνεται οικογένεια, με αγορές στο ένα και πωλήσεις στο άλλο', () => {
    const fams = buildFamilies([item(1, '0000006', 'Ασβεστόχρωμα ιταλικής', 0, 15686), item(2, '0000006', 'Επίβλεψη εφαρμογής', 500, 0)]);
    expect(fams.get(1)?.reason).toBe('code');
    expect(fams.get(1)?.soldValue).toBe(15686);
    expect(fams.get(1)?.purchasedValue).toBe(500);
    expect(fams.get(1)?.members.map((m) => m.side)).toEqual(['sell', 'buy']);
  });

  it('ίδιο όνομα σε νέο και παλιό κωδικό: οι αγορές του ενός με τις πωλήσεις του άλλου', () => {
    const fams = buildFamilies([
      item(10, '0000265', 'ΠΡΟΜΗΘΕΙΑ ΥΛΙΚΟΥ ΤΣΙΜΕΝΤΟΚΟΝΙΑΣ', 12780, 0),
      item(11, 'DA.BETCI/FK000000', 'Προμήθεια υλικού τσιμεντοκονίας', 0, 38764),
    ]);
    expect(fams.get(10)?.reason).toBe('name');
    expect(fams.get(11)?.members).toHaveLength(2);
  });

  it('παρόμοια ονόματα με δύο κοινές λέξεις μπαίνουν μαζί', () => {
    const fams = buildFamilies([
      item(20, '0000117', 'ΕΓΧΡΩΜΟ ΑΣΒΕΣΤΟΧΡΩΜΑ ΙΤΑΛΙΚΗΣ ΠΡΟΕΛΕΥΣΗΣ', 11040, 0),
      item(21, '0000042', 'Ασβεστόχρωμα Ιταλικής προέλευσης Ivory', 0, 7015),
    ]);
    expect(fams.get(20)?.reason).toBe('similar');
  });

  it('ένας κωδικός αγοράζει και πουλάει, ο άλλος μόνο πουλάει: εξακολουθεί να παραπλανά', () => {
    const fams = buildFamilies([
      item(50, '0000265', 'ΠΡΟΜΗΘΕΙΑ ΥΛΙΚΟΥ ΤΣΙΜΕΝΤΟΚΟΝΙΑΣ', 12780, 10730),
      item(51, 'DA.BETCI/FK000000', 'Προμήθεια υλικού τσιμεντοκονίας', 0, 38764),
    ]);
    expect(fams.get(50)?.members.map((m) => m.side)).toEqual(['sell', 'both']);
    expect(fams.get(50)?.soldValue).toBe(49494);
  });

  it('οικογένεια όπου κάθε κωδικός αγοράζει ΚΑΙ πουλάει δεν ενοχλεί', () => {
    const fams = buildFamilies([
      item(30, 'A1', 'Πλακάκι Mud 60x60', 100, 200),
      item(31, 'A2', 'Πλακάκι Mud 60x60', 50, 80),
    ]);
    expect(fams.size).toBe(0);
  });

  it('οι επιβεβαιώσεις του χρήστη σημαδεύουν τα μέλη της ομάδας', () => {
    const items = [
      item(60, '0000265', 'ΠΡΟΜΗΘΕΙΑ ΥΛΙΚΟΥ ΤΣΙΜΕΝΤΟΚΟΝΙΑΣ', 12780, 0),
      item(61, 'DA.BETCI/FK000000', 'Προμήθεια υλικού τσιμεντοκονίας', 0, 38764),
      item(62, '0000499', 'ΠΡΟΜΗΘΕΙΑ ΥΛΙΚΟΥ ΤΣΙΜΕΝΤΟΚΟΝΙΑΣ', 0, 5152),
    ];
    const fams = buildFamilies(items, new Map([[60, 'g1'], [61, 'g1']]));
    const f = fams.get(60)!;
    expect(f.confirmedCount).toBe(2);
    expect(f.members.find((m) => m.mtrl === 62)?.confirmed).toBe(false);
  });

  it('το υπόλοιπο κάθε κωδικού αθροίζεται στην οικογένεια', () => {
    const fams = buildFamilies([
      { ...item(70, 'A', 'Πλακάκι Ζελίζ πράσινο', 1000, 0), openValue: 676, openQty: 400 },
      { ...item(71, 'B', 'Πλακάκι Ζελίζ πράσινο', 0, 1500), openValue: 0, openQty: 0 },
    ]);
    expect(fams.get(70)?.openValue).toBe(676);
    expect(fams.get(70)?.confirmedCount).toBe(0);
  });

  it('μοναχικό είδος δεν είναι οικογένεια', () => {
    expect(buildFamilies([item(40, 'X', 'Κάτι μοναδικό εντελώς', 10, 0)]).size).toBe(0);
  });
});

describe('ποιον κωδικό κρατάμε', () => {
  it('πάντα του προμηθευτή, όχι τον δικό μας αριθμητικό', () => {
    const keep = pickPrimary([
      { code: '0000385', purchasedValue: 15_314 },
      { code: 'AM.ZELLI/DAGR1010', purchasedValue: 736.25 },
      { code: '0000113', purchasedValue: 155 },
    ]);
    expect(keep?.code).toBe('AM.ZELLI/DAGR1010');
  });

  it('χωρίς κωδικό προμηθευτή, αυτόν με τις περισσότερες αγορές', () => {
    const keep = pickPrimary([
      { code: '0000113', purchasedValue: 155 },
      { code: '0000385', purchasedValue: 15_314 },
    ]);
    expect(keep?.code).toBe('0000385');
  });

  it('ανάμεσα σε δύο κωδικούς προμηθευτή, αυτόν με τις περισσότερες αγορές', () => {
    const keep = pickPrimary([
      { code: 'AM.ZELLI/BLDG1010', purchasedValue: 174.36 },
      { code: 'AM.ZELLI/DAGR1010', purchasedValue: 736.25 },
      { code: '0000385', purchasedValue: 99_999 },
    ]);
    expect(keep?.code).toBe('AM.ZELLI/DAGR1010');
  });

  it('ο κωδικός προμηθευτή αναγνωρίζεται από τη μορφή του', () => {
    expect(isSupplierCode('AM.ZELLI/DAGR1010')).toBe(true);
    expect(isSupplierCode('DA.BETCI/FK000000')).toBe(true);
    expect(isSupplierCode('0000385')).toBe(false);
    expect(isSupplierCode('ΥΠΗΡΕΣΙΑ')).toBe(false);
  });
});

describe('μετατροπή μονάδων', () => {
  it('βρίσκει τα τετραγωνικά του ενός πλακακιού από το όνομα', () => {
    expect(m2PerPiece('ΠΛΑΚΑΚΙΑ ZELLIGE DARK GREEN ΔΙΑΣΤΑΣΕΙΣ 10x10x1,2 cm')).toBeCloseTo(0.01);
    expect(m2PerPiece('Mosaic Tile 40x40x3')).toBeCloseTo(0.16);
    expect(m2PerPiece('ΥΠΗΡΕΣΙΕΣ')).toBeNull();
    // Χιλιοστά ή τερατώδεις αριθμοί δεν είναι διαστάσεις πλακακιού.
    expect(m2PerPiece('ΒΙΔΑ 1x1')).toBeNull();
  });

  it('προτείνει τεμάχια ανά τετραγωνικό', () => {
    const p = proposeFactor({ unit: 'Μετ²', name: 'ZELLIGE 10X10X1.2 DARK GREEN' }, { unit: 'Τεμ.', name: 'ZELLIGE DARK GREEN' });
    expect(p?.factor).toBe(100);
    expect(p?.why).toContain('100');
  });

  it('και αντίστροφα', () => {
    const p = proposeFactor({ unit: 'Τεμ.', name: 'ZELLIGE 10X10X1.2' }, { unit: 'Μετ²', name: 'ZELLIGE' });
    expect(p?.factor).toBeCloseTo(0.01);
  });

  it('ίδια μονάδα: συντελεστής 1', () => {
    expect(proposeFactor({ unit: 'Τεμ.', name: 'Α' }, { unit: 'Τεμ.', name: 'Β' })?.factor).toBe(1);
  });

  it('τρέχοντα μέτρα δεν μετατρέπονται μόνα τους', () => {
    expect(proposeFactor({ unit: 'Μέτρα', name: 'BULLNOSE 10x10x1,2 cm' }, { unit: 'Τεμ.', name: 'ZELLIGE 10x10' })).toBeNull();
  });
});
