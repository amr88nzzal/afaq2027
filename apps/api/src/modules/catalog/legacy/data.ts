/**
 * نصوص الجامعات والتخصصات من الموقع القديم (مستودع amr88nzzal/Afaq):
 * - server/db/reset_and_init.sql: الجامعات الست والتخصصات التسعة بلغتين، مع المدة والرسوم والتصنيف.
 * - src/data/mockData.ts: جامعات الواجهة الثماني ووصفها ومواعيد البدء و«التخصصات الأبرز» (بالعربية فقط؛
 *   الأسماء الإنجليزية مترجمة هنا، والمرحلة والمجال مقدَّران فتُراجع قبل النشر).
 * الصور القديمة صور مخزون عامة فلا تُنقل؛ صور الجامعات الحقيقية تُرفع من مكتبة الوسائط.
 */
import type { Currency, ProgramLevel, StudyField } from '@afaq/shared';

export type LegacyProgram = {
  slug: string;
  nameAr: string;
  nameEn: string;
  level: ProgramLevel;
  field: StudyField;
  durationMonths?: number;
  tuitionFee?: number;
  /** من قاعدة الموقع القديم (كاملة) أو من قائمة «التخصصات الأبرز» (تقديرية) */
  source: 'db' | 'popular';
};

export type LegacyUniversity = {
  slug: string;
  countryCode: 'GB' | 'AU' | 'NZ';
  nameAr: string;
  nameEn: string;
  cityAr: string;
  cityEn: string;
  website: string;
  worldRanking: number;
  descriptionAr: string;
  descriptionEn: string;
  isFeatured: boolean;
  /** أشهر البدء المعلنة في الموقع القديم، تُطبَّق على تخصصات الجامعة */
  intakes: number[];
  programs: LegacyProgram[];
};

export const CURRENCY_OF: Record<LegacyUniversity['countryCode'], Currency> = {
  GB: 'GBP',
  AU: 'AUD',
  NZ: 'NZD',
};

const db = (
  slug: string,
  nameAr: string,
  nameEn: string,
  level: ProgramLevel,
  field: StudyField,
  durationMonths: number,
  tuitionFee: number,
): LegacyProgram => ({
  slug,
  nameAr,
  nameEn,
  level,
  field,
  durationMonths,
  tuitionFee,
  source: 'db',
});

const popular = (
  slug: string,
  nameAr: string,
  nameEn: string,
  level: ProgramLevel,
  field: StudyField,
): LegacyProgram => ({ slug, nameAr, nameEn, level, field, source: 'popular' });

export const LEGACY_UNIVERSITIES: LegacyUniversity[] = [
  {
    slug: 'university-of-manchester',
    countryCode: 'GB',
    nameAr: 'جامعة مانشستر',
    nameEn: 'University of Manchester',
    cityAr: 'مانشستر',
    cityEn: 'Manchester',
    website: 'https://www.manchester.ac.uk',
    worldRanking: 28,
    descriptionAr:
      'إحدى أعرق جامعات بريطانيا وعضو مجموعة راسل المرموقة، وتخرج منها 25 حائزاً على جائزة نوبل. متصدرة في الأبحاث والابتكار.',
    descriptionEn:
      'Prestigious Russell Group institution with 25 Nobel laureates among past staff and students. A world-leading research powerhouse with strong global alumni and premier employment outcomes.',
    isFeatured: true,
    intakes: [9, 1],
    programs: [
      db(
        'computer-science-and-ai',
        'علوم الحاسب والذكاء الاصطناعي',
        'Computer Science & AI',
        'bachelor',
        'computing',
        36,
        26500,
      ),
      db(
        'international-business-and-finance',
        'إدارة الأعمال الدولية والمالية',
        'International Business & Finance',
        'bachelor',
        'business',
        36,
        24000,
      ),
      db(
        'mechanical-and-aerospace-engineering',
        'الهندسة الميكانيكية وهندسة الطيران',
        'Mechanical & Aerospace Engineering',
        'bachelor',
        'engineering',
        36,
        27000,
      ),
      popular('mba', 'إدارة الأعمال MBA', 'MBA', 'master', 'business'),
      popular('medical-sciences', 'العلوم الطبية', 'Medical Sciences', 'bachelor', 'health'),
    ],
  },
  {
    slug: 'university-of-edinburgh',
    countryCode: 'GB',
    nameAr: 'جامعة إدنبرة',
    nameEn: 'University of Edinburgh',
    cityAr: 'إدنبرة',
    cityEn: 'Edinburgh',
    website: 'https://www.ed.ac.uk',
    worldRanking: 22,
    descriptionAr:
      'جامعة تاريخية تأسست عام 1583 وتعد مركزاً عالمياً رائداً في الطب والهندسة والذكاء الاصطناعي.',
    descriptionEn:
      'Founded in 1583, a world-leading hub in medicine, engineering, and artificial intelligence.',
    isFeatured: true,
    intakes: [],
    programs: [
      db(
        'medicine-and-surgery-mbchb',
        'الطب والجراحة العامة (MBChB)',
        'Medicine & Surgery (MBChB)',
        'bachelor',
        'medicine',
        60,
        35000,
      ),
      db(
        'data-science-and-generative-ai',
        'علم البيانات المتقدم والذكاء التوليدي',
        'Data Science & Generative AI',
        'master',
        'computing',
        12,
        29000,
      ),
    ],
  },
  {
    slug: 'university-of-bristol',
    countryCode: 'GB',
    nameAr: 'جامعة بريستول',
    nameEn: 'University of Bristol',
    cityAr: 'بريستول',
    cityEn: 'Bristol',
    website: 'https://www.bristol.ac.uk',
    worldRanking: 55,
    descriptionAr: 'جامعة بحثية رائدة ومفضلة لدى كبرى الشركات العالمية لتوظيف الخريجين.',
    descriptionEn: 'World top-60 research powerhouse with exceptional graduate employment rates.',
    isFeatured: false,
    intakes: [],
    programs: [],
  },
  {
    slug: 'university-of-leeds',
    countryCode: 'GB',
    nameAr: 'جامعة ليدز',
    nameEn: 'University of Leeds',
    cityAr: 'ليدز',
    cityEn: 'Leeds',
    website: 'https://www.leeds.ac.uk',
    worldRanking: 82,
    descriptionAr:
      'بيئة دراسية استثنائية، مدينة طلابية حيوية، ونوادٍ طلابية سعودية وخليجية نشطة تضمن اندماجاً سريعاً وأماناً عائلياً.',
    descriptionEn:
      'Vibrant academic city, extensive international student community, and top employer reputation across the UK and Middle East.',
    isFeatured: false,
    intakes: [9, 1],
    programs: [
      popular(
        'civil-engineering',
        'الهندسة المدنية',
        'Civil Engineering',
        'bachelor',
        'engineering',
      ),
      popular('cyber-security', 'الأمن السيبراني', 'Cyber Security', 'bachelor', 'computing'),
      popular(
        'finance-and-banking',
        'المالية والمصرفية',
        'Finance and Banking',
        'bachelor',
        'business',
      ),
      popular('international-law', 'القانون الدولي', 'International Law', 'master', 'law'),
    ],
  },
  {
    slug: 'university-of-birmingham',
    countryCode: 'GB',
    nameAr: 'جامعة برمنجهام',
    nameEn: 'University of Birmingham',
    cityAr: 'برمنجهام',
    cityEn: 'Birmingham',
    website: 'https://www.birmingham.ac.uk',
    worldRanking: 80,
    descriptionAr:
      'حرم جامعي فسيح يتميز بقطار خاص يصلك بقلب المدينة خلال دقائق، ومختبرات هندسية متقدمة وبرامج طب معتمدة.',
    descriptionEn:
      'Historic Red Brick university with extensive campus facilities, top engineering labs and accredited medicine programs.',
    isFeatured: false,
    intakes: [9],
    programs: [
      popular('dentistry', 'طب الأسنان', 'Dentistry', 'bachelor', 'medicine'),
      popular(
        'aerospace-engineering',
        'هندسة الطيران',
        'Aerospace Engineering',
        'bachelor',
        'engineering',
      ),
      popular('computer-science', 'علوم الحاسب', 'Computer Science', 'bachelor', 'computing'),
      popular('project-management', 'إدارة المشاريع', 'Project Management', 'master', 'business'),
    ],
  },
  {
    slug: 'university-of-melbourne',
    countryCode: 'AU',
    nameAr: 'جامعة ملبورن',
    nameEn: 'University of Melbourne',
    cityAr: 'ملبورن',
    cityEn: 'Melbourne',
    website: 'https://www.unimelb.edu.au',
    worldRanking: 14,
    descriptionAr:
      'الجامعة الأولى في أستراليا وإحدى أفضل 15 جامعة عالمياً، وتتميز بأبحاثها الطبية والهندسية المتقدمة.',
    descriptionEn:
      'Ranked #1 in Australia with world-leading medical, business, and engineering faculties.',
    isFeatured: true,
    intakes: [2, 7],
    programs: [
      db(
        'software-and-cloud-engineering',
        'هندسة البرمجيات والنظم السحابية',
        'Software & Cloud Engineering',
        'bachelor',
        'computing',
        36,
        44000,
      ),
      db(
        'international-mba',
        'الماجستير في إدارة الأعمال الدولية (MBA)',
        'International MBA',
        'master',
        'business',
        24,
        49000,
      ),
      popular(
        'medicine-and-surgery',
        'الطب والجراحة',
        'Medicine and Surgery',
        'bachelor',
        'medicine',
      ),
      popular(
        'ai-and-data-science',
        'الذكاء الاصطناعي وعلوم البيانات',
        'AI and Data Science',
        'bachelor',
        'computing',
      ),
      popular(
        'architecture-and-design',
        'العمارة والتصميم',
        'Architecture and Design',
        'bachelor',
        'architecture',
      ),
      popular(
        'international-economics',
        'الاقتصاد الدولي',
        'International Economics',
        'bachelor',
        'business',
      ),
    ],
  },
  {
    slug: 'university-of-sydney',
    countryCode: 'AU',
    nameAr: 'جامعة سيدني',
    nameEn: 'University of Sydney',
    cityAr: 'سيدني',
    cityEn: 'Sydney',
    website: 'https://www.sydney.edu.au',
    worldRanking: 19,
    descriptionAr:
      'أقدم جامعة في أستراليا وإحدى أكثر جامعات العالم جمالاً وتأثيراً أكاديمياً، مع فرص تدريب لدى كبرى الشركات.',
    descriptionEn: 'Australia’s first university, consistently ranked in the global top 20.',
    isFeatured: true,
    intakes: [2, 8],
    programs: [
      db(
        'pharmacy-and-pharmaceutical-sciences',
        'الصيدلة الإكلينيكية وعلوم الأدوية',
        'Pharmacy & Pharmaceutical Sciences',
        'bachelor',
        'medicine',
        48,
        46000,
      ),
      popular('nursing', 'التمريض', 'Nursing', 'bachelor', 'health'),
      popular(
        'biomedical-engineering',
        'الهندسة الطبية الحيوية',
        'Biomedical Engineering',
        'bachelor',
        'engineering',
      ),
      popular(
        'business-and-finance',
        'إدارة الأعمال والتمويل',
        'Business and Finance',
        'bachelor',
        'business',
      ),
      popular('space-science', 'علوم الفضاء', 'Space Science', 'bachelor', 'science'),
    ],
  },
  {
    slug: 'monash-university',
    countryCode: 'AU',
    nameAr: 'جامعة موناش',
    nameEn: 'Monash University',
    cityAr: 'ملبورن',
    cityEn: 'Melbourne',
    website: 'https://www.monash.edu',
    worldRanking: 37,
    descriptionAr:
      'جامعة ذات انتشار دولي واسع وتجهيزات مخبرية فائقة الحداثة، شراكات صناعية ضخمة وفرص تدريب عملي مدفوع أثناء الدراسة.',
    descriptionEn:
      'A member of the Group of Eight, renowned for world-class pharmacy, advanced engineering, and dynamic career placement.',
    isFeatured: false,
    intakes: [2, 7],
    programs: [
      popular('pharmacy', 'الصيدلة', 'Pharmacy', 'bachelor', 'medicine'),
      popular(
        'robotics-and-ai-engineering',
        'هندسة الروبوتات والذكاء الاصطناعي',
        'Robotics and AI Engineering',
        'bachelor',
        'engineering',
      ),
      popular('commercial-law', 'القانون التجاري', 'Commercial Law', 'bachelor', 'law'),
      popular('digital-marketing', 'التسويق الرقمي', 'Digital Marketing', 'bachelor', 'business'),
    ],
  },
  {
    slug: 'university-of-auckland',
    countryCode: 'NZ',
    nameAr: 'جامعة أوكلاند',
    nameEn: 'University of Auckland',
    cityAr: 'أوكلاند',
    cityEn: 'Auckland',
    website: 'https://www.auckland.ac.nz',
    worldRanking: 68,
    descriptionAr:
      'الجامعة الأكبر والأعلى تصنيفاً في نيوزيلندا ومصنفة ضمن أفضل 100 جامعة عالمياً، في واحدة من أكثر مدن العالم أماناً وجودة حياة.',
    descriptionEn:
      'New Zealand’s highest-ranked university, offering world-class research and innovation in a safe, multicultural city.',
    isFeatured: true,
    intakes: [2, 7],
    programs: [
      db(
        'renewable-energy-engineering',
        'هندسة الطاقة المتجددة والاستدامة',
        'Renewable Energy Engineering',
        'bachelor',
        'engineering',
        48,
        39000,
      ),
      popular(
        'business-and-accounting',
        'الأعمال والمحاسبة',
        'Business and Accounting',
        'bachelor',
        'business',
      ),
      popular('biotechnology', 'التكنولوجيا الحيوية', 'Biotechnology', 'bachelor', 'science'),
      popular('education', 'التربية والتعليم', 'Education', 'bachelor', 'education'),
    ],
  },
  {
    slug: 'university-of-otago',
    countryCode: 'NZ',
    nameAr: 'جامعة أوتاجو',
    nameEn: 'University of Otago',
    cityAr: 'دنيدن',
    cityEn: 'Dunedin',
    website: 'https://www.otago.ac.nz',
    worldRanking: 206,
    descriptionAr:
      'الجامعة الأقدم في نيوزيلندا والمشهورة بكلية الطب الأولى هناك، أسلوب حياة طلابي فريد ومجتمع جامعي متكاتف وآمن جداً.',
    descriptionEn:
      'New Zealand’s oldest university, world-renowned for health sciences, historic campus beauty, and student support.',
    isFeatured: false,
    intakes: [2, 7],
    programs: [
      popular(
        'medicine-and-health-sciences',
        'الطب والعلوم الصحية',
        'Medicine and Health Sciences',
        'bachelor',
        'medicine',
      ),
      popular('dentistry', 'طب الأسنان', 'Dentistry', 'bachelor', 'medicine'),
      popular('physiotherapy', 'العلاج الطبيعي', 'Physiotherapy', 'bachelor', 'health'),
      popular('marine-science', 'العلوم البحرية', 'Marine Science', 'bachelor', 'science'),
    ],
  },
];
