import { NAME_CASE_OPTIONS } from '@/lib/item-naming';
import { DEFAULT_CONVERSION_MAP } from '@/lib/ocr/delivery-note-match';
import { prisma } from '@/lib/db';

// Setting categories used in admin UI.
export const SETTING_CATEGORIES = [
  { id: 'setup', label: 'Αρχικοποίηση εφαρμογής' },
  { id: 'company', label: 'Στοιχεία εταιρίας' },
  { id: 'i18n', label: 'Γλώσσες εφαρμογής' },
  { id: 'integrations', label: 'Διασυνδέσεις' },
  { id: 'payments', label: 'Πληρωμές / Viva' },
  { id: 'email', label: 'Email (Mailgun)' },
  { id: 'storage', label: 'BunnyCDN Storage' },
  { id: 'ai', label: 'AI / DeepSeek' },
  { id: 'backups', label: 'Database Backups' },
  { id: 'general', label: 'Γενικές ρυθμίσεις' },
] as const;

// Catalog of all known settings — used to seed defaults and render forms.
export interface SettingDef {
  key: string;
  category: typeof SETTING_CATEGORIES[number]['id'];
  label: string;
  description?: string;
  type: 'text' | 'password' | 'url' | 'email' | 'number' | 'boolean' | 'textarea' | 'locale' | 'locales-multi' | 'media' | 'select';
  /** Για `select`: οι επιλογές. */
  options?: { value: string; label: string }[];
  isSecret?: boolean;
  defaultValue?: string | number | boolean | string[];
}

export const SETTING_CATALOG: SettingDef[] = [
  // Αρχικοποίηση εφαρμογής — αποφάσεις που παίρνονται μία φορά, στο στήσιμο (βλ. lib/item-naming.ts)
  {
    key: 'setup.itemNameCase',
    category: 'setup',
    label: 'Ονόματα νέων ειδών & υπηρεσιών',
    description: 'Πώς γράφεται η περιγραφή (NAME) όταν δημιουργείται είδος ή υπηρεσία στη SoftOne. Κεφαλαία: χωρίς τόνους. Πεζά: με τόνους — όσους λείπουν (κείμενο από ΚΕΦΑΛΑΙΑ) τους βάζει το AI, και γίνεται δεκτό μόνο αν άλλαξαν αποκλειστικά τόνοι. Δεν αλλάζει τα υπάρχοντα είδη.',
    type: 'select',
    options: NAME_CASE_OPTIONS,
    defaultValue: 'asis',
  },
  {
    key: 'setup.itemAutoTranslate',
    category: 'setup',
    label: 'Αυτόματη μετάφραση ξένων περιγραφών',
    description: 'Περιγραφή είδους/υπηρεσίας σε άλλη γλώσσα μεταφράζεται στα Ελληνικά (NAME) και η αρχική αποθηκεύεται στην «Περιγραφή 2» (NAME1). Στη φόρμα φαίνεται πριν τη δημιουργία, με «Επαναφορά».',
    type: 'boolean',
    defaultValue: false,
  },
  // Εγκρίσεις καταχώρισης (lib/ocr/approvals.ts) — ΑΝΕΝΕΡΓΕΣ μέχρι να τις ανοίξει κάποιος.
  {
    key: 'approvals.enabled',
    category: 'setup',
    label: 'Εγκρίσεις καταχώρισης',
    description: 'Όταν είναι ενεργό, παραστατικά πάνω από τα όρια παρακάτω χρειάζονται έγκριση πριν καταχωριστούν στη SoftOne (και η αυτόματη καταχώριση από πρότυπα σταματά). Αλλαγή ποσού, εκδότη ή γραμμών μετά την έγκριση ζητά νέα έγκριση.',
    type: 'boolean',
    defaultValue: false,
  },
  {
    key: 'approvals.level1Amount',
    category: 'setup',
    label: 'Έγκριση επιπέδου 1 — από σύνολο (€)',
    description: 'Παραστατικό με γενικό σύνολο από αυτό το ποσό και πάνω θέλει μία έγκριση από ρόλο της λίστας «Εγκρίνουν επίπεδο 1». 0 = ποτέ.',
    type: 'number',
    defaultValue: 1000,
  },
  {
    key: 'approvals.level1Roles',
    category: 'setup',
    label: 'Εγκρίνουν επίπεδο 1 (ρόλοι)',
    description: 'Κωδικοί ρόλων χωρισμένοι με κόμμα: SUPER_ADMIN, ADMIN, EMPLOYEE, COLLABORATOR. Ο SUPER_ADMIN εγκρίνει πάντα.',
    type: 'text',
    defaultValue: 'ADMIN',
  },
  {
    key: 'approvals.level2Amount',
    category: 'setup',
    label: 'Έγκριση επιπέδου 2 — από σύνολο (€)',
    description: 'Από αυτό το ποσό και πάνω χρειάζεται ΚΑΙ δεύτερη έγκριση, από ΑΛΛΟΝ χρήστη (τέσσερα μάτια), ρόλου της λίστας «Εγκρίνουν επίπεδο 2». 0 = ποτέ.',
    type: 'number',
    defaultValue: 10000,
  },
  {
    key: 'approvals.level2Roles',
    category: 'setup',
    label: 'Εγκρίνουν επίπεδο 2 (ρόλοι)',
    description: 'Κωδικοί ρόλων χωρισμένοι με κόμμα. Ο SUPER_ADMIN εγκρίνει πάντα.',
    type: 'text',
    defaultValue: 'SUPER_ADMIN',
  },
  {
    key: 'approvals.whenWarnings',
    category: 'setup',
    label: 'Έγκριση και όταν υπάρχουν παρατηρήσεις',
    description: 'Παραστατικό με παρατηρήσεις (π.χ. παρακράτηση με άγνωστο ποσοστό, λογαριασμός με άλλον ΦΠΑ) θέλει έγκριση επιπέδου 1 ακόμη και κάτω από το όριο ποσού.',
    type: 'boolean',
    defaultValue: false,
  },
  {
    key: 'setup.deliveryNoteConversion',
    category: 'setup',
    label: 'Μετασχηματισμός δελτίων αποστολής / παραγγελιών',
    description: 'Σε ποια σειρά τιμολογίου μετασχηματίζεται κάθε σειρά δελτίου αποστολής ή παραγγελίας σε προμηθευτή, ως «πηγή=τιμολόγιο» χωρισμένα με κόμμα (π.χ. 2041=2061, 2043=3261, 2021=2061). Το τιμολόγιο ΔΕΝ ξαναπερνά ποσότητα: τη μετέφερε ήδη το δελτίο — γι’ αυτό στόχος είναι «Τιμολόγιο Αγοράς», όχι «ΔΑ-Τιμολόγιο».',
    type: 'text',
    defaultValue: DEFAULT_CONVERSION_MAP,
  },

  // i18n — application-wide language config
  {
    key: 'i18n.defaultLocale',
    category: 'i18n',
    label: 'Προεπιλεγμένη γλώσσα',
    description: 'Η κύρια γλώσσα της εφαρμογής. Όλα τα κείμενα γράφονται σε αυτή τη γλώσσα.',
    type: 'locale',
    defaultValue: 'el',
  },
  {
    key: 'i18n.enabledLocales',
    category: 'i18n',
    label: 'Διαθέσιμες γλώσσες',
    description: 'Επιπλέον γλώσσες στις οποίες θα μεταφράζονται τα κείμενα μέσω DeepSeek.',
    type: 'locales-multi',
    defaultValue: ['el', 'en'],
  },
  {
    key: 'i18n.autoTranslate',
    category: 'i18n',
    label: 'Αυτόματη μετάφραση νέων κειμένων',
    description: 'Όταν ενεργοποιείται, νέα κείμενα μεταφράζονται αυτόματα στις διαθέσιμες γλώσσες.',
    type: 'boolean',
    defaultValue: true,
  },

  // Company
  { key: 'company.name',         category: 'company', label: 'Επωνυμία εταιρίας',  type: 'text', defaultValue: 'DGEspa' },
  { key: 'company.legalName',    category: 'company', label: 'Νομική επωνυμία',    type: 'text' },
  { key: 'company.vat',          category: 'company', label: 'ΑΦΜ',                type: 'text' },
  { key: 'company.address',      category: 'company', label: 'Διεύθυνση',          type: 'text' },
  { key: 'company.phone',        category: 'company', label: 'Τηλέφωνο',           type: 'text' },
  { key: 'company.email',        category: 'company', label: 'Email επικοινωνίας', type: 'email' },
  { key: 'company.logoUrl',      category: 'company', label: 'Logo',               type: 'media' },
  { key: 'company.taxOffice',    category: 'company', label: 'ΔΟΥ',                type: 'text', description: 'Εμφανίζεται στο υποσέλιδο των email και στην κατάσταση λογαριασμού (PDF).' },
  { key: 'company.bankAccounts', category: 'company', label: 'Τραπεζικοί λογαριασμοί (πληρωμές πελατών)', type: 'text', description: 'Για την κατάσταση λογαριασμού πελάτη (email + PDF). Ένας ανά «;», μορφή «Τράπεζα: IBAN», π.χ. «Alpha Bank: GR12 0140 …; Eurobank: GR34 0260 …». Κενό = χωρίς στοιχεία πληρωμής.' },
  { key: 'company.capabilities', category: 'company', label: 'Τι αναλαμβάνουμε / τι όχι (βοηθός AI προσφορών)', type: 'textarea', description: 'Το διαβάζει ο AI βοηθός του portal όταν ο πελάτης ζητά προσφορά: τι κάνουμε, τι ΔΕΝ κάνουμε, περιοχές, ελάχιστα, ό,τι πρέπει να ξέρει. Κενό = η προεπιλεγμένη περιγραφή.' },
  { key: 'orders.notifyEmail',   category: 'company', label: 'Email για αιτήματα παραγγελίας (B2B)', type: 'text', description: 'Πού πηγαίνει το email για κάθε νέο αίτημα παραγγελίας από την πύλη. Κενό = το email επικοινωνίας· «off» = καμία αποστολή.' },
  { key: 'leads.notifyEmail',    category: 'company', label: 'Email για ραντεβού & newsletter (website)', type: 'text', description: 'Πού πηγαίνει η ειδοποίηση για κάθε νέο ραντεβού στο atelier και κάθε επιβεβαιωμένη εγγραφή στο newsletter. Κενό = το email επικοινωνίας· «off» = καμία ειδοποίηση προσωπικού (τα email προς τον επισκέπτη στέλνονται κανονικά).' },

  // Email
  { key: 'email.mailgunApiKey',     category: 'email', label: 'Mailgun API Key',     type: 'password', isSecret: true },
  { key: 'email.mailgunEndpoint',   category: 'email', label: 'Mailgun Endpoint',    type: 'url',      defaultValue: 'https://api.eu.mailgun.net/v3/dgsmart.gr' },
  { key: 'email.fromAddress',       category: 'email', label: 'From address',        type: 'email',    defaultValue: 'connect@dgsmart.gr' },

  // BunnyCDN
  { key: 'storage.bunnyZone',       category: 'storage', label: 'Storage Zone',        type: 'text' },
  { key: 'storage.bunnyAccessKey',  category: 'storage', label: 'Access Key',          type: 'password', isSecret: true },
  { key: 'storage.bunnyS3Endpoint', category: 'storage', label: 'S3 Endpoint',         type: 'url',      defaultValue: 'https://de-s3.storage.bunnycdn.com' },
  { key: 'storage.bunnyS3SecretKey',category: 'storage', label: 'S3 Secret Key',       type: 'password', isSecret: true },
  { key: 'storage.cdnHost',         category: 'storage', label: 'CDN Host',            type: 'text',     defaultValue: 'espa-stamos.b-cdn.net' },

  // AI
  { key: 'ai.deepseekApiKey', category: 'ai', label: 'DeepSeek API Key', type: 'password', isSecret: true },
  { key: 'ai.deepseekUrl',    category: 'ai', label: 'DeepSeek API URL', type: 'url',      defaultValue: 'https://api.deepseek.com/v1/chat/completions' },
  { key: 'ai.deepseekTextModel', category: 'ai', label: 'DeepSeek text model (digital PDF / text OCR)', type: 'text', defaultValue: 'deepseek-chat' },
  { key: 'ai.openrouterApiKey', category: 'ai', label: 'OpenRouter API Key (vision OCR)', type: 'password', isSecret: true, description: 'ΠΡΩΤΟΣ πάροχος ανάγνωσης όταν υπάρχει (εδώ ή ως OPENROUTER_API_KEY στο .env) — ίδια μοντέλα Gemini (google/…). Αν τελειώσουν τα credits ή αρνηθεί, η ανάγνωση συνεχίζει αυτόματα στο Google Gemini (κλειδί παρακάτω).' },
  { key: 'ai.visionApiKey',   category: 'ai', label: 'Google Gemini API Key (εφεδρεία / δωρεάν)', type: 'password', isSecret: true, description: 'Κλειδί Google AI Studio (δωρεάν όριο). Χρησιμοποιείται όταν το OpenRouter δεν έχει credits ή αρνηθεί — ή ως μόνος πάροχος αν δεν υπάρχει κλειδί OpenRouter. Αν κενό, διαβάζεται από GEMINI_API_KEY στο .env.' },
  { key: 'ai.visionUrl',      category: 'ai', label: 'Vision OCR endpoint',     type: 'url',  description: 'Κενό = αυτόματα: πρώτα OpenRouter, εφεδρεία Google Gemini.' },
  { key: 'ai.visionModel',    category: 'ai', label: 'Vision OCR model',        type: 'text', defaultValue: 'gemini-3.8-flash', description: 'Σκέτο όνομα (gemini-3.8-flash)· στο OpenRouter γίνεται αυτόματα google/gemini-3.8-flash. Πρέπει να υπάρχει ΚΑΙ στους δύο παρόχους — το OpenRouter αποσύρει μοντέλα (το gemini-2.5-flash δίνει πλέον 404).' },
  { key: 'ai.floorPlanModel', category: 'ai', label: 'Κάτοψη — μοντέλο αναγνώρισης χώρων', type: 'text', defaultValue: 'anthropic/claude-sonnet-5.5', description: 'Vision μοντέλο για την «Αναγνώριση χώρων με AI» στη διαστασιολόγηση κάτοψης (ονόματα, θέσεις, διαστάσεις, κλίμακα). Ίδιοι πάροχοι/κλειδιά με το vision OCR (μέσω OpenRouter)· πλήρες όνομα (π.χ. anthropic/claude-sonnet-5.5) ή σκέτο Gemini (gemini-3.8-flash). Στην εφεδρεία Google χρησιμοποιείται Gemini.' },
  {
    key: 'ocr.useIssuerExample',
    category: 'ai',
    label: 'Παράδειγμα από τον ίδιο εκδότη (few-shot)',
    description:
      'Όταν είναι ενεργό, κάθε επανεκτέλεση ανάγνωσης παίρνει ως οδηγό ένα προηγούμενο '
      + 'ΕΠΙΒΕΒΑΙΩΜΕΝΟ έγγραφο του ίδιου ΑΦΜ εκδότη (μόνο θέσεις πεδίων, ποτέ τιμές). '
      + 'Δεν προσθέτει κλήση στο μοντέλο — μόνο λίγα tokens στο prompt.',
    type: 'boolean',
    defaultValue: true,
  },
  { key: 'ai.assistantModel', category: 'ai', label: 'Air Jordan — μοντέλο συνομιλίας (OpenRouter)', type: 'text', defaultValue: 'openrouter/auto', description: 'openrouter/auto = το OpenRouter διαλέγει το κατάλληλο μοντέλο για κάθε ερώτημα. Ή συγκεκριμένο, π.χ. google/gemini-3.8-flash. Κλειδί: το OpenRouter API Key παραπάνω.' },
  { key: 'ai.assistantFallbackModel', category: 'ai', label: 'Air Jordan — εφεδρικό μοντέλο', type: 'text', defaultValue: 'google/gemini-3.8-flash', description: 'Αν το κύριο αποτύχει ή δεν υποστηρίζει εργαλεία. Πρέπει να υποστηρίζει tool calling.' },
  { key: 'ai.webSearchModel', category: 'ai', label: 'Αναζήτηση χαρακτηριστικών στο web — μοντέλο (OpenRouter)', type: 'text', defaultValue: 'google/gemini-3.8-flash', description: 'Χρησιμοποιείται από τα Είδη → «Χαρακτηριστικά & φωτογραφίες web» (με web plugin του OpenRouter). Αν το OpenRouter αποσύρει το μοντέλο, η αναζήτηση βγάζει σφάλμα 404 — βάλε εδώ ένα τρέχον μοντέλο από το openrouter.ai/models.' },
  { key: 'ai.assistantEmbeddingModel', category: 'ai', label: 'Air Jordan — μοντέλο embeddings (pgvector)', type: 'text', defaultValue: 'openai/text-embedding-3-small', description: '1536 διαστάσεις. Αλλαγή μοντέλου απαιτεί «Επανευρετηρίαση» της μνήμης.' },
  { key: 'ai.assistantSttModel', category: 'ai', label: 'Air Jordan — μοντέλο φωνής (μεταγραφή)', type: 'text', defaultValue: 'google/gemini-3.8-flash', description: 'Μεταγραφή ελληνικής ομιλίας με αγγλικούς όρους. Πρέπει να δέχεται ήχο (input_audio) — τα «lite» μοντέλα δίνουν άχρηστη μεταγραφή. Αν αποτύχει, ο browser χρησιμοποιεί την ενσωματωμένη αναγνώριση (el-GR).' },
  { key: 'ai.usdToEur',       category: 'ai', label: 'Ισοτιμία USD→EUR (fallback)', description: 'Εφεδρική ισοτιμία δολαρίου→ευρώ για την οθόνη κόστους AI. Κανονικά οι ισοτιμίες λαμβάνονται ζωντανά από το Frankfurter (ΕΚΤ), ανά ημέρα· αυτή χρησιμοποιείται μόνο αν το API δεν είναι διαθέσιμο.', type: 'number', defaultValue: 0.92 },

  // Integrations — SoftOne ERP Web Services (two-step login → authenticate)
  { key: 'integrations.softoneSerial',  category: 'integrations', label: 'SoftOne Subdomain', description: 'Το subdomain πριν το .oncloud.gr (π.χ. kolleris). Από αυτό προκύπτει το endpoint https://<subdomain>.oncloud.gr/s1services.', type: 'text' },
  { key: 'integrations.softoneAppId',   category: 'integrations', label: 'SoftOne App ID', description: 'Το AppID (≥1000) που έχει οριστεί στο SoftOne → Web & Mobile → Web Services.', type: 'text' },
  { key: 'integrations.softoneUser',    category: 'integrations', label: 'SoftOne Username', description: 'Web Account username.', type: 'text' },
  { key: 'integrations.softonePass',    category: 'integrations', label: 'SoftOne Password', type: 'password', isSecret: true },
  { key: 'integrations.softoneCompany', category: 'integrations', label: 'SoftOne Company',  description: 'Κωδικός εταιρίας για το authenticate (π.χ. 1001). Αν κενό, το Test εμφανίζει τις διαθέσιμες εταιρίες.', type: 'text' },
  { key: 'integrations.softoneBranch',  category: 'integrations', label: 'SoftOne Branch',   description: 'Κωδικός υποκαταστήματος (π.χ. 1000 = Έδρα).', type: 'text' },
  { key: 'integrations.softoneModule',  category: 'integrations', label: 'SoftOne Module',   description: 'Κωδικός module (π.χ. 0 = Εμπορικό).', type: 'text', defaultValue: '0' },
  { key: 'integrations.softoneRefid',   category: 'integrations', label: 'SoftOne RefID',    description: 'Κωδικός χρήστη/δικαιωμάτων (refid) για το authenticate.', type: 'text' },
  { key: 'integrations.taxidApiKey',    category: 'integrations', label: 'TaxID API Key (προαιρετικό — εφεδρεία για ΗΒ)', description: 'Ο έλεγχος ξένων ΑΦΜ γίνεται πλέον ΔΩΡΕΑΝ απευθείας στις επίσημες αρχές (VIES για ΕΕ, Brønnøysund για Νορβηγία, UID για Ελβετία, HMRC για ΗΒ). Το κλειδί taxid.dev («vat_…») χρησιμοποιείται ΜΟΝΟ για ΑΦΜ Ηνωμένου Βασιλείου όσο δεν έχουν συμπληρωθεί τα στοιχεία HMRC.', type: 'password', isSecret: true },
  { key: 'integrations.hmrcClientId',     category: 'integrations', label: 'HMRC Client ID (έλεγχος ΑΦΜ ΗΒ)', description: 'Από το HMRC Developer Hub: εφαρμογή εγγεγραμμένη στο API «Check a UK VAT number» v2. Δωρεάν· η έγκριση παίρνει ~2 εβδομάδες (πρώτα δοκιμές στο sandbox). Αν κενό, διαβάζεται από HMRC_CLIENT_ID στο .env.', type: 'text' },
  { key: 'integrations.hmrcClientSecret', category: 'integrations', label: 'HMRC Client Secret', description: 'Το secret της ίδιας εφαρμογής HMRC. Αν κενό, διαβάζεται από HMRC_CLIENT_SECRET στο .env.', type: 'password', isSecret: true },
  { key: 'integrations.hmrcEnv',          category: 'integrations', label: 'HMRC περιβάλλον', description: 'Παραγωγή, ή sandbox για δοκιμές με τους δοκιμαστικούς αριθμούς του HMRC.', type: 'select', options: [{ value: 'production', label: 'Παραγωγή' }, { value: 'sandbox', label: 'Sandbox (δοκιμές)' }], defaultValue: 'production' },
  { key: 'integrations.hmrcRequesterVrn', category: 'integrations', label: 'Δικός μας ΑΦΜ ΗΒ (προαιρετικό)', description: 'Μόνο αν η εταιρία έχει ΑΦΜ στο Ηνωμένο Βασίλειο: τότε το HMRC δίνει αριθμό ελέγχου (αποδεικτικό). Αλλιώς ο έλεγχος γίνεται κανονικά, χωρίς αριθμό.', type: 'text' },
  { key: 'integrations.gemiApiKey',     category: 'integrations', label: 'ΓΕΜΗ API Key', description: 'API Key για το Γενικό Εμπορικό Μητρώο (Μητρώο Επιχειρήσεων).', type: 'password', isSecret: true },
  // Διακόπτης ασφαλείας: όσο είναι κλειστός, ΚΑΜΙΑ εγγραφή παραστατικού δεν φεύγει προς το SoftOne.
  // Διακόπτης ασφαλείας: όσο είναι κλειστός, τα leads του website (ραντεβού, newsletter) ΔΕΝ γράφονται στο SoftOne.
  { key: 'appointments.softoneEnabled', category: 'integrations', label: 'Ραντεβού στο SoftOne (CRM «Ραντεβού»)', description: 'Κάθε επιβεβαιωμένο ραντεβού με υπεύθυνο συνδεδεμένο με χρήστη SoftOne γράφεται στο SoftOne ως «Ραντεβού» (SOSOURCE 2052· σειρά 1001 στην εταιρία ή 1002 στον πελάτη), με τον χρήστη ως χειριστή, τον πελάτη και την επαφή. Μεταφορά → αλλάζει η ώρα· ακύρωση → «ΑΚΥΡΩΘΗΚΕ» στο θέμα. Όσο είναι κλειστό, τίποτα δεν γράφεται.', type: 'boolean', defaultValue: false },
  { key: 'leads.softoneEnabled',        category: 'integrations', label: 'Leads του website στο SoftOne', description: 'Κάθε ραντεβού και κάθε επιβεβαιωμένη εγγραφή newsletter δημιουργεί υποψήφιο πελάτη (CUSTOMER με «Υποψήφιος») στο SoftOne — ή συνδέεται με υπάρχοντα πελάτη με το ίδιο email. Όσο είναι κλειστό, τα leads μένουν μόνο στην εφαρμογή.', type: 'boolean', defaultValue: false },
  { key: 'softone.postingEnabled',      category: 'integrations', label: 'Καταχώριση παραστατικών στο SoftOne', description: 'Όσο είναι κλειστό, η καταχώριση κάνει μόνο προεπισκόπηση (dry-run).', type: 'boolean', defaultValue: false },
  // Μάσκα κωδικού συναλλασσομένου ανά τύπο: χρησιμοποιείται ΜΟΝΟ όταν δεν υπάρχει
  // ούτε ένας κωδικός αυτού του τύπου στο SoftOne ώστε να συμπεραθεί το σχήμα.
  // Κενό = καμία πρόταση· η εφαρμογή δεν εφευρίσκει ποτέ αρίθμηση από μόνη της.
  { key: 'softone.traderCodeMask.supplier', category: 'integrations', label: 'Μάσκα κωδικού προμηθευτή', description: 'Ο ΠΡΩΤΟΣ κωδικός προμηθευτή (π.χ. 0001). Χρησιμοποιείται μόνο όταν δεν υπάρχει κανένας προμηθευτής στο SoftOne για να συμπεραθεί το σχήμα. Κενό = καμία πρόταση.', type: 'text', defaultValue: '' },
  { key: 'softone.traderCodeMask.creditor', category: 'integrations', label: 'Μάσκα κωδικού πιστωτή',   description: 'Ο ΠΡΩΤΟΣ κωδικός πιστωτή (π.χ. 53-00001). Χρησιμοποιείται μόνο όταν δεν υπάρχει κανένας πιστωτής στο SoftOne για να συμπεραθεί το σχήμα. Κενό = καμία πρόταση.', type: 'text', defaultValue: '' },
  { key: 'softone.traderCodeMask.debtor',   category: 'integrations', label: 'Μάσκα κωδικού χρεώστη',   description: 'Ο ΠΡΩΤΟΣ κωδικός χρεώστη. Χρησιμοποιείται μόνο όταν δεν υπάρχει κανένας χρεώστης στο SoftOne για να συμπεραθεί το σχήμα. Κενό = καμία πρόταση.', type: 'text', defaultValue: '' },
  { key: 'softone.traderCodeMask.customer', category: 'integrations', label: 'Μάσκα κωδικού πελάτη',    description: 'Ο ΠΡΩΤΟΣ κωδικός πελάτη. Χρησιμοποιείται μόνο όταν δεν υπάρχει κανένας πελάτης στο SoftOne για να συμπεραθεί το σχήμα. Κενό = καμία πρόταση.', type: 'text', defaultValue: '' },
  // Ίδια ακριβώς λογική για τα μητρώα ειδών: πρόταση από το σχήμα των υπαρχόντων κωδικών και,
  // μόνο για ΑΔΕΙΟ μητρώο, από τη μάσκα. Κενό = κανένας προτεινόμενος κωδικός (το πεδίο μένει
  // κενό με εξήγηση) — η εφαρμογή δεν φτιάχνει ποτέ κωδικό από την περιγραφή της γραμμής.
  { key: 'softone.itemCodeMask.product',  category: 'integrations', label: 'Μάσκα κωδικού είδους',        description: 'Ο ΠΡΩΤΟΣ κωδικός είδους (MTRL SODTYPE 51). Χρησιμοποιείται μόνο όταν δεν υπάρχει κανένα είδος στο SoftOne για να συμπεραθεί το σχήμα. Κενό = καμία πρόταση.', type: 'text', defaultValue: '' },
  { key: 'softone.itemCodeMask.service',  category: 'integrations', label: 'Μάσκα κωδικού υπηρεσίας',     description: 'Ο ΠΡΩΤΟΣ κωδικός υπηρεσίας (MTRL SODTYPE 52). Χρησιμοποιείται μόνο όταν δεν υπάρχει καμία υπηρεσία στο SoftOne για να συμπεραθεί το σχήμα. Κενό = καμία πρόταση.', type: 'text', defaultValue: '' },
  { key: 'softone.itemCodeMask.expense',  category: 'integrations', label: 'Μάσκα κωδικού εξόδου',        description: 'Ο ΠΡΩΤΟΣ κωδικός εξόδου (EXPN). Χρησιμοποιείται μόνο όταν δεν υπάρχει κανένα έξοδο στο SoftOne για να συμπεραθεί το σχήμα. Κενό = καμία πρόταση.', type: 'text', defaultValue: '' },
  { key: 'softone.itemCodeMask.lineitem', category: 'integrations', label: 'Μάσκα κωδικού χρεοπίστωσης',  description: 'Ο ΠΡΩΤΟΣ κωδικός χρεοπίστωσης (MTRL SODTYPE 53). Οι χρεοπιστώσεις δημιουργούνται μόνο μέσα στο SoftOne — η μάσκα υπάρχει για πληρότητα. Κενό = καμία πρόταση.', type: 'text', defaultValue: '' },

  // Πληρωμές / Viva (Smart Checkout) — αίτημα πληρωμής όταν εγκρίνεται κράτηση σε κοινό container.
  // Demo και production έχουν ΔΙΑΦΟΡΕΤΙΚΑ στοιχεία (demo.vivapayments.com vs www.vivapayments.com).
  { key: 'viva.enabled',        category: 'payments', label: 'Αιτήματα πληρωμής Viva', description: 'Με την έγκριση κάθε κράτησης σε κοινό container, ο πελάτης/συνεργάτης λαμβάνει email με προσωπικό σύνδεσμο πληρωμής (κάρτες, Apple/Google Pay, IRIS κ.ά.). Όσο είναι κλειστό, δεν δημιουργείται κανένα αίτημα.', type: 'boolean', defaultValue: false },
  { key: 'viva.environment',    category: 'payments', label: 'Περιβάλλον Viva', description: 'Demo για δοκιμές (καμία πραγματική χρέωση) ή Παραγωγή. Αλλάζοντάς το, βάλε και τα στοιχεία του αντίστοιχου λογαριασμού.', type: 'select', options: [{ value: 'demo', label: 'Demo (δοκιμές)' }, { value: 'production', label: 'Παραγωγή' }], defaultValue: 'demo' },
  { key: 'viva.merchantId',     category: 'payments', label: 'Merchant ID', description: 'Viva → Settings → API Access. Μαζί με το API key: επιστροφές χρημάτων, ακύρωση order, κλειδί webhook.', type: 'text' },
  { key: 'viva.apiKey',         category: 'payments', label: 'API key', type: 'password', isSecret: true },
  { key: 'viva.clientId',       category: 'payments', label: 'Client ID (Smart Checkout)', description: 'Viva → Settings → API Access → Smart Checkout Credentials (OAuth2 client credentials).', type: 'text' },
  { key: 'viva.clientSecret',   category: 'payments', label: 'Client secret (Smart Checkout)', type: 'password', isSecret: true },
  { key: 'viva.sourceCode',     category: 'payments', label: 'Source code (πηγή πληρωμής)', description: 'Ο 4ψήφιος κωδικός της πηγής «Online» (Viva → Sales → Online Payments → Websites/Apps). Στην πηγή ορίζονται οι μέθοδοι πληρωμής και τα URL επιστροφής παρακάτω.', type: 'text' },
  { key: 'viva.webhookKey',     category: 'payments', label: 'Κλειδί επαλήθευσης webhook', description: 'Προαιρετικό: κενό = λαμβάνεται αυτόματα από το Viva με Merchant ID + API key, όταν πατηθεί «Verify» στο webhook.', type: 'password', isSecret: true },
  { key: 'viva.vatRate',        category: 'payments', label: 'ΦΠΑ % στο ποσό', description: 'Οι τιμές κλιμακίων (PRICEW) είναι καθαρές· το ποσό πληρωμής = καθαρό × (1 + ΦΠΑ).', type: 'number', defaultValue: 24 },
  { key: 'viva.orderTimeoutMinutes', category: 'payments', label: 'Διάρκεια checkout (λεπτά)', description: 'Πόσο ζει κάθε payment order του Viva. Ο σύνδεσμος στο email ΔΕΝ λήγει: σε κάθε άνοιγμα φτιάχνεται νέο order αν το προηγούμενο έληξε.', type: 'number', defaultValue: 60 },
  { key: 'viva.sendEmails',     category: 'payments', label: 'Email με τον σύνδεσμο πληρωμής', description: 'Κλειστό = το αίτημα δημιουργείται και φαίνεται στο portal/διαχείριση, αλλά δεν στέλνεται email (π.χ. σε δοκιμές).', type: 'boolean', defaultValue: true },

  // Backups
  { key: 'backups.enabled',       category: 'backups', label: 'Ενεργό αυτόματο backup',  description: 'Ενεργοποιεί το ημερήσιο cron backup της βάσης.', type: 'boolean', defaultValue: true },
  { key: 'backups.retentionDays', category: 'backups', label: 'Μέγιστος αριθμός αρχείων', description: 'Μέγιστος αριθμός backups που διατηρούνται. Τα παλαιότερα διαγράφονται αυτόματα.', type: 'number', defaultValue: 30 },
  { key: 'backups.cronSecret',    category: 'backups', label: 'Cron Secret Token',        description: 'Bearer token που ζητείται από το /api/cron/backup για να εκτελεστεί το backup.', type: 'password', isSecret: true },
  { key: 'backups.storagePrefix', category: 'backups', label: 'Storage prefix',           description: 'Φάκελος μέσα στο BunnyCDN storage zone όπου ανεβαίνουν τα backups.', type: 'text', defaultValue: 'backups' },
  { key: 'backups.pgDumpPath',    category: 'backups', label: 'pg_dump path',             description: 'Πλήρες path του εκτελέσιμου pg_dump στον server. Αφήστε κενό για default.', type: 'text', defaultValue: 'pg_dump' },
  { key: 'backups.pgRestorePath', category: 'backups', label: 'pg_restore path',          description: 'Πλήρες path του εκτελέσιμου pg_restore στον server.', type: 'text', defaultValue: 'pg_restore' },

  // Αναφορές
  {
    key: 'reports.itemGrouping',
    category: 'general',
    label: 'Έλεγχος διπλοκαταχωρημένων ειδών',
    description: 'Δείχνει στην αναφορά «Αγορές → Πωλήσεις» κουτάκια επιλογής, για να επιβεβαιώσεις ποιοι κωδικοί είναι το ίδιο προϊόν. Κλείσ’ το όταν ολοκληρωθεί ο έλεγχος — οι επιβεβαιώσεις μένουν.',
    type: 'boolean',
    defaultValue: true,
  },

  // General
  { key: 'general.defaultLocale', category: 'general', label: 'Default locale', type: 'text', defaultValue: 'el-GR' },
  { key: 'general.timezone',      category: 'general', label: 'Timezone',       type: 'text', defaultValue: 'Europe/Athens' },
];

export async function getSetting<T = string>(key: string, fallback?: T): Promise<T | undefined> {
  const row = await prisma.appSetting.findUnique({ where: { key } });
  if (!row) return fallback;
  return row.value as T;
}

export async function setSetting(key: string, value: unknown, updatedById?: string | null) {
  const def = SETTING_CATALOG.find((s) => s.key === key);
  await prisma.appSetting.upsert({
    where: { key },
    update: { value: value as never, updatedById: updatedById ?? null },
    create: {
      key,
      value: value as never,
      category: def?.category ?? 'general',
      description: def?.label,
      isSecret: def?.isSecret ?? false,
      updatedById: updatedById ?? null,
    },
  });
}

// Strips secret values for client-side display
export function maskSecret(value: unknown): string {
  if (typeof value !== 'string' || !value) return '';
  return '••••••••' + value.slice(-4);
}
