'use client';

// Επιμέτρηση κάτοψης — ένα εργαλείο, μία δουλειά: πόσα τετραγωνικά έχει κάθε χώρος.
//   1. Ανεβάζεις φωτογραφία ή PDF (ή ανοίγεις αποθηκευμένη κάτοψη του πελάτη/έργου).
//   2. Κλίμακα: δύο κλικ σε γνωστή απόσταση και το μήκος της σε μέτρα.
//   3. Μαρκάρεις κάθε χώρο (πολύγωνο ή ορθογώνιο), του δίνεις όνομα — τα m² βγαίνουν μόνα τους.
//   4. Σημειώσεις-πινέζες όπου χρειάζεται, και PNG/CSV ή αποθήκευση στον φάκελο του πελάτη.
// ΔΕΝ κάνει αναγνώριση τοίχων, υλικών ή ανοιγμάτων: ό,τι χρειάζεται παραπάνω γράφεται στην προσφορά.
// Όλη η επεξεργασία γίνεται στον browser — τίποτα δεν φεύγει πριν πατηθεί «Αποθήκευση».
import * as React from 'react';
import { useDropzone } from 'react-dropzone';
import { toast } from 'sonner';
import { FiUploadCloud, FiLoader, FiMove, FiTrash2, FiDownload, FiSave, FiFileText, FiMapPin, FiEdit3, FiChevronLeft, FiChevronRight, FiSquare, FiCheck } from 'react-icons/fi';
import { Ruler, Spline } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { labelPoint, pointInPolygon, polygonArea, polygonPerimeter, toM2, type Pt } from '@/lib/floorplan/core';
import { isPdf, loadPlan, type LoadedPlan } from './load-plan';
import { PlanViewer, type EditPhase, type ViewerRoom, type ViewerTool } from './plan-viewer';
import { annotatedPng, download, fmtM, fmtM2, roomsCsv, roomsText, type ExportRoom } from './export';
import { planData, planPins, planRooms, scalePlanData, type PlanData, type PlanPin, type PlanRoom, type SavedRoom } from '@/lib/floorplan/saved';
import type { FloorPlanListRow } from '@/lib/floorplan/plans';

type Room = {
  id: string; name: string; color: string; polygon: Pt[]; areaPx: number; perimeterPx: number; manual: boolean;
  /** Τοίχοι παλιάς κάτοψης: το εργαλείο δεν τους δείχνει ούτε τους αλλάζει, αλλά δεν τους σβήνει κιόλας. */
  walls?: SavedRoom['walls'];
};
type Pin = { id: string; x: number; y: number; text: string; photoFileIds: string[] };

/** Τα εργαλεία του καμβά. Τέσσερα πράγματα: κοίτα, όρισε κλίμακα, μάρκαρε χώρο, σημείωσε. */
type Tool = 'pan' | 'calibrate' | 'polygon' | 'rect' | 'edit' | 'pin';
const TOOLS: { key: Tool; label: string; kbd: string; icon: React.ReactNode; hint: string }[] = [
  { key: 'pan', label: 'Μετακίνηση', kbd: 'V', icon: <FiMove className="size-4" />, hint: 'Σύρε το σχέδιο· ροδέλα για μεγέθυνση.' },
  { key: 'calibrate', label: 'Κλίμακα', kbd: 'K', icon: <Ruler className="size-4" />, hint: 'Δύο κλικ σε απόσταση που ξέρεις, και γράψε πόσα μέτρα είναι.' },
  { key: 'polygon', label: 'Χώρος', kbd: 'P', icon: <Spline className="size-4" />, hint: 'Κλικ σε κάθε γωνία του χώρου· διπλό κλικ ή Enter κλείνει.' },
  { key: 'rect', label: 'Ορθογώνιος χώρος', kbd: 'T', icon: <FiSquare className="size-4" />, hint: 'Δύο κλικ σε απέναντι γωνίες.' },
  { key: 'edit', label: 'Διόρθωση χώρου', kbd: 'E', icon: <FiEdit3 className="size-4" />, hint: 'Κλικ σε χώρο και σύρε τις γωνίες του.' },
  { key: 'pin', label: 'Σημείωση', kbd: 'N', icon: <FiMapPin className="size-4" />, hint: 'Πινέζα με κείμενο πάνω στο σχέδιο.' },
];
/** Τα εργαλεία που μαζεύουν σημεία πριν κλείσουν (Escape ακυρώνει το μισοτελειωμένο). */
const CHAINED: ReadonlySet<Tool> = new Set(['polygon', 'calibrate', 'rect']);

const PALETTE = ['#2F7FBF', '#C2622A', '#6B4EA8', '#1F6F4A', '#B03A5B', '#2A7F7F', '#8A6D1F', '#4A5C8A'];
const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
const nf1 = new Intl.NumberFormat('el-GR', { maximumFractionDigits: 1 });

export type FloorPlanOwner = { prjc: number } | { trdr: number } | { prospect: number };

export function FloorPlanDialog({ owner, projectLabel, open, onOpenChange, canSave = false, canOffer = false, onApply, initialPlanId = null }: {
  owner: FloorPlanOwner; projectLabel: string; open: boolean; onOpenChange: (o: boolean) => void;
  /** files.manage: «PNG στα αρχεία» ανεβάζει την εικόνα με τους χώρους στον φάκελο «Κατόψεις». */
  canSave?: boolean;
  /** projects.manage: αποθήκευση της χαρτογράφησης στον πελάτη/έργο. */
  canOffer?: boolean;
  /** Από τη φόρμα προσφοράς: «Μεταφορά στην προσφορά» επιστρέφει τους χώρους και τις σημειώσεις. */
  onApply?: (r: { floorPlanId: string; title: string; rooms: PlanRoom[]; pins: PlanPin[] }) => void;
  /** Χαρτογράφηση που ανοίγει κατευθείαν (η ήδη συνδεδεμένη με την προσφορά). */
  initialPlanId?: string | null;
}) {
  const ownerPath = 'prjc' in owner ? `projects/${owner.prjc}` : 'trdr' in owner ? `traders/${owner.trdr}` : `prospects/${owner.prospect}`;
  const apiBase = `/api/admin/${ownerPath}`;
  const filesUrl = `/api/admin/entity-files/${ownerPath}`;

  const [plan, setPlan] = React.useState<LoadedPlan | null>(null);
  const [file, setFile] = React.useState<File | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [savedPlans, setSavedPlans] = React.useState<FloorPlanListRow[] | null>(null);
  const [savedId, setSavedId] = React.useState<string | null>(null);
  const [planTitle, setPlanTitle] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const [tool, setTool] = React.useState<Tool>('calibrate');
  const [draft, setDraft] = React.useState<Pt[]>([]);
  const [rooms, setRooms] = React.useState<Room[]>([]);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [pins, setPins] = React.useState<Pin[]>([]);
  const [pinSel, setPinSel] = React.useState<string | null>(null);
  const [calib, setCalib] = React.useState<PlanData['calib']>(null);
  const [calibLine, setCalibLine] = React.useState<[Pt, Pt] | null>(null);
  const [meters, setMeters] = React.useState('');
  const [fitKey, setFitKey] = React.useState(0);
  const metersRef = React.useRef<HTMLInputElement>(null);
  const seq = React.useRef(0);
  const imageSavedFor = React.useRef<LoadedPlan | null>(null);

  const w = plan?.analysis.width ?? 0;
  const h = plan?.analysis.height ?? 0;
  const mPerPx = React.useMemo(() => {
    if (!calib) return null;
    const px = Math.hypot(calib.b.x - calib.a.x, calib.b.y - calib.a.y);
    return px > 0 ? calib.meters / px : null;
  }, [calib]);
  const areaM2 = React.useCallback((r: Room) => (mPerPx ? toM2(r.areaPx, mPerPx) : null), [mPerPx]);
  const total = React.useMemo(() => rooms.reduce((s, r) => s + (areaM2(r) ?? 0), 0), [rooms, areaM2]);
  const formatLength = React.useCallback((px: number) => (mPerPx ? fmtM(px * mPerPx) : `${Math.round(px)} px`), [mPerPx]);
  const scaleNote = mPerPx ? `Κλίμακα: ${fmtM(calib!.meters)} αναφοράς` : 'Χωρίς κλίμακα';

  const reset = () => {
    setDraft([]); setRooms([]); setSelected(null); setPins([]); setPinSel(null);
    setCalib(null); setCalibLine(null); setMeters(''); setTool('calibrate');
    setSavedId(null); setPlanTitle(''); seq.current = 0; imageSavedFor.current = null;
  };
  // Κλείσιμο: η επόμενη φορά ξεκινά καθαρή (το σχέδιο μένει μόνο όσο είναι ανοιχτό το παράθυρο).
  React.useEffect(() => { if (!open) { setPlan(null); setFile(null); setSavedPlans(null); reset(); } }, [open]);

  // Οι αποθηκευμένες χαρτογραφήσεις αυτού του πελάτη/έργου — στην αρχική οθόνη.
  React.useEffect(() => {
    if (!open || plan || savedPlans) return;
    let ignore = false;
    fetch(`${apiBase}/floorplans`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { plans: [] }))
      .then((d) => { if (!ignore) setSavedPlans(d.plans ?? []); })
      .catch(() => { if (!ignore) setSavedPlans([]); });
    return () => { ignore = true; };
  }, [open, plan, savedPlans, apiBase]);

  const openFile = async (f: File, page = 1) => {
    setLoading(true);
    try {
      const p = await loadPlan(f, page);
      reset();
      setFile(f); setPlan(p);
      setFitKey((k) => k + 1);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Το σχέδιο δεν άνοιξε.');
    } finally {
      setLoading(false);
    }
  };

  /** Αλλαγή σελίδας σε PDF: νέα εικόνα, η δουλειά της προηγούμενης σελίδας χάνεται. */
  const gotoPage = async (page: number) => {
    if (!plan || !file || page < 1 || page > plan.pages) return;
    if (rooms.length && !confirm(`Αλλαγή σε σελίδα ${page}; Οι ${rooms.length} χώροι αυτής της σελίδας θα χαθούν.`)) return;
    await openFile(file, page);
  };

  /** Ξανάνοιγμα αποθηκευμένης: σχέδιο, κλίμακα, χώροι και σημειώσεις, κλιμακωμένα στη νέα ανάλυση. */
  const restore = async (id: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/floorplans/${id}`, { cache: 'no-store' });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.message ?? 'Η χαρτογράφηση δεν άνοιξε.');
      const saved = planData.parse(body.plan.data);
      const img = await fetch(`/api/admin/floorplans/${id}/image?v=plan`);
      if (!img.ok) throw new Error('Η εικόνα της κάτοψης δεν βρέθηκε.');
      // Η αποθηκευμένη εικόνα εργασίας είναι πάντα PNG, ακόμη κι όταν το πρωτότυπο ήταν PDF.
      const f = new File([await img.blob()], `${body.plan.title}.png`, { type: 'image/png' });
      const p = await loadPlan(f, 1);
      const d = scalePlanData(saved, p.analysis.width, p.analysis.height);
      if (d.pxPerM != null) p.pxPerM = d.pxPerM;
      p.name = body.plan.source || p.name;
      reset();
      setFile(null); setPlan(p);
      setCalib(d.calib);
      setPins(d.pins);
      setRooms(d.rooms.map((r) => ({ id: r.id, name: r.name, color: r.color, polygon: r.polygon, areaPx: r.areaPx, perimeterPx: r.perimeterPx, manual: r.manual, walls: r.walls })));
      seq.current = d.rooms.length;
      setSavedId(id); setPlanTitle(body.plan.title); imageSavedFor.current = p;
      setTool(d.calib ? 'polygon' : 'calibrate');
      setFitKey((k) => k + 1);
      toast.success(`Άνοιξε η κάτοψη «${body.plan.title}» · ${d.rooms.length} χώροι.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Η χαρτογράφηση δεν άνοιξε.');
    } finally {
      setLoading(false);
    }
  };

  // Συνδεδεμένη χαρτογράφηση (από την προσφορά): ανοίγει κατευθείαν την πρώτη φορά.
  const restoredInitial = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!open || plan || loading || !initialPlanId || restoredInitial.current === initialPlanId) return;
    restoredInitial.current = initialPlanId;
    void restore(initialPlanId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, plan, loading, initialPlanId]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: (fs) => { if (fs[0]) void openFile(fs[0]); },
    accept: { 'image/*': ['.png', '.jpg', '.jpeg', '.webp'], 'application/pdf': ['.pdf'] },
    multiple: false, noClick: true, noKeyboard: true,
  });

  const addRoom = (polygon: Pt[], aPx: number, pPx: number, manual: boolean) => {
    const n = ++seq.current;
    const r: Room = { id: uid(), name: `Χώρος ${n}`, color: PALETTE[(n - 1) % PALETTE.length], polygon, areaPx: aPx, perimeterPx: pPx, manual };
    setRooms((rs) => [...rs, r]);
    setSelected(r.id);
    setTimeout(() => document.getElementById(`room-name-${r.id}`)?.focus(), 40);
  };

  const finish = () => {
    if (tool !== 'polygon' || draft.length < 3) { setDraft([]); return; }
    addRoom(draft, polygonArea(draft), polygonPerimeter(draft), true);
    setDraft([]);
  };

  const onPick = (p: Pt) => {
    if (tool === 'edit') { setSelected([...rooms].reverse().find((r) => pointInPolygon(p, r.polygon))?.id ?? null); return; }
    if (tool === 'pin') {
      const id = uid();
      setPins((ps) => [...ps, { id, x: p.x, y: p.y, text: '', photoFileIds: [] }]);
      setPinSel(id);
      setTimeout(() => document.getElementById(`pin-text-${id}`)?.focus(), 40);
      return;
    }
    if (tool === 'rect') {
      if (!draft.length) { setDraft([p]); return; }
      const a = draft[0];
      if (Math.abs(p.x - a.x) < 3 || Math.abs(p.y - a.y) < 3) { toast.error('Το ορθογώνιο είναι πολύ μικρό — κάνε κλικ στην απέναντι γωνία.'); return; }
      const poly = [a, { x: p.x, y: a.y }, p, { x: a.x, y: p.y }];
      addRoom(poly, polygonArea(poly), polygonPerimeter(poly), true);
      setDraft([]);
      return;
    }
    if (tool === 'calibrate') {
      if (!draft.length) { setDraft([p]); setCalibLine(null); return; }
      setCalibLine([draft[0], p]); setDraft([]);
      setTimeout(() => metersRef.current?.focus(), 30);
      return;
    }
    // Πολύγωνο: τα σημεία μαζεύονται ώσπου να κλείσει η αλυσίδα — με κλικ στο πρώτο σημείο,
    // με διπλό κλικ ή με Enter (και τα δύο καταλήγουν στο finish()).
    if (draft.length >= 3 && Math.hypot(p.x - draft[0].x, p.y - draft[0].y) < Math.max(w, h) * 0.012) { finish(); return; }
    setDraft((d) => [...d, p]);
  };

  const onEdit = (id: string, polygon: Pt[], _phase: EditPhase) => {
    setRooms((rs) => rs.map((r) => (r.id === id ? { ...r, polygon, areaPx: polygonArea(polygon), perimeterPx: polygonPerimeter(polygon), manual: true } : r)));
  };

  const applyCalib = () => {
    const v = Number(meters.replace(',', '.'));
    const line = calibLine ?? (calib ? [calib.a, calib.b] as [Pt, Pt] : null);
    if (!line || !(v > 0)) { toast.error('Σχεδίασε τη γραμμή και δώσε μήκος σε μέτρα.'); return; }
    if (Math.hypot(line[1].x - line[0].x, line[1].y - line[0].y) < 10) { toast.error('Η γραμμή είναι πολύ μικρή — διάλεξε μεγαλύτερη απόσταση για ακρίβεια.'); return; }
    setCalib({ a: line[0], b: line[1], meters: v });
    setCalibLine(null); setMeters('');
    setTool('polygon');
    toast.success('Η κλίμακα ορίστηκε — μάρκαρε τώρα τους χώρους.');
  };

  const changeTool = (t: Tool) => { setTool(t); setDraft([]); };

  // Συντομεύσεις πληκτρολογίου· Escape ακυρώνει ό,τι σχεδιάζεται.
  React.useEffect(() => {
    if (!open || !plan) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (e.key === 'Escape' && draft.length) { e.preventDefault(); setDraft([]); return; }
      if (e.key === 'Enter' && tool === 'polygon' && draft.length >= 3) { e.preventDefault(); finish(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = TOOLS.find((x) => x.kbd.toLowerCase() === e.key.toLowerCase());
      if (t) { e.preventDefault(); changeTool(t.key); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, plan, tool, draft]);

  const planDataNow = (): PlanData => planData.parse({
    v: 1, w, h, page: plan?.page ?? 1, pxPerM: plan?.pxPerM ?? null, calib,
    rooms: rooms.map((r) => ({ ...r, material: null, materialB: null })),
    pins,
  });

  const exportRooms = (): ExportRoom[] => rooms.map((r) => ({
    name: r.name, color: r.color, polygon: r.polygon,
    areaM2: areaM2(r), perimeterM: mPerPx ? r.perimeterPx * mPerPx : null, walls: null,
  }));

  const canvasPng = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('PNG export failed'))), 'image/png'));
  const makePng = async (title: string) => annotatedPng({ image: plan!.display, w, h, rooms: exportRooms(), dividers: [], title, scaleNote });

  /** Νέα ή ενημέρωση της κάτοψης στον φάκελο του πελάτη/έργου· επιστρέφει το id. */
  const savePlan = async (quiet = false): Promise<string | null> => {
    if (!plan || !canOffer || saving) return null;
    setSaving(true);
    try {
      const title = planTitle.trim() || `Κάτοψη ${projectLabel}`;
      const fd = new FormData();
      if (savedId) fd.append('id', savedId);
      fd.append('title', title);
      fd.append('source', `${plan.name}${plan.pages > 1 ? `, σελ. ${plan.page}` : ''}`);
      fd.append('data', JSON.stringify(planDataNow()));
      // Το σχέδιο ανεβαίνει μόνο την πρώτη φορά ή όταν άλλαξε κάτοψη.
      if (imageSavedFor.current !== plan) {
        fd.append('image', new File([await canvasPng(plan.display)], 'plan.png', { type: 'image/png' }));
        if (file) fd.append('original', file);
      }
      fd.append('annotated', new File([await makePng(title)], 'annotated.png', { type: 'image/png' }));
      const res = await fetch(`${apiBase}/floorplans`, { method: 'POST', body: fd });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.message ?? 'Η κάτοψη δεν αποθηκεύτηκε.');
      setSavedId(d.id); setPlanTitle(title); imageSavedFor.current = plan; setSavedPlans(null);
      if (!quiet) toast.success(d.created ? 'Η κάτοψη αποθηκεύτηκε.' : 'Η κάτοψη ενημερώθηκε.');
      return d.id as string;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Η κάτοψη δεν αποθηκεύτηκε.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  /** «Μεταφορά στην προσφορά»: αποθηκεύει πρώτα, ώστε η προσφορά να δείχνει σε κάτοψη που υπάρχει. */
  const apply = async () => {
    if (!onApply) return;
    if (!rooms.length) { toast.error('Μάρκαρε πρώτα τουλάχιστον έναν χώρο.'); return; }
    if (!mPerPx) { toast.error('Όρισε πρώτα την κλίμακα — χωρίς αυτήν δεν υπάρχουν τετραγωνικά.'); return; }
    const id = await savePlan(true);
    if (!id) return;
    const d = planDataNow();
    onApply({ floorPlanId: id, title: planTitle.trim() || `Κάτοψη ${projectLabel}`, rooms: planRooms(d), pins: planPins(d) });
    onOpenChange(false);
  };

  /** PNG με τους χώρους και τα m² στα αρχεία του πελάτη/έργου (φάκελος «Κατόψεις»). */
  const pngToFiles = async () => {
    if (!plan) return;
    setSaving(true);
    try {
      const title = planTitle.trim() || `Κάτοψη ${projectLabel}`;
      const blob = await makePng(title);
      const fd = new FormData();
      fd.append('file', new File([blob], `katopsi-${Date.now()}.png`, { type: 'image/png' }));
      fd.append('subfolder', 'Κατόψεις');
      fd.append('notes', `Επιμέτρηση κάτοψης · ${rooms.length} χώροι · σύνολο ${fmtM2(total)}`);
      const r = await fetch(filesUrl, { method: 'POST', body: fd });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.message ?? 'Το αρχείο δεν ανέβηκε.');
      toast.success('Το PNG μπήκε στα αρχεία, φάκελος «Κατόψεις».');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Το αρχείο δεν ανέβηκε.');
    } finally {
      setSaving(false);
    }
  };

  const viewerRooms: ViewerRoom[] = rooms.map((r) => ({
    id: r.id, color: r.color, polygon: r.polygon, label: r.name,
    sub: mPerPx ? fmtM2(areaM2(r)!) : `${Math.round(r.areaPx)} px²`,
    anchor: labelPoint(r.polygon),
  }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[92vh] max-h-[92vh] w-[98vw] max-w-[1500px] flex-col gap-0 overflow-hidden p-0 sm:max-w-[1500px]">
        <div className="flex items-center gap-3 border-b py-2.5 pr-11 pl-4">
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate text-(length:--fs-13) font-semibold">Επιμέτρηση κάτοψης</DialogTitle>
            <DialogDescription className="truncate text-(length:--fs-11) text-muted-foreground">{projectLabel}</DialogDescription>
          </div>
          {plan && (
            <Input value={planTitle} onChange={(e) => setPlanTitle(e.target.value)} placeholder={`Κάτοψη ${projectLabel}`}
              aria-label="Τίτλος κάτοψης" className="h-7 w-56 text-(length:--fs-12)" />
          )}
        </div>

        {!plan ? (
          <div className="flex-1 overflow-auto p-5" {...getRootProps()}>
            <input {...getInputProps()} />
            <label className={cn('flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-10 text-center transition-colors',
              isDragActive ? 'border-primary bg-primary/5' : 'border-muted-foreground/25 hover:border-muted-foreground/40')}>
              <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className="sr-only"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void openFile(f); }} />
              {loading ? <FiLoader className="size-7 animate-spin text-muted-foreground" /> : <FiUploadCloud className="size-7 text-muted-foreground" />}
              <span className="text-(length:--fs-13) font-medium">{loading ? 'Άνοιγμα σχεδίου…' : 'Σύρε την κάτοψη ή πάτησε για επιλογή'}</span>
              <span className="text-(length:--fs-11) text-muted-foreground">Φωτογραφία (PNG, JPG, WebP) ή PDF. Το σχέδιο μένει στον υπολογιστή σου μέχρι να το αποθηκεύσεις.</span>
            </label>

            {savedPlans && savedPlans.length > 0 && (
              <div className="mt-5">
                <p className="mb-2 text-(length:--fs-11) font-semibold tracking-wide text-muted-foreground uppercase">Αποθηκευμένες κατόψεις</p>
                <div className="divide-y rounded-lg border">
                  {savedPlans.map((p) => (
                    <button key={p.id} type="button" onClick={() => void restore(p.id)} disabled={loading}
                      className="flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left hover:bg-muted/50 disabled:opacity-60">
                      <FiFileText className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate text-(length:--fs-12) font-medium">{p.title}</span>
                      <span className="shrink-0 text-(length:--fs-11) tabular-nums text-muted-foreground">
                        {p.roomCount} {p.roomCount === 1 ? 'χώρος' : 'χώροι'} · {nf1.format(p.floorM2)} m²
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-[44px_minmax(0,1fr)_260px]">
            {/* Εργαλεία */}
            <TooltipProvider delayDuration={300}>
              <div className="flex flex-col items-center gap-1 border-r bg-muted/30 py-2">
                {TOOLS.map((t, i) => (
                  <React.Fragment key={t.key}>
                    {(i === 1 || i === 5) && <div className="my-1 h-px w-5 bg-border" />}
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button type="button" onClick={() => changeTool(t.key)} aria-label={t.label} aria-pressed={tool === t.key}
                          className={cn('grid size-8 cursor-pointer place-items-center rounded-md transition-colors',
                            tool === t.key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
                          {t.icon}
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="right" className="max-w-56">
                        <p className="font-medium">{t.label} <kbd className="ml-1 rounded bg-black/20 px-1">{t.kbd}</kbd></p>
                        <p className="text-muted-foreground">{t.hint}</p>
                      </TooltipContent>
                    </Tooltip>
                  </React.Fragment>
                ))}
              </div>
            </TooltipProvider>

            {/* Καμβάς */}
            <div className="relative min-w-0 bg-[#fdfdfc]">
              <PlanViewer
                image={plan.display} w={w} h={h}
                wallsOverlay={null} showWalls={false} wallThicknessPx={0}
                rooms={viewerRooms} selectedId={selected} dividers={[]}
                calibration={calibLine ?? (calib ? [calib.a, calib.b] : null)}
                pins={pins.map((p, i) => ({ id: p.id, x: p.x, y: p.y, n: i + 1, selected: p.id === pinSel, hasPhoto: p.photoFileIds.length > 0 }))}
                draft={draft} tool={tool as ViewerTool} formatLength={formatLength}
                onPick={onPick} onFinish={finish} onEdit={onEdit} fitKey={fitKey}
              />
              {plan.pages > 1 && (
                <div className="absolute right-3 bottom-3 flex items-center gap-1 rounded-md border bg-background/95 px-1.5 py-1 shadow-xs">
                  <Button size="icon" variant="ghost" className="size-6" onClick={() => void gotoPage(plan.page - 1)} disabled={plan.page <= 1} aria-label="Προηγούμενη σελίδα"><FiChevronLeft /></Button>
                  <span className="text-(length:--fs-11) tabular-nums">{plan.page} / {plan.pages}</span>
                  <Button size="icon" variant="ghost" className="size-6" onClick={() => void gotoPage(plan.page + 1)} disabled={plan.page >= plan.pages} aria-label="Επόμενη σελίδα"><FiChevronRight /></Button>
                </div>
              )}
            </div>

            {/* Πάνελ */}
            <div className="flex min-h-0 flex-col overflow-y-auto border-l px-3 py-3">
              <p className="mb-1.5 text-(length:--fs-11) font-semibold tracking-wide text-muted-foreground uppercase">Κλίμακα</p>
              {mPerPx && !calibLine ? (
                <div className="flex items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-(length:--fs-12) text-emerald-800">
                  <span className="flex items-center gap-1.5"><FiCheck className="size-3.5" /> {fmtM(calib!.meters)} · ορισμένη</span>
                  <button type="button" onClick={() => changeTool('calibrate')} className="cursor-pointer font-medium underline-offset-2 hover:underline">Αλλαγή</button>
                </div>
              ) : (
                <div className="rounded-md border bg-amber-50/60 p-2">
                  <p className="mb-1.5 text-(length:--fs-11) text-amber-900">
                    {calibLine ? 'Πόσα μέτρα είναι η γραμμή;' : 'Κάνε δύο κλικ σε απόσταση που ξέρεις (π.χ. αναγραφόμενη διάσταση).'}
                  </p>
                  <div className="flex gap-1.5">
                    <Input ref={metersRef} inputMode="decimal" value={meters} onChange={(e) => setMeters(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyCalib(); } }}
                      placeholder="μέτρα" aria-label="Πραγματικό μήκος σε μέτρα" className="h-7 text-(length:--fs-12)" />
                    <Button size="sm" className="h-7 shrink-0 px-2.5 text-(length:--fs-11)" onClick={applyCalib} disabled={!calibLine && !calib}>Εφαρμογή</Button>
                  </div>
                </div>
              )}

              <p className="mt-4 mb-1.5 text-(length:--fs-11) font-semibold tracking-wide text-muted-foreground uppercase">Χώροι · {rooms.length}</p>
              {rooms.length === 0 ? (
                <p className="text-(length:--fs-11) text-muted-foreground">Διάλεξε «Χώρος» και κάνε κλικ στις γωνίες, ή «Ορθογώνιος χώρος» για δύο κλικ.</p>
              ) : (
                <div className="flex flex-col gap-0.5">
                  {rooms.map((r) => (
                    <div key={r.id} onClick={() => setSelected(r.id)}
                      className={cn('grid grid-cols-[10px_minmax(0,1fr)_auto_18px] items-center gap-2 rounded-md px-1.5 py-1',
                        selected === r.id ? 'bg-muted ring-1 ring-border' : 'hover:bg-muted/50')}>
                      <span className="size-2.5 rounded-xs" style={{ background: r.color }} />
                      <input id={`room-name-${r.id}`} value={r.name} aria-label="Όνομα χώρου"
                        onChange={(e) => setRooms((rs) => rs.map((x) => (x.id === r.id ? { ...x, name: e.target.value } : x)))}
                        className="min-w-0 border-0 bg-transparent px-0 text-(length:--fs-12) outline-hidden focus:underline" />
                      <span className="text-(length:--fs-12) tabular-nums text-muted-foreground">{mPerPx ? nf1.format(areaM2(r)!) : '—'}</span>
                      <button type="button" aria-label={`Διαγραφή χώρου ${r.name}`}
                        onClick={(e) => { e.stopPropagation(); setRooms((rs) => rs.filter((x) => x.id !== r.id)); }}
                        className="cursor-pointer text-muted-foreground hover:text-destructive"><FiTrash2 className="size-3.5" /></button>
                    </div>
                  ))}
                  <div className="mt-2 flex items-center justify-between border-t pt-2 text-(length:--fs-12)">
                    <span>Σύνολο δαπέδου</span>
                    <b className="text-(length:--fs-13) tabular-nums">{mPerPx ? fmtM2(total) : '—'}</b>
                  </div>
                </div>
              )}

              {pins.length > 0 && (
                <>
                  <p className="mt-4 mb-1.5 text-(length:--fs-11) font-semibold tracking-wide text-muted-foreground uppercase">Σημειώσεις · {pins.length}</p>
                  <div className="flex flex-col gap-1">
                    {pins.map((p, i) => (
                      <div key={p.id} className="grid grid-cols-[16px_minmax(0,1fr)_18px] items-center gap-2">
                        <span className="grid size-4 place-items-center rounded-full bg-amber-600 text-[9px] font-bold text-white">{i + 1}</span>
                        <input id={`pin-text-${p.id}`} value={p.text} placeholder="τι προσέχουμε εδώ" aria-label={`Σημείωση ${i + 1}`}
                          onFocus={() => setPinSel(p.id)}
                          onChange={(e) => setPins((ps) => ps.map((x) => (x.id === p.id ? { ...x, text: e.target.value } : x)))}
                          className="min-w-0 border-0 bg-transparent px-0 text-(length:--fs-12) outline-hidden focus:underline" />
                        <button type="button" aria-label={`Διαγραφή σημείωσης ${i + 1}`}
                          onClick={() => setPins((ps) => ps.filter((x) => x.id !== p.id))}
                          className="cursor-pointer text-muted-foreground hover:text-destructive"><FiTrash2 className="size-3.5" /></button>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <div className="mt-auto flex flex-col gap-1.5 pt-4">
                {onApply && (
                  <Button size="sm" className="h-8 text-(length:--fs-12)" onClick={() => void apply()} disabled={saving}>
                    {saving ? <FiLoader className="animate-spin" /> : <FiCheck />} Μεταφορά στην προσφορά
                  </Button>
                )}
                {canOffer && !onApply && (
                  <Button size="sm" className="h-8 text-(length:--fs-12)" onClick={() => void savePlan()} disabled={saving}>
                    {saving ? <FiLoader className="animate-spin" /> : <FiSave />} Αποθήκευση
                  </Button>
                )}
                <div className="flex gap-1.5">
                  <Button size="sm" variant="outline" className="h-8 flex-1 text-(length:--fs-11)" disabled={!rooms.length}
                    onClick={() => void (async () => download(await makePng(planTitle.trim() || projectLabel), 'katopsi.png'))()}>
                    <FiDownload /> PNG
                  </Button>
                  <Button size="sm" variant="outline" className="h-8 flex-1 text-(length:--fs-11)" disabled={!rooms.length}
                    onClick={() => download(roomsCsv(exportRooms()), 'xoroi.csv')}>
                    CSV
                  </Button>
                  <Button size="sm" variant="outline" className="h-8 flex-1 text-(length:--fs-11)" disabled={!rooms.length}
                    onClick={() => { void navigator.clipboard.writeText(roomsText(exportRooms(), planTitle.trim() || projectLabel)); toast.success('Αντιγράφηκε.'); }}>
                    Αντιγρ.
                  </Button>
                </div>
                {canSave && (
                  <Button size="sm" variant="outline" className="h-8 text-(length:--fs-11)" onClick={() => void pngToFiles()} disabled={saving || !rooms.length}>
                    PNG στα αρχεία του πελάτη
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
