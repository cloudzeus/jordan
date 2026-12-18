import { describe, expect, it } from 'vitest';
import { athensParts, isDue, scheduleLabel } from '@/lib/scheduled-tasks/core';

// Ώρα Αθήνας: τον Δεκέμβριο UTC+2, τον Ιούλιο UTC+3.
const utc = (s: string) => new Date(`${s}Z`);

describe('athensParts', () => {
  it('γυρίζει UTC σε ώρα Αθήνας, χειμώνα και καλοκαίρι', () => {
    expect(athensParts(utc('2026-12-18T01:30:00'))).toEqual({ date: '2026-12-18', time: '03:30' });
    expect(athensParts(utc('2026-07-18T00:30:00'))).toEqual({ date: '2026-07-18', time: '03:30' });
  });

  it('δείχνει τα μεσάνυχτα ως 00:00 της ίδιας μέρας', () => {
    expect(athensParts(utc('2026-12-17T22:00:00'))).toEqual({ date: '2026-12-18', time: '00:00' });
  });
});

describe('isDue — ημερήσια', () => {
  const s = { dailyAt: '03:30' };

  it('δεν οφείλεται πριν την ώρα της', () => {
    expect(isDue(s, null, utc('2026-12-18T01:00:00'))).toBe(false); // 03:00 Αθήνας
  });

  it('οφείλεται μόλις περάσει η ώρα, αν δεν έχει ξανατρέξει', () => {
    expect(isDue(s, null, utc('2026-12-18T01:31:00'))).toBe(true);
  });

  it('δεν ξανατρέχει την ίδια μέρα', () => {
    const ranToday = utc('2026-12-18T01:31:00');
    expect(isDue(s, ranToday, utc('2026-12-18T12:00:00'))).toBe(false);
  });

  it('ξανατρέχει την επόμενη μέρα', () => {
    const ranYesterday = utc('2026-12-17T01:31:00');
    expect(isDue(s, ranYesterday, utc('2026-12-18T01:31:00'))).toBe(true);
  });

  it('εκτέλεση μετά τα μεσάνυχτα Αθήνας μετράει στη ΝΕΑ μέρα', () => {
    // 2026-12-17T22:10Z = 00:10 Αθήνας της 18ης· στις 03:31 Αθήνας της 18ης δεν ξαναοφείλεται.
    expect(isDue({ dailyAt: '00:05' }, utc('2026-12-17T22:10:00'), utc('2026-12-18T01:31:00'))).toBe(false);
  });
});

describe('isDue — διάστημα', () => {
  it('οφείλεται όταν περάσουν τα λεπτά', () => {
    const last = utc('2026-12-18T10:00:00');
    expect(isDue({ everyMin: 60 }, last, utc('2026-12-18T10:59:00'))).toBe(false);
    expect(isDue({ everyMin: 60 }, last, utc('2026-12-18T11:00:00'))).toBe(true);
  });

  it('χωρίς πρόγραμμα δεν τρέχει ποτέ', () => {
    expect(isDue({ everyMin: 0 }, null, utc('2026-12-18T11:00:00'))).toBe(false);
    expect(isDue({}, null, utc('2026-12-18T11:00:00'))).toBe(false);
  });

  it('άκυρη ώρα δεν περνά για ημερήσια — πέφτει στο διάστημα', () => {
    expect(isDue({ dailyAt: '25:99', everyMin: 60 }, null, utc('2026-12-18T11:00:00'))).toBe(true);
  });
});

describe('scheduleLabel', () => {
  it('γράφει το πρόγραμμα στα ελληνικά', () => {
    expect(scheduleLabel({ dailyAt: '03:30' })).toBe('Καθημερινά 03:30');
    expect(scheduleLabel({ everyMin: 60 })).toBe('Κάθε ώρα');
    expect(scheduleLabel({ everyMin: 15 })).toBe('Κάθε 15 λεπτά');
    expect(scheduleLabel({ everyMin: 0 })).toBe('Χωρίς πρόγραμμα');
  });
});
