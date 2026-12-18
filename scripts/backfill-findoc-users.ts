import { prisma } from '../lib/db';
import { softoneGetTable } from '../lib/softone';

// Γεμίζει το `SoftoneFindoc.insUser/updUser` (FINDOC.INSUSER/UPDUSER) για τα παραστατικά που ήδη
// υπάρχουν στον καθρέφτη: ο κανονικός κύκλος κατεβάζει ΜΟΝΟ ό,τι άλλαξε το UPDDATE του, οπότε οι
// παλιές κεφαλές δεν θα ξαναπερνούσαν ποτέ.
//
//   npx tsx --import ./scripts/templates/register.mjs --env-file=.env scripts/backfill-findoc-users.ts

const rows = await softoneGetTable('FINDOC', ['FINDOC', 'INSUSER', 'UPDUSER'], 'FINDOC>0');
const id = (v: string | undefined) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };

let done = 0;
for (const r of rows) {
  const findoc = id(r.FINDOC);
  if (findoc == null) continue;
  const n = await prisma.softoneFindoc.updateMany({
    where: { findoc },
    data: { insUser: id(r.INSUSER), updUser: id(r.UPDUSER) },
  });
  done += n.count;
}
console.log(`Ενημερώθηκαν ${done} από ${rows.length} παραστατικά του SoftOne.`);
process.exit(0);
