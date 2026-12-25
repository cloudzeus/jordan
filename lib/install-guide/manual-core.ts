// lib/install-guide/manual-core.ts — ΚΑΘΑΡΟ. Η μορφή ενός ευρήματος από manual και το φίλτρο που
// κρατά μόνο όσα στηρίζονται σε πηγή που όντως επέστρεψε η αναζήτηση.
import { z } from 'zod';
import { publicHttpsUrl, type Source } from '@/lib/item-web/core';

export type ManualFinding = {
  /** Σε τι αναφέρεται, π.χ. «Προετοιμασία υποστρώματος», «Χρόνος στεγνώματος». */
  topic: string;
  /** Η οδηγία σε απλά ελληνικά, όπως θα τη διάβαζε μάστορας. Οι αριθμοί μένουν ακριβείς. */
  instruction: string;
  sourceUrl: string;
  sourceTitle: string;
  /** Αυτούσιο απόσπασμα από το manual — η απόδειξη ότι η οδηγία δεν είναι εφεύρεση. */
  evidence: string;
};

const Finding = z.object({
  topic: z.preprocess((v) => String(v ?? '').trim().slice(0, 120), z.string()),
  instruction: z.preprocess((v) => String(v ?? '').trim().slice(0, 900), z.string()),
  sourceUrl: z.preprocess((v) => String(v ?? '').trim(), z.string()),
  evidence: z.preprocess((v) => String(v ?? '').trim().slice(0, 600), z.string()),
});

export const Answer = z.object({
  note: z.preprocess((v) => String(v ?? '').trim().slice(0, 900), z.string()),
  findings: z.preprocess((v) => (Array.isArray(v) ? v : []), z.array(z.unknown())),
});

/**
 * Κρατά μόνο ευρήματα με οδηγία, αυτούσιο απόσπασμα και πηγή που ΟΝΤΩΣ επέστρεψε η αναζήτηση.
 * Ένα URL που «θυμήθηκε» το μοντέλο δεν είναι πηγή: χωρίς αυτό το φίλτρο μια εφευρεμένη οδηγία
 * θα έμπαινε στον οδηγό με ψεύτικη τεκμηρίωση.
 */
export function groundedFindings(raw: unknown[], sources: Source[], max = 20): ManualFinding[] {
  const out: ManualFinding[] = [];
  for (const f of raw) {
    if (out.length >= max) break;
    const v = Finding.safeParse(f);
    if (!v.success) continue;
    const url = publicHttpsUrl(v.data.sourceUrl);
    if (!url || !v.data.instruction || !v.data.evidence) continue;
    const source = sources.find((s) => s.url === url);
    if (!source) continue;
    out.push({ topic: v.data.topic || 'Οδηγία κατασκευαστή', instruction: v.data.instruction, sourceUrl: url, sourceTitle: source.title, evidence: v.data.evidence });
  }
  return out;
}
