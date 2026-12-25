'use client';

import { useEffect, useState } from 'react';
import { FiExternalLink, FiGlobe, FiLoader, FiSearch } from 'react-icons/fi';
import { toast } from 'sonner';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { attributeKey, type Research, type Suggestion } from '@/lib/item-web/core';
import { remarksText, softonePlan, type NumberField, type Opt } from '@/lib/item-web/softone-map';

type Choice = Suggestion & { selected: boolean };
/** Η ζωντανή καρτέλα SoftOne + τα μητρώα — ό,τι χρειάζεται για αναζήτηση με μάρκα/κατασκευαστή και εγγραφή πίσω. */
type Card = {
  record: { remarks: string | null; brand: string | null; manufacturer: string | null } & Record<NumberField, number>;
  options: { brands: Opt[]; manufacturers: Opt[] };
};
const nameOf = (options: Opt[], id: string | null) => options.find((o) => o.id === id)?.name ?? '';

/** Όσα χρειάζεται πραγματικά από την καρτέλα — έτσι το ανοίγει και ο πίνακας και το modal επεξεργασίας. */
type ResearchRow = { mtrl: number; code: string; name: string; code1: string | null; code2: string | null };

export function ItemWebResearchDialog({ row, onClose, onSaved }: { row: ResearchRow; onClose: () => void; onSaved: () => void }) {
  const [query, setQuery] = useState([row.name, row.code1, row.code2].filter(Boolean).join(' ').slice(0, 500));
  const [card, setCard] = useState<Card | null>(null);
  const [skip, setSkip] = useState<string[]>([]);
  const [remarksDraft, setRemarksDraft] = useState<string | null>(null);
  const [result, setResult] = useState<Research | null>(null);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [images, setImages] = useState<string[]>([]);
  const [savedImages, setSavedImages] = useState<string[]>([]);
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const [busy, setBusy] = useState<'search' | 'save' | null>(null);
  const [error, setError] = useState('');
  const endpoint = `/api/admin/items/${row.mtrl}`;
  const selected = choices.filter((c) => c.selected);
  const update = (index: number, patch: Partial<Choice>) => setChoices((old) => old.map((c, i) => i === index ? { ...c, ...patch } : c));

  // Η καρτέλα SoftOne: δίνει μάρκα/κατασκευαστή για την αναζήτηση και τις τρέχουσες τιμές για τη σύγκριση.
  useEffect(() => {
    let alive = true;
    fetch(`/api/admin/softone/items/${row.mtrl}/full?lp=0`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: Card | null) => {
        if (!alive || !data) return;
        setCard(data);
        const known = [nameOf(data.options.brands, data.record.brand), nameOf(data.options.manufacturers, data.record.manufacturer)]
          .filter((v) => v && !row.name.toLocaleLowerCase('el').includes(v.toLocaleLowerCase('el')));
        if (known.length) setQuery((q) => [...known, q].join(' ').slice(0, 500));
      })
      .catch(() => null);
    return () => { alive = false; };
  }, [row.mtrl, row.name]);

  const plan = softonePlan(selected.map(({ name, value, unit }) => ({ name, value, unit })), card?.options ?? { brands: [], manufacturers: [] });
  const live = card?.record;
  const numbers = plan.numbers.filter((n) => live && live[n.field] !== n.value);
  const lookups = plan.lookups.filter((l) => live && live[l.field] !== l.id);
  const remarks = plan.remarks.length ? remarksDraft ?? remarksText(live?.remarks ?? null, plan.remarks) : live?.remarks ?? '';
  const remarksChanged = !skip.includes('remarks') && !!live && remarks.trim() !== (live.remarks ?? '').trim();
  const softonePatch: Record<string, string | number> = {};
  for (const n of numbers) if (!skip.includes(n.field)) softonePatch[n.field] = n.value;
  for (const l of lookups) if (!skip.includes(l.field)) softonePatch[l.field] = l.id;
  if (remarksChanged) softonePatch.remarks = remarks;
  const softoneCount = Object.keys(softonePatch).length;
  const count = selected.length + images.length + softoneCount;
  const toggle = (key: string) => setSkip((old) => old.includes(key) ? old.filter((k) => k !== key) : [...old, key]);

  async function search() {
    if (busy) return;
    setBusy('search'); setError(''); setResult(null); setChoices([]); setImages([]); setFailedImages([]); setSkip([]); setRemarksDraft(null);
    try {
      const res = await fetch(`${endpoint}/web-research`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Η αναζήτηση απέτυχε.');
      setResult(data);
      setChoices(data.attributes.map((a: Suggestion) => ({ ...a, selected: false })));
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(null); }
  }

  async function save() {
    if (busy || !result || !count) return;
    setBusy('save'); setError('');
    let saved = 0;
    try {
      if (selected.length) {
        const res = await fetch(`${endpoint}/web-research`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ existing: result.existing, selected: selected.map(({ name, value, unit }) => ({ name, value, unit })) }) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Η αποθήκευση απέτυχε.');
        setResult((old) => old ? { ...old, existing: data.attributes } : old);
        setChoices((old) => old.map((c) => ({ ...c, selected: false })));
        saved += selected.length;
      }
      // Η καρτέλα SoftOne μετά τη δική μας βάση: γράφονται ΜΟΝΟ τα επιλεγμένα πεδία και επαληθεύονται εκεί.
      if (softoneCount) {
        const res = await fetch(`/api/admin/softone/items/${row.mtrl}/full`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(softonePatch) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Η καρτέλα SoftOne δεν ενημερώθηκε.');
        setCard((old) => old ? { ...old, record: data.record } : old);
        setRemarksDraft(null);
        saved += softoneCount;
      }
      // Keep successful imports marked even if a later image fails; retry only the remainder.
      for (const url of images) {
        const source = result.images.find((i) => i.url === url)!;
        const res = await fetch(`${endpoint}/web-image`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, sourceUrl: source.sourceUrl }) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Η φωτογραφία δεν αποθηκεύτηκε.');
        setSavedImages((old) => [...old, url]);
        setImages((old) => old.filter((u) => u !== url));
        saved++;
      }
      toast.success(softoneCount ? `Αποθηκεύτηκαν οι επιλογές σου — ${softoneCount} πεδία ενημερώθηκαν και στην καρτέλα SoftOne.` : 'Αποθηκεύτηκαν οι επιλογές σου στην καρτέλα του είδους.');
    } catch (e) { setError(`${saved ? `Αποθηκεύτηκαν ${saved} επιλογές. ` : ''}${(e as Error).message}`); }
    finally { if (saved) onSaved(); setBusy(null); }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="sm:max-w-4xl" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FiGlobe aria-hidden className="text-muted-foreground" /> Αναζήτηση στο web</DialogTitle>
          <DialogDescription>{row.code} · {row.name}</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-5">
          <form onSubmit={(e) => { e.preventDefault(); void search(); }} className="space-y-2">
            <label htmlFor={`web-query-${row.mtrl}`} className="text-sm font-medium">Ονομασία, κατασκευαστής ή μοντέλο</label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input id={`web-query-${row.mtrl}`} value={query} onChange={(e) => setQuery(e.target.value)} maxLength={500} disabled={!!busy} className="flex-1" />
              <Button type="submit" disabled={!!busy || query.trim().length < 3}>
                {busy === 'search' ? <FiLoader className="animate-spin" aria-hidden /> : <FiSearch aria-hidden />}
                {busy === 'search' ? 'Αναζήτηση…' : result ? 'Νέα αναζήτηση' : 'Αναζήτηση'}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">Π.χ. «Mapei Keraflex Maxi S1 λευκό 25 kg». Συγκεκριμένο μοντέλο και παραλλαγή βοηθούν να βρεθεί το σωστό προϊόν.</p>
          </form>
          {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
          {busy === 'search' && <p role="status" className="py-8 text-center text-sm text-muted-foreground">Αναζήτηση τεχνικών στοιχείων και φωτογραφιών στις πηγές του προϊόντος…</p>}
          {!result && !busy && <p className="border-t pt-4 text-sm text-muted-foreground">Η αναζήτηση ξεκινά από τη μάρκα, τον κατασκευαστή και την ονομασία του είδους — διόρθωσέ την αν χρειάζεται. Δες τις πηγές, επίλεξε όσα χρειάζεσαι και διόρθωσε τις τιμές πριν την αποθήκευση: τα χαρακτηριστικά και οι φωτογραφίες μπαίνουν στην εφαρμογή, ενώ βάρος, όγκος, διαστάσεις, μάρκα/κατασκευαστής και Παρατηρήσεις γράφονται και στην καρτέλα SoftOne, με τη δική σου έγκριση.</p>}
          {result && <>
            {result.note && <p className="border-l-2 border-primary/40 pl-3 text-sm">{result.note}</p>}
            <section className="space-y-3" aria-label="Προτεινόμενα χαρακτηριστικά">
              <div className="flex items-baseline justify-between gap-2"><h3 className="font-semibold">Χαρακτηριστικά <span className="text-muted-foreground">({choices.length})</span></h3><span className="text-xs text-muted-foreground">Επίλεξε για αποθήκευση</span></div>
              {!choices.length && <p className="text-sm text-muted-foreground">Δεν βρέθηκαν χαρακτηριστικά με τεκμηριωμένη πηγή. Πρόσθεσε κατασκευαστή ή ακριβές μοντέλο και δοκίμασε ξανά.</p>}
              <div className="divide-y border-y">
                {choices.map((choice, index) => {
                  const current = result.existing.find((a) => attributeKey(a.name) === attributeKey(choice.name));
                  const changes = current && (current.value !== choice.value || (current.unit || '') !== (choice.unit || ''));
                  return <div key={index} className="flex gap-3 py-3">
                    <Checkbox className="mt-2.5" checked={choice.selected} disabled={!!busy} onCheckedChange={(v) => update(index, { selected: v === true })} aria-label={`Επιλογή: ${choice.name}`} />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_6rem]">
                        <Input aria-label={`Χαρακτηριστικό ${index + 1}`} value={choice.name} maxLength={80} disabled={!!busy} onChange={(e) => update(index, { name: e.target.value })} />
                        <Input aria-label={`Τιμή ${index + 1}`} value={choice.value} maxLength={300} disabled={!!busy} onChange={(e) => update(index, { value: e.target.value })} />
                        <Input aria-label={`Μονάδα ${index + 1}`} placeholder="Μονάδα" value={choice.unit || ''} maxLength={20} disabled={!!busy} onChange={(e) => update(index, { unit: e.target.value })} />
                      </div>
                      {current && <p className={`text-xs ${changes ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground'}`}>{changes ? 'Θα αντικαταστήσει:' : 'Ήδη αποθηκευμένο:'} {current.value} {current.unit}</p>}
                      <p className="text-xs leading-relaxed text-muted-foreground">«{choice.evidence}»</p>
                      <a href={choice.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary underline underline-offset-2">{new URL(choice.sourceUrl).hostname}<FiExternalLink aria-hidden /></a>
                    </div>
                  </div>;
                })}
              </div>
            </section>
            {!card && <p className="text-xs text-amber-700 dark:text-amber-400">Η καρτέλα SoftOne δεν διαβάστηκε — οι επιλογές θα αποθηκευτούν μόνο στην εφαρμογή.</p>}
            {card && numbers.length + lookups.length + plan.remarks.length > 0 && (
              <section className="space-y-2" aria-label="Ενημέρωση καρτέλας SoftOne">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-semibold">Καρτέλα SoftOne <span className="text-muted-foreground">({softoneCount})</span></h3>
                  <span className="text-xs text-muted-foreground">Γράφεται στο ERP</span>
                </div>
                {!!(numbers.length + lookups.length) && <div className="divide-y border-y">
                  {[
                    ...numbers.map((n) => ({ key: n.field, label: n.label, now: live![n.field] || '—', next: `${n.value}${n.from.unit ? ` ${n.from.unit}` : ''}`, from: n.from.name })),
                    ...lookups.map((l) => ({ key: l.field, label: l.label, now: nameOf(l.field === 'brand' ? card.options.brands : card.options.manufacturers, live![l.field]) || '—', next: l.name, from: l.from.name })),
                  ].map((f) => (
                    <label key={f.key} className="flex items-center gap-2.5 py-1.5 text-(length:--fs-12)">
                      <Checkbox checked={!skip.includes(f.key)} disabled={!!busy} onCheckedChange={() => toggle(f.key)} aria-label={`Ενημέρωση «${f.label}» στο SoftOne`} />
                      <span className="w-28 shrink-0 font-medium">{f.label}</span>
                      <span className="text-muted-foreground line-through">{f.now}</span>
                      <span aria-hidden className="text-muted-foreground">→</span>
                      <span className="font-semibold">{f.next}</span>
                      <span className="ml-auto hidden truncate text-(length:--fs-11) text-muted-foreground sm:inline">από «{f.from}»</span>
                    </label>
                  ))}
                </div>}
                {!!plan.remarks.length && <div className="space-y-1.5">
                  <label className="flex items-center gap-2.5 text-(length:--fs-12) font-medium">
                    <Checkbox checked={!skip.includes('remarks')} disabled={!!busy} onCheckedChange={() => toggle('remarks')} aria-label="Ενημέρωση παρατηρήσεων στο SoftOne" />
                    Παρατηρήσεις — {plan.remarks.length} χαρακτηριστικά ως κείμενο
                  </label>
                  <textarea
                    rows={4} maxLength={2000} value={remarks} aria-label="Παρατηρήσεις καρτέλας SoftOne"
                    disabled={!!busy || skip.includes('remarks')} onChange={(e) => setRemarksDraft(e.target.value)}
                    className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-(length:--fs-13) outline-hidden focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
                  />
                </div>}
                {plan.unknown.map((u) => (
                  <p key={`${u.label}-${u.value}`} className="text-(length:--fs-11) text-amber-700 dark:text-amber-400">
                    «{u.value}»: δεν υπάρχει στο μητρώο ({u.label.toLocaleLowerCase('el')}) — μπαίνει μόνο ως κείμενο. Πρόσθεσέ το πρώτα στα Δεδομένα προϊόντων για να γραφτεί στο πεδίο.
                  </p>
                ))}
              </section>
            )}
            <section className="space-y-3" aria-label="Προτεινόμενες φωτογραφίες">
              <h3 className="font-semibold">Φωτογραφίες <span className="text-muted-foreground">({result.images.length})</span></h3>
              <p className="text-xs text-muted-foreground">Έλεγξε ότι απεικονίζουν το σωστό μοντέλο και χρώμα και ότι έχεις δικαίωμα χρήσης. Προστίθενται στις υπάρχουσες φωτογραφίες· η πρώτη γίνεται κύρια μόνο αν δεν υπάρχει ήδη κύρια.</p>
              {!result.images.length && <p className="text-sm text-muted-foreground">Δεν βρέθηκαν προσβάσιμες φωτογραφίες στις σελίδες που τεκμηριώνουν το προϊόν.</p>}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {result.images.map((img, i) => {
                  const imported = savedImages.includes(img.url);
                  const failed = failedImages.includes(img.url);
                  return <div key={img.url} className="space-y-2">
                    <div className="flex aspect-square items-center justify-center overflow-hidden rounded-md border bg-white">
                      {failed ? <p className="p-4 text-center text-xs text-muted-foreground">Η πηγή δεν επιτρέπει προεπισκόπηση.</p> : <img src={`${endpoint}/web-image?url=${encodeURIComponent(img.url)}`} alt={img.title} className="h-full w-full object-contain" onError={() => { setFailedImages((old) => [...old, img.url]); setImages((old) => old.filter((u) => u !== img.url)); }} />}
                    </div>
                    <label className="flex items-center gap-2 text-sm"><Checkbox aria-label={`Επιλογή φωτογραφίας ${i + 1}`} checked={imported || images.includes(img.url)} disabled={!!busy || imported || failed} onCheckedChange={(v) => setImages((old) => v ? [...old, img.url] : old.filter((u) => u !== img.url))} />{imported ? 'Αποθηκεύτηκε' : `Φωτογραφία ${i + 1}`}</label>
                    <a href={img.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary underline underline-offset-2">Πηγή φωτογραφίας <FiExternalLink aria-hidden /></a>
                  </div>;
                })}
              </div>
            </section>
            {!!result.sources.length && <details className="border-t pt-3 text-xs text-muted-foreground"><summary className="cursor-pointer">Όλες οι πηγές ({result.sources.length})</summary><ul className="mt-2 space-y-2">{result.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer" className="underline">{s.title}</a></li>)}</ul></details>}
          </>}
        </DialogBody>
        <DialogFooter className="flex-wrap items-center gap-2">
          <span className="mr-auto text-xs text-muted-foreground" aria-live="polite">{count ? `${selected.length} χαρακτηριστικά · ${images.length} φωτογραφίες · ${softoneCount} πεδία SoftOne` : 'Καμία επιλογή για αποθήκευση'}</span>
          <Button variant="outline" disabled={!!busy} onClick={onClose}>Κλείσιμο</Button>
          <Button disabled={!!busy || !count || selected.some((a) => !a.name.trim() || !a.value.trim())} onClick={() => void save()}>{busy === 'save' ? 'Αποθήκευση…' : `Αποθήκευση επιλογών${count ? ` (${count})` : ''}`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
