import { describe, expect, it } from 'vitest';
import { matchOption, parseNumber, remarksText, softonePlan } from './softone-map';

const attr = (name: string, value: string, unit: string | null = null) => ({ name, value, unit });
const options = { brands: [{ id: '5', name: 'Aqua max' }], manufacturers: [{ id: '12', name: 'CEMHER' }] };

describe('αντιστοίχιση χαρακτηριστικών web στην καρτέλα SoftOne', () => {
  it.each([['25 kg', 25], ['1.234,5', 1234.5], ['12,5 λίτρα', 12.5], ['1.500', 1500], ['0,45', 0.45], ['λευκό', null]])(
    'διαβάζει αριθμό από «%s»', (raw, expected) => expect(parseNumber(raw)).toBe(expected),
  );

  it('στέλνει βάρος, όγκο και διαστάσεις στα πεδία τους και τα υπόλοιπα στις Παρατηρήσεις', () => {
    const plan = softonePlan([
      attr('Καθαρό βάρος', '25', 'kg'),
      attr('Μικτό βάρος', '26,5', 'kg'),
      attr('Όγκος', '0,02', 'm³'),
      attr('Διαστάσεις', '60 × 60 × 1', 'cm'),
      attr('Χρώμα', 'Λευκό'),
    ], options);
    expect(plan.numbers.map((n) => [n.field, n.value])).toEqual([
      ['weight', 25], ['grossWeight', 26.5], ['volume', 0.02], ['dim1', 60], ['dim2', 60], ['dim3', 1],
    ]);
    expect(plan.remarks).toEqual([attr('Χρώμα', 'Λευκό')]);
  });

  it('κρατά την πρώτη τιμή όταν δύο χαρακτηριστικά δείχνουν το ίδιο πεδίο', () => {
    const plan = softonePlan([attr('Μήκος', '60', 'cm'), attr('Μήκος πλακιδίου', '120', 'cm')], options);
    expect(plan.numbers).toHaveLength(1);
    expect(plan.remarks).toEqual([attr('Μήκος πλακιδίου', '120', 'cm')]);
  });

  it('γράφει μάρκα/κατασκευαστή μόνο όταν υπάρχουν ήδη στο μητρώο', () => {
    const plan = softonePlan([attr('Κατασκευαστής', 'Cemher'), attr('Μάρκα', 'Άγνωστη μάρκα')], options);
    expect(plan.lookups).toEqual([{ field: 'manufacturer', label: 'Κατασκευαστής', id: '12', name: 'CEMHER', from: attr('Κατασκευαστής', 'Cemher') }]);
    expect(plan.unknown).toEqual([{ label: 'Μάρκα', value: 'Άγνωστη μάρκα' }]);
    expect(plan.remarks).toEqual([attr('Μάρκα', 'Άγνωστη μάρκα')]);
  });

  it('δεν διαλέγει μόνο του όταν ταιριάζουν πολλές εγγραφές μητρώου', () => {
    expect(matchOption('Aqua', [{ id: '1', name: 'Aqua max' }, { id: '2', name: 'Aqua pro' }])).toBeNull();
  });

  it('προσθέτει στις Παρατηρήσεις χωρίς να σβήνει ή να διπλογράφει', () => {
    expect(remarksText('Παλιό σχόλιο\nΧρώμα: Λευκό', [attr('Χρώμα', 'Λευκό'), attr('Πάχος', '10', 'mm')]))
      .toBe('Παλιό σχόλιο\nΧρώμα: Λευκό\nΠάχος: 10 mm');
    expect(remarksText(null, [attr('Χρώμα', 'Λευκό')])).toBe('Χρώμα: Λευκό');
    expect(remarksText('x'.repeat(2000), [attr('Χρώμα', 'Λευκό')])).toHaveLength(2000);
  });
});
