import { z } from 'zod';
import { PROGRAM_LEVELS, STUDY_FIELDS, type Currency, type PublicProgramRow } from './catalog';

/**
 * أدوات التحويل: حاسبة التكاليف واقتراح التخصصات والمتابعة التلقائية.
 * Conversion tools: cost calculator, course matcher and automated follow-ups.
 */

// ───────────── تكاليف المعيشة والتأشيرة (أرقام رسمية مؤرخة) ─────────────

export type CostSource = {
  labelAr: string;
  labelEn: string;
  url: string;
  /** تاريخ آخر مراجعة للرقم في المصدر الرسمي (YYYY-MM-DD) */
  checkedOn: string;
};

export type CountryCosts = {
  currency: Currency;
  /**
   * الحد الأدنى الرسمي لمصاريف المعيشة شهرياً لإثبات القدرة المالية في طلب التأشيرة.
   * بريطانيا تفرّق بين لندن وغيرها، وغيرها رقم واحد. التكلفة الفعلية قد تكون أعلى.
   */
  monthlyLiving: { london?: number; other: number };
  /** الحد السنوي الرسمي إن نشره المصدر سنوياً (أستراليا ونيوزيلندا) */
  annualLiving?: number;
  /** أقصى عدد أشهر معيشة يُطلب إثباتها للتأشيرة (بريطانيا 9 أشهر) */
  proofMonthsMax: number;
  /** رسوم طلب التأشيرة الأساسية من خارج البلد */
  visaFee: number;
  /** الرسوم «ابتداءً من» (نيوزيلندا تختلف حسب بلد التقديم) */
  visaFeeFrom?: boolean;
  /** رسم الصحة السنوي إن كان ثابتاً (IHS البريطاني)؛ null = تأمين إلزامي سعره حسب المزوّد */
  healthPerYear: number | null;
  sources: CostSource[];
};

/**
 * الأرقام من المواقع الحكومية الرسمية وتُراجع دورياً (انظر docs/security/conversion.md).
 * غيّرها هنا فقط ومعها تاريخ المراجعة والمصدر، فتتحدث الحاسبة والاقتراحات معاً.
 */
export const COUNTRY_COSTS: Record<'GB' | 'AU' | 'NZ', CountryCosts> = {
  GB: {
    currency: 'GBP',
    monthlyLiving: { london: 1570, other: 1203 },
    proofMonthsMax: 9,
    visaFee: 558,
    healthPerYear: 776,
    sources: [
      {
        labelAr: 'GOV.UK: المال المطلوب لتأشيرة الطالب',
        labelEn: 'GOV.UK: Student visa, money you need',
        url: 'https://www.gov.uk/student-visa/money',
        checkedOn: '2026-12-14',
      },
      {
        labelAr: 'GOV.UK: رسوم الصحة للهجرة (IHS)',
        labelEn: 'GOV.UK: Immigration health surcharge',
        url: 'https://www.gov.uk/healthcare-immigration-application/how-much-pay',
        checkedOn: '2026-12-14',
      },
    ],
  },
  AU: {
    currency: 'AUD',
    monthlyLiving: { other: Math.round(29710 / 12) },
    annualLiving: 29710,
    proofMonthsMax: 12,
    visaFee: 2500,
    healthPerYear: null,
    sources: [
      {
        labelAr: 'تشريع LIN 19/198: إثبات القدرة المالية لتأشيرة الطالب 500 (من 10 مايو 2024)',
        labelEn: 'LIN 19/198: Evidence of financial capacity, subclass 500 (from 10 May 2024)',
        url: 'https://www.legislation.gov.au/F2019L01366/2024-05-10/2024-05-10/text/original/epub/OEBPS/document_1/document_1.html',
        checkedOn: '2026-12-14',
      },
      {
        labelAr: 'Study Australia: رسوم تأشيرة الطالب 2,500 دولار من 1 يوليو 2026',
        labelEn: 'Study Australia: Student visa charge AUD 2,500 from 1 July 2026',
        url: 'https://www.studyaustralia.gov.au/en/tools-and-resources/news/student-visa-application-charge-increase',
        checkedOn: '2026-12-14',
      },
    ],
  },
  NZ: {
    currency: 'NZD',
    monthlyLiving: { other: 1667 },
    annualLiving: 20000,
    proofMonthsMax: 12,
    visaFee: 850,
    visaFeeFrom: true,
    healthPerYear: null,
    sources: [
      {
        labelAr: 'Immigration New Zealand: متطلبات أموال الطالب',
        labelEn: 'Immigration New Zealand: Student fund requirements',
        url: 'https://www.immigration.govt.nz/process-to-apply/applying-for-a-visa/providing-evidence-and-documents-to-support-your-visa-application/student-fund-requirements/',
        checkedOn: '2026-12-14',
      },
      {
        labelAr: 'Immigration New Zealand: تأشيرة الطالب على نفقته',
        labelEn: 'Immigration New Zealand: Fee Paying Student Visa',
        url: 'https://www.immigration.govt.nz/visas/fee-paying-student-visa/',
        checkedOn: '2026-12-14',
      },
    ],
  },
};
export type CostCountry = keyof typeof COUNTRY_COSTS;
export const COST_COUNTRIES = Object.keys(COUNTRY_COSTS) as CostCountry[];
export const isCostCountry = (code: string): code is CostCountry => code in COUNTRY_COSTS;

/** هل المدينة لندن؟ (مدن الجامعات بالإنجليزية من الكتالوج) */
export const isLondon = (cityEn: string | null | undefined): boolean =>
  !!cityEn && /\blondon\b/i.test(cityEn);

export const monthlyLivingOf = (country: CostCountry, london: boolean): number => {
  const c = COUNTRY_COSTS[country];
  return london && c.monthlyLiving.london ? c.monthlyLiving.london : c.monthlyLiving.other;
};

/** المعيشة السنوية: الرقم السنوي الرسمي إن وُجد وإلا الشهري × 12 */
export const annualLivingOf = (country: CostCountry, london: boolean): number => {
  const c = COUNTRY_COSTS[country];
  return london || !c.annualLiving ? monthlyLivingOf(country, london) * 12 : c.annualLiving;
};

export type CostInput = {
  country: CostCountry;
  london: boolean;
  /** الرسوم السنوية بعملة الدولة */
  tuitionPerYear: number;
  /** مدة الدراسة بالأشهر */
  durationMonths: number;
  /** دراسة عن بعد: بلا معيشة ولا تأشيرة */
  online?: boolean;
};

export type CostEstimate = {
  currency: Currency;
  tuitionTotal: number;
  livingMonthly: number;
  livingTotal: number;
  visaFee: number;
  /** رسوم الصحة الإجمالية إن كانت ثابتة (بريطانيا)؛ null = تأمين إلزامي يُسعَّر لاحقاً */
  healthTotal: number | null;
  total: number;
  /** السنة الأولى وحدها: رسوم سنة + معيشة حتى 12 شهراً + التأشيرة والصحة لسنة */
  firstYear: number;
  /** تقدير المبلغ الذي يُطلب إثباته في طلب التأشيرة (رسوم السنة الأولى + معيشة الأشهر المطلوبة) */
  proofOfFunds: number;
};

const round = (n: number) => Math.round(n);

/**
 * تقدير التكلفة الكلية. تقدير لا عرض سعر: رسم الصحة البريطاني يُحسب على كل سنة دراسة أو جزء منها
 * (التأشيرة الفعلية أطول قليلاً من الدراسة)، والمعيشة هي الحد الأدنى الرسمي لا متوسط الإنفاق.
 */
export const estimateCosts = (input: CostInput): CostEstimate => {
  const c = COUNTRY_COSTS[input.country];
  const months = Math.max(1, Math.min(120, Math.round(input.durationMonths)));
  const years = months / 12;
  const tuitionTotal = round(input.tuitionPerYear * years);
  const online = !!input.online;
  const livingMonthly = online ? 0 : monthlyLivingOf(input.country, input.london);
  // سنة كاملة في أستراليا ونيوزيلندا = الرقم السنوي الرسمي بالضبط
  const annual = online ? 0 : annualLivingOf(input.country, input.london);
  const livingTotal = online ? 0 : round((annual / 12) * months);
  const visaFee = online ? 0 : c.visaFee;
  const healthYears = Math.ceil(years);
  const healthTotal = online ? 0 : c.healthPerYear === null ? null : c.healthPerYear * healthYears;
  const firstMonths = Math.min(12, months);
  const firstYear = round(
    input.tuitionPerYear * (firstMonths / 12) +
      (annual / 12) * firstMonths +
      visaFee +
      (online || c.healthPerYear === null ? 0 : c.healthPerYear),
  );
  const proofMonths = Math.min(c.proofMonthsMax, months);
  const proofOfFunds = online
    ? 0
    : round(input.tuitionPerYear * (firstMonths / 12) + (annual / 12) * proofMonths);
  return {
    currency: c.currency,
    tuitionTotal,
    livingMonthly,
    livingTotal,
    visaFee,
    healthTotal,
    total: tuitionTotal + livingTotal + visaFee + (healthTotal ?? 0),
    firstYear,
    proofOfFunds,
  };
};

// ───────────── أسعار الصرف التقريبية ─────────────

/** عملات ميزانية الطالب: الخليج والأردن (مربوطة بالدولار) وعملات الوجهات */
export const BUDGET_CURRENCIES = [
  'SAR',
  'AED',
  'QAR',
  'OMR',
  'BHD',
  'KWD',
  'JOD',
  'USD',
  'EUR',
  'GBP',
  'AUD',
  'NZD',
] as const;
export type BudgetCurrency = (typeof BUDGET_CURRENCIES)[number];

/** كم وحدة من العملة تساوي دولاراً واحداً */
export type FxRates = Record<BudgetCurrency, number>;

/**
 * أسعار افتراضية: الربط الرسمي للعملات الخليجية والأردنية، وأسعار البنك المركزي الأوروبي
 * المرجعية ليوم 2026-12-11 للبقية (محسوبة عبر اليورو)، والدينار الكويتي تقريبي (سلة عملات).
 * المدير يحدّثها من الإعدادات؛ الاقتراحات تعرضها «تقريبية» دائماً.
 */
export const DEFAULT_FX: { date: string; perUsd: FxRates } = {
  date: '2026-12-11',
  perUsd: {
    USD: 1,
    SAR: 3.75,
    AED: 3.6725,
    QAR: 3.64,
    OMR: 0.3845,
    BHD: 0.376,
    KWD: 0.307,
    JOD: 0.709,
    EUR: 0.9242,
    GBP: 0.7718,
    AUD: 1.5306,
    NZD: 1.8544,
  },
};

export const convert = (
  amount: number,
  from: BudgetCurrency,
  to: BudgetCurrency,
  rates: FxRates,
): number => (from === to ? amount : (amount / rates[from]) * rates[to]);

export const isBudgetCurrency = (v: string): v is BudgetCurrency =>
  (BUDGET_CURRENCIES as readonly string[]).includes(v);

/** إعدادات التحويل (مجموعة conversion في site_settings) */
export const conversionSettingsSchema = z.object({
  /** المتابعة التلقائية لمن بدأ ولم يكمل؛ مفعّلة افتراضياً (false يوقفها للجميع) */
  followUps: z.boolean().nullish(),
  /** تاريخ أسعار الصرف المعدّلة */
  fxDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .or(z.literal(''))
    .nullish(),
  /** أسعار معدّلة (وحدات لكل دولار)؛ الغائب يأخذ الافتراضي */
  fxRates: z.partialRecord(z.enum(BUDGET_CURRENCIES), z.number().positive().max(100_000)).nullish(),
});
export type ConversionSettings = z.infer<typeof conversionSettingsSchema>;

/** الأسعار الفعلية: المعدّل من الإعدادات فوق الافتراضي */
export const effectiveFx = (
  s: ConversionSettings | null | undefined,
): { date: string; perUsd: FxRates } => {
  const custom = s?.fxRates ?? {};
  const changed = Object.keys(custom).length > 0;
  return {
    date: changed && s?.fxDate ? s.fxDate : DEFAULT_FX.date,
    perUsd: { ...DEFAULT_FX.perUsd, ...custom, USD: 1 },
  };
};

// ───────────── اقتراح التخصصات ─────────────

export const GRADE_SCALES = ['percent', 'gpa4', 'gpa5'] as const;
export type GradeScale = (typeof GRADE_SCALES)[number];
const SCALE_MAX: Record<GradeScale, number> = { percent: 100, gpa4: 4, gpa5: 5 };

/** يحوّل المعدل إلى نسبة مئوية تقريبية (تحويل خطي؛ المستشار يؤكد المعادلة الرسمية) */
export const gradeToPercent = (value: number, scale: GradeScale): number =>
  Math.round((value / SCALE_MAX[scale]) * 1000) / 10;

export const MATCH_LIMIT = 30;

export const matchInputSchema = z
  .object({
    level: z.enum(PROGRAM_LEVELS),
    fields: z.array(z.enum(STUDY_FIELDS)).max(3).default([]),
    countries: z
      .array(
        z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z]{2}$/),
      )
      .max(5)
      .default([]),
    grade: z
      .object({ value: z.number().min(0).max(100), scale: z.enum(GRADE_SCALES) })
      .refine((g) => g.value <= SCALE_MAX[g.scale], { message: 'grade above scale' })
      .nullish(),
    /** درجة IELTS، أو 'none' لمن لم يختبر بعد، أو غائبة */
    ielts: z.number().min(4).max(9).multipleOf(0.5).or(z.literal('none')).nullish(),
    /** الميزانية السنوية الكلية (رسوم + معيشة) */
    budget: z
      .object({
        amount: z.number().int().min(1).max(100_000_000),
        currency: z.enum(BUDGET_CURRENCIES),
      })
      .nullish(),
  })
  .strict();
export type MatchInput = z.infer<typeof matchInputSchema>;

export type AcademicFit = 'strong' | 'meets' | 'borderline' | 'unknown';
export type EnglishFit = 'meets' | 'presessional' | 'needed' | 'unknown';
export type BudgetFit = 'within' | 'stretch' | 'unknown';
export type MatchFit = 'strong' | 'good' | 'stretch';

export type MatchReasons = {
  academic: AcademicFit;
  english: EnglishFit;
  budget: BudgetFit;
  /** التكلفة السنوية التقديرية بعملة الميزانية (رسوم + معيشة)، إن عُرفت الرسوم */
  annualCost: { amount: number; currency: BudgetCurrency; livingIncluded: boolean } | null;
};

export type MatchCandidate = Pick<
  PublicProgramRow,
  'tuitionFee' | 'currency' | 'ieltsOverall' | 'studyMode' | 'field'
> & {
  minGradePercent: number | null;
  university: Pick<PublicProgramRow['university'], 'countryCode' | 'cityEn' | 'worldRanking'>;
};

export type MatchScore = { score: number; fit: MatchFit; reasons: MatchReasons };

/**
 * يقيّم تخصصاً لطالب. يُرجع null لما لا يناسب أبداً (معدل أو لغة أو ميزانية أقل بكثير)،
 * و«ممكن بشروط» لما يقترب (معدل أقل بقليل، لغة تحتاج برنامجاً تحضيرياً، ميزانية تزيد قليلاً).
 * المرحلة والمجال والدولة فلاتر تُطبَّق في الاستعلام قبل هذا.
 */
export const scoreProgram = (
  p: MatchCandidate,
  input: Pick<MatchInput, 'grade' | 'ielts' | 'budget'>,
  rates: FxRates,
): MatchScore | null => {
  let score = 0;
  let stretch = false;
  let positives = 0;

  // المعدل
  let academic: AcademicFit = 'unknown';
  if (input.grade && p.minGradePercent != null) {
    const pct = gradeToPercent(input.grade.value, input.grade.scale);
    if (pct >= p.minGradePercent + 10) academic = 'strong';
    else if (pct >= p.minGradePercent) academic = 'meets';
    else if (pct >= p.minGradePercent - 5) academic = 'borderline';
    else return null;
  }
  score += { strong: 30, meets: 25, borderline: 5, unknown: 12 }[academic];
  if (academic === 'borderline') stretch = true;
  if (academic === 'strong' || academic === 'meets') positives++;

  // اللغة
  let english: EnglishFit = 'unknown';
  if (input.ielts === 'none') english = 'needed';
  else if (typeof input.ielts === 'number' && p.ieltsOverall != null) {
    if (input.ielts >= p.ieltsOverall) english = 'meets';
    else if (input.ielts >= p.ieltsOverall - 1) english = 'presessional';
    else return null;
  }
  score += { meets: 20, presessional: 6, needed: 8, unknown: 10 }[english];
  if (english === 'presessional') stretch = true;
  if (english === 'meets') positives++;

  // الميزانية: الرسوم السنوية + الحد الأدنى الرسمي للمعيشة، بعملة الطالب
  let budget: BudgetFit = 'unknown';
  let annualCost: MatchReasons['annualCost'] = null;
  const country = p.university.countryCode;
  if (p.tuitionFee != null && p.currency && isBudgetCurrency(p.currency)) {
    const online = p.studyMode === 'online';
    const hasLiving = isCostCountry(country) && !online;
    const living = hasLiving ? annualLivingOf(country, isLondon(p.university.cityEn)) : 0;
    const target = input.budget?.currency ?? p.currency;
    const amount = Math.round(convert(p.tuitionFee + living, p.currency, target, rates));
    annualCost = { amount, currency: target, livingIncluded: hasLiving || online };
    if (input.budget) {
      if (amount <= input.budget.amount) budget = 'within';
      else if (amount <= input.budget.amount * 1.15) budget = 'stretch';
      else return null;
    }
  }
  score += { within: 30, stretch: 8, unknown: input.budget ? 6 : 12 }[budget];
  if (budget === 'stretch') stretch = true;
  if (budget === 'within') positives++;

  const rank = p.university.worldRanking;
  if (rank != null) score += rank <= 100 ? 8 : rank <= 300 ? 4 : 0;

  const fit: MatchFit = stretch ? 'stretch' : positives >= 2 ? 'strong' : 'good';
  return { score, fit, reasons: { academic, english, budget, annualCost } };
};

const FIT_ORDER: Record<MatchFit, number> = { strong: 0, good: 1, stretch: 2 };
export const compareMatches = (a: MatchScore, b: MatchScore): number =>
  FIT_ORDER[a.fit] - FIT_ORDER[b.fit] || b.score - a.score;

export type MatchResult = PublicProgramRow & { match: MatchScore };
export type MatchResponse = {
  data: MatchResult[];
  meta: { considered: number; fxDate: string };
};

// ───────────── المتابعة التلقائية ─────────────

/**
 * أنواع المتابعة: حساب بلا طلب، وطلب مسودة لم يُقدَّم. خطوتان لكل نوع على الأكثر
 * (بعد يومين ثم بعد أسبوع)، ورسالة واحدة على الأكثر كل 48 ساعة للشخص نفسه.
 */
export const FOLLOW_UP_KINDS = ['no_application', 'draft_application'] as const;
export type FollowUpKind = (typeof FOLLOW_UP_KINDS)[number];
/** أيام الانتظار قبل كل خطوة: من إنشاء الحساب أو آخر تعديل على المسودة */
export const FOLLOW_UP_STEPS_DAYS = [2, 7] as const;
/** لا متابعة لحساب أو مسودة أقدم من هذا (كي لا يُفاجأ القدامى عند التشغيل الأول) */
export const FOLLOW_UP_MAX_AGE_DAYS = 30;
export const FOLLOW_UP_MIN_GAP_HOURS = 48;

export const followUpPrefSchema = z.object({ enabled: z.boolean() }).strict();
export const unsubscribeSchema = z.object({ token: z.string().min(10).max(300) });
