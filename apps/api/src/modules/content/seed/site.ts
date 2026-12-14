/**
 * المحتوى الأولي للموقع العام: فقرات الرئيسية والتذييل، وصفحات الوجهات الثلاث، والصفحات
 * الثابتة، ومقالان. مُعاد صياغته من نصوص الموقع القديم (afaq.amrodev.com عبر مستودع
 * amr88nzzal/Afaq) بأسلوب تسويقي، مع تحديث حقائق التأشيرات (ديسمبر 2026):
 * - بريطانيا: Graduate Route 18 شهراً للطلبات من 1 يناير 2027 (3 سنوات للدكتوراه)، 20 ساعة عمل أسبوعياً.
 * - أستراليا: 48 ساعة كل أسبوعين، تأشيرة 485 سنتان للبكالوريوس والماجستير الدراسي و3 للبحثي.
 * - نيوزيلندا: 25 ساعة أسبوعياً منذ 3 نوفمبر 2025، وتأشيرة عمل بعد التخرج حتى 3 سنوات.
 * النصوص Markdown (يعرضها الموقع بأمان بلا HTML). home.steps لا يُزرع: تصميم الخطوات الأربع أوضح.
 */
import { SEO_ARTICLES } from './articles.js';

export type BlockSeed = {
  key: string;
  sortOrder: number;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  linkUrl?: string;
  linkLabelAr?: string;
  linkLabelEn?: string;
};

export type PostSeed = {
  kind: 'page' | 'article';
  slug: string;
  titleAr: string;
  titleEn: string;
  summaryAr: string;
  summaryEn: string;
  bodyAr: string;
  bodyEn: string;
  /** يبقى مسودة حتى مع --publish (نص قانوني يراجعه مختص) */
  alwaysDraft?: boolean;
};

export const SITE_BLOCKS: BlockSeed[] = [
  {
    key: 'home.hero',
    sortOrder: 1,
    titleAr: 'مقعدك في أفضل جامعات بريطانيا وأستراليا ونيوزيلندا يبدأ هنا',
    titleEn: 'Your place at a top UK, Australian or New Zealand university starts here',
    bodyAr:
      'نرشدك لاختيار الجامعة والتخصص المناسبين، ونجهّز طلبك باحتراف، ونرافقك حتى القبول والتأشيرة والوصول. **خدمة التقديم للجامعات مجانية بالكامل.**',
    bodyEn:
      'We help you choose the right university and course, prepare a strong application and stay with you through your offer, visa and arrival. **Applying through us is completely free.**',
    linkUrl: '/consultation',
    linkLabelAr: 'احجز استشارتك المجانية',
    linkLabelEn: 'Book your free consultation',
  },
  {
    key: 'home.services',
    sortOrder: 2,
    titleAr: 'كل ما تحتاجه في رحلة واحدة',
    titleEn: 'Everything you need, in one journey',
    bodyAr: `- **استشارة أكاديمية** تطابق مؤهلاتك وميزانيتك وأهدافك المهنية مع الجامعة والتخصص الأنسب.
- **تجهيز ملف القبول**: مراجعة الشهادات والسيرة الذاتية وخطاب الدافع حتى يظهر ملفك بأفضل صورة.
- **التقديم والمتابعة** مع الجامعة حتى صدور القبول المشروط ثم النهائي.
- **ما بعد القبول**: العربون وخطاب CAS في بريطانيا أو CoE في أستراليا، وتجهيز ملف التأشيرة.
- **الاستقرار**: سكن جامعي أو خاص موثوق، واستقبال من المطار، وإرشاد للأيام الأولى.`,
    bodyEn: `- **Academic advice** that matches your qualifications, budget and career goals with the right university and course.
- **Application preparation**: we review your certificates, CV and personal statement so your file stands out.
- **Submission and follow-up** with the university until your conditional and unconditional offers arrive.
- **After your offer**: deposit, CAS (UK) or CoE (Australia) and a carefully prepared visa file.
- **Settling in**: trusted university or private housing, airport pickup and guidance for your first days.`,
  },
  {
    key: 'home.why_us',
    sortOrder: 3,
    titleAr: 'لماذا آفاق العالمية؟',
    titleEn: 'Why Afaq Global?',
    bodyAr: `- **تقديم مجاني**: لا نتقاضى من الطالب أي أتعاب مقابل التقديم للجامعات، فعمولتنا تدفعها الجامعة مباشرة.
- **تخصص في ثلاث وجهات** نعرف أنظمتها جيداً: بريطانيا وأستراليا ونيوزيلندا.
- **مستشار واحد يتابعك** من الاستشارة الأولى حتى وصولك، بلا تنقّل بين الموظفين.
- **شفافية كاملة**: الرسوم الدراسية وتكاليف المعيشة واضحة من البداية، وخدمات ما بعد القبول اختيارية بأسعار معلنة.
- **متابعة لحظية** لطلبك من بوابتك الخاصة، مع تنبيهات بالبريد وتيليجرام عند كل تحديث.
- **محتوى عربي واضح** يفهم احتياجات الطالب وأسرته، وخبرة في متطلبات جهات الابتعاث.`,
    bodyEn: `- **Free applications**: we charge students nothing to apply; our commission is paid directly by the university.
- **Focused on three destinations** we know inside out: the UK, Australia and New Zealand.
- **One counselor, start to finish**, from your first consultation until you arrive.
- **Full transparency**: tuition and living costs are clear from day one, and post-offer services are optional with published prices.
- **Real-time tracking** in your own portal, with email and Telegram alerts on every update.
- **Clear Arabic guidance** that understands students and their families, and experience with sponsorship requirements.`,
  },
  {
    key: 'home.cta',
    sortOrder: 5,
    titleAr: 'جاهز للخطوة الأولى؟',
    titleEn: 'Ready to take the first step?',
    bodyAr:
      'احجز استشارة مجانية مع أحد مستشارينا، واحصل على ترشيحات جامعات تناسب مؤهلاتك وميزانيتك خلال أيام.',
    bodyEn:
      'Book a free consultation with one of our counselors and get university recommendations that fit your qualifications and budget within days.',
    linkUrl: '/consultation',
    linkLabelAr: 'احجز استشارتك الآن',
    linkLabelEn: 'Book your consultation',
  },
  {
    key: 'footer.about',
    sortOrder: 10,
    titleAr: 'عن آفاق العالمية',
    titleEn: 'About Afaq Global',
    bodyAr:
      'آفاق العالمية للخدمات التعليمية: نرافق الطلاب العرب إلى أفضل جامعات بريطانيا وأستراليا ونيوزيلندا، من الاستشارة الأولى حتى مقعد الدراسة.',
    bodyEn:
      'Afaq Global Education Services guides Arab students to leading universities in the UK, Australia and New Zealand, from the first consultation to the first lecture.',
  },
  {
    key: 'destination.gb',
    sortOrder: 20,
    titleAr: 'ادرس في المملكة المتحدة',
    titleEn: 'Study in the United Kingdom',
    bodyAr: `موطن جامعات من الأعرق في العالم، وشهادات يعرفها أصحاب العمل في كل مكان. والميزة الكبرى: **البكالوريوس في 3 سنوات والماجستير في سنة واحدة** غالباً، فتوفّر وقتاً ومالاً.

### لماذا بريطانيا؟
- جامعات مجموعة راسل البحثية وسمعة أكاديمية عالمية.
- برامج مكثفة أقصر من معظم الدول.
- مجتمعات عربية ومسلمة ومساجد وطعام حلال في المدن الجامعية الكبرى.
- العمل حتى **20 ساعة أسبوعياً** أثناء الدراسة الجامعية، ودوام كامل في العطلات الرسمية.
- **تأشيرة الخريجين (Graduate Route)**: 18 شهراً لمن يتقدم من 1 يناير 2027، و3 سنوات لحملة الدكتوراه.

### تكاليف تقديرية
- الرسوم الدراسية: نحو **18,000 – 38,000 جنيه** سنوياً حسب الجامعة والتخصص (الطب أعلى).
- المعيشة: نحو **1,100 – 1,500 جنيه** شهرياً، وأعلى في لندن.

### متطلبات القبول المعتادة
- الثانوية العامة أو البكالوريوس بمعدل مناسب، أو سنة تأسيسية (Foundation).
- اختبار لغة إنجليزية مثل IELTS Academic (غالباً 6.0 – 7.0).
- خطاب الدافع (Personal Statement) وجواز سفر ساري المفعول.

**أشهر المدن الدراسية:** لندن، مانشستر، إدنبرة، برمنغهام، ليدز، بريستول.`,
    bodyEn: `Home to some of the world's oldest universities and degrees employers recognise everywhere. The big advantage: **most bachelor's degrees take 3 years and master's degrees just one**, saving you time and money.

### Why the UK?
- Research-led Russell Group universities with a global reputation.
- Intensive programmes, shorter than in most countries.
- Large Arab and Muslim communities, mosques and halal food in major university cities.
- Work up to **20 hours a week** during degree-level study and full time in official vacations.
- **Graduate Route visa**: 18 months for applications from 1 January 2027, and 3 years for PhD graduates.

### Estimated costs
- Tuition: around **£18,000 – £38,000** a year depending on university and course (medicine is higher).
- Living costs: around **£1,100 – £1,500** a month, more in London.

### Typical entry requirements
- High school or bachelor's results at the required level, or a Foundation year.
- An English test such as IELTS Academic (usually 6.0 – 7.0).
- A personal statement and a valid passport.

**Popular student cities:** London, Manchester, Edinburgh, Birmingham, Leeds, Bristol.`,
  },
  {
    key: 'destination.au',
    sortOrder: 21,
    titleAr: 'ادرس في أستراليا',
    titleEn: 'Study in Australia',
    bodyAr: `جامعات مصنفة بين الأفضل عالمياً، ومدن تتصدر قوائم جودة الحياة، وفرص عمل قوية بعد التخرج. أستراليا خيار مثالي لمن يبحث عن تعليم متميز وتجربة حياة مختلفة.

### لماذا أستراليا؟
- جامعات مجموعة الثماني (Go8) البحثية بين أفضل جامعات العالم.
- العمل حتى **48 ساعة كل أسبوعين** أثناء الدراسة، ودوام كامل في العطلات.
- **تأشيرة الخريجين (485)**: سنتان بعد البكالوريوس أو الماجستير الدراسي، و3 سنوات بعد الماجستير البحثي أو الدكتوراه، مع مدد إضافية في المناطق الإقليمية.
- مدن آمنة متعددة الثقافات مثل ملبورن وسيدني وبريسبان وبيرث.

### تكاليف تقديرية
- الرسوم الدراسية: نحو **35,000 – 55,000 دولار أسترالي** سنوياً حسب الجامعة والتخصص.
- المعيشة: نحو **2,000 – 2,800 دولار أسترالي** شهرياً.

### متطلبات القبول المعتادة
- الثانوية العامة أو البكالوريوس مع ترجمة معتمدة.
- اختبار لغة مثل IELTS Academic (غالباً 6.5) أو PTE Academic.
- استيفاء شرط الطالب الحقيقي (Genuine Student) وإثبات القدرة المالية أو كفالة جهة الابتعاث.

**أشهر المدن الدراسية:** ملبورن، سيدني، بريسبان، بيرث، أديلايد، كانبرا.`,
    bodyEn: `World-class universities, cities that top global liveability rankings and strong career prospects after graduation. Australia is ideal if you want an outstanding education and a different way of life.

### Why Australia?
- Group of Eight (Go8) research universities among the best in the world.
- Work up to **48 hours per fortnight** during study and full time in breaks.
- **Temporary Graduate visa (485)**: 2 years after a bachelor's or coursework master's, 3 years after a research master's or PhD, with extra time in regional areas.
- Safe, multicultural cities such as Melbourne, Sydney, Brisbane and Perth.

### Estimated costs
- Tuition: around **AUD 35,000 – 55,000** a year depending on university and course.
- Living costs: around **AUD 2,000 – 2,800** a month.

### Typical entry requirements
- High school or bachelor's results with certified translations.
- An English test such as IELTS Academic (often 6.5) or PTE Academic.
- Meeting the Genuine Student requirement and showing funds or sponsorship.

**Popular student cities:** Melbourne, Sydney, Brisbane, Perth, Adelaide, Canberra.`,
  },
  {
    key: 'destination.nz',
    sortOrder: 22,
    titleAr: 'ادرس في نيوزيلندا',
    titleEn: 'Study in New Zealand',
    bodyAr: `جامعات حكومية مصنفة عالمياً، وطبيعة خلابة، وبلد من أكثر دول العالم أماناً وترحيباً بالطلاب. نيوزيلندا وجهة ذكية بتكاليف أقل من كثير من الوجهات المنافسة.

### لماذا نيوزيلندا؟
- جامعاتها الثماني كلها حكومية ومصنفة دولياً.
- بيئة آمنة وهادئة تساعد على التركيز، ومجتمع مرحّب بالطلاب الدوليين.
- العمل حتى **25 ساعة أسبوعياً** أثناء الدراسة، ودوام كامل في العطلات.
- **تأشيرة عمل بعد التخرج** تصل إلى 3 سنوات حسب المؤهل ومدة الدراسة.
- برامج تأسيسية ودورات لغة ملحقة بالجامعات تمهّد للقبول الأكاديمي.

### تكاليف تقديرية
- الرسوم الدراسية: نحو **30,000 – 50,000 دولار نيوزيلندي** سنوياً حسب الجامعة والتخصص.
- المعيشة: نحو **1,700 – 2,300 دولار نيوزيلندي** شهرياً.

### متطلبات القبول المعتادة
- المؤهل الدراسي مترجماً (ثانوية عامة أو شهادة جامعية).
- اختبار لغة مثل IELTS أو TOEFL أو PTE، أو دورة لغة قبل البدء.
- إثبات مالي لتكاليف الدراسة والمعيشة، وفحص طبي وتأمين صحي.

**أشهر المدن الدراسية:** أوكلاند، ويلينغتون، كرايستشيرش، دنيدن، هاملتون.`,
    bodyEn: `Internationally ranked public universities, breathtaking nature and one of the safest, most welcoming countries in the world. New Zealand is a smart choice at a lower cost than many competing destinations.

### Why New Zealand?
- All eight universities are public and internationally ranked.
- A safe, calm environment that helps you focus, and a welcoming community.
- Work up to **25 hours a week** during study and full time in scheduled breaks.
- **Post-study work visa** of up to 3 years depending on your qualification and length of study.
- Foundation programmes and English courses linked to universities as a pathway to admission.

### Estimated costs
- Tuition: around **NZD 30,000 – 50,000** a year depending on university and course.
- Living costs: around **NZD 1,700 – 2,300** a month.

### Typical entry requirements
- Translated academic qualifications (high school or university).
- An English test such as IELTS, TOEFL or PTE, or an English course before you start.
- Proof of funds for tuition and living costs, a medical check and health insurance.

**Popular student cities:** Auckland, Wellington, Christchurch, Dunedin, Hamilton.`,
  },
];

/**
 * إعدادات مؤقتة من الموقع القديم (قرار المالك 2026-12-13: تُستعمل الآن وتُعدَّل لاحقاً من
 * الإعدادات). تُملأ الحقول الفارغة فقط.
 */
export const SITE_SETTINGS = {
  contact: {
    email: 'admissions@afaq-global.amrodev.com',
    phone: '+966 50 876 5432',
    whatsapp: '+966 50 876 5432',
    addressAr: 'المملكة العربية السعودية، الرياض، طريق الملك فهد، برج الفيصلية، الطابق 14',
    addressEn: 'Al Faisaliah Tower, 14th Floor, King Fahd Road, Riyadh, Saudi Arabia',
    hoursAr: 'الأحد إلى الخميس: 9:00 صباحاً – 6:00 مساءً (توقيت مكة)',
    hoursEn: 'Sunday to Thursday: 9:00 AM – 6:00 PM (GMT+3)',
  },
  seo: {
    titleAr: 'آفاق العالمية | القبول الجامعي في بريطانيا وأستراليا ونيوزيلندا',
    titleEn: 'Afaq Global | University admission in the UK, Australia & NZ',
    descriptionAr:
      'تقديم مجاني لأفضل جامعات بريطانيا وأستراليا ونيوزيلندا، مع مستشار يرافقك من اختيار التخصص حتى القبول والتأشيرة والوصول.',
    descriptionEn:
      'Free applications to leading universities in the UK, Australia and New Zealand, with a counselor from choosing your course to your offer, visa and arrival.',
  },
} as const;

const BASE_POSTS: PostSeed[] = [
  {
    kind: 'page',
    slug: 'about',
    titleAr: 'من نحن',
    titleEn: 'About us',
    summaryAr:
      'آفاق العالمية للخدمات التعليمية: نرافق الطلاب العرب إلى أفضل جامعات بريطانيا وأستراليا ونيوزيلندا.',
    summaryEn:
      'Afaq Global Education Services guides Arab students to leading universities in the UK, Australia and New Zealand.',
    bodyAr: `## رسالتنا
أن يصل كل طالب إلى الجامعة التي تناسب طموحه، بقرار مبني على معلومات واضحة، وبتجربة تقديم خالية من التعقيد والرسوم الخفية.

## من نحن
**آفاق العالمية للخدمات التعليمية والقبولات الجامعية** فريق من المستشارين المتخصصين في ثلاث وجهات دراسية نعرفها جيداً: **المملكة المتحدة وأستراليا ونيوزيلندا**. نعمل مع الطالب وأسرته خطوة بخطوة، من اختيار التخصص حتى الاستقرار في مدينة الدراسة.

## ما الذي يميزنا
- **التقديم للجامعات مجاني** للطالب بالكامل.
- **مستشار مخصص** يتابع ملفك من البداية حتى الوصول.
- **بوابة طالب إلكترونية** تتابع منها طلبك ومستنداتك ورسائلك في أي وقت.
- **وضوح في التكاليف**: نعرض الرسوم الدراسية وتكاليف المعيشة قبل أن تقرر.
- **خدمات ما بعد القبول اختيارية** بأسعار معلنة مسبقاً، تختار منها ما تحتاجه فقط.

## قيمنا
الأمانة في النصيحة، والسرعة في المتابعة، واحترام خصوصية الطالب وبياناته.

هل لديك سؤال؟ [احجز استشارة مجانية](/consultation) وسيتواصل معك أحد مستشارينا.`,
    bodyEn: `## Our mission
To help every student reach the university that fits their ambitions, with decisions based on clear information and an application process free of hassle and hidden fees.

## Who we are
**Afaq Global Education & University Placements** is a team of counselors specialising in three study destinations we know inside out: **the United Kingdom, Australia and New Zealand**. We work with students and their families step by step, from choosing a course to settling into their new city.

## What sets us apart
- **Applying to universities is completely free** for students.
- **A dedicated counselor** follows your file from start to arrival.
- **An online student portal** to track your application, documents and messages at any time.
- **Clear costs**: we show tuition and living costs before you decide.
- **Optional post-offer services** with published prices; you choose only what you need.

## Our values
Honest advice, fast follow-up and respect for every student's privacy and data.

Have a question? [Book a free consultation](/en/consultation) and one of our counselors will be in touch.`,
  },
  {
    kind: 'page',
    slug: 'services',
    titleAr: 'خدماتنا',
    titleEn: 'Our services',
    summaryAr:
      'التقديم للجامعات مجاني بالكامل، وباقات اختيارية بعد القبول للتأشيرة والسكن والاستقبال والاستقرار.',
    summaryEn:
      'Free university applications, plus optional post-offer packages for visas, housing, airport pickup and settling in.',
    bodyAr: `## خدمات القبول الجامعي (مجانية)
لا نتقاضى من الطالب أي أتعاب مقابل هذه الخدمات، فعمولتنا تدفعها الجامعة مباشرة ولا تُضاف إلى رسومك الدراسية:
- استشارة أكاديمية ومطابقة التخصص مع مؤهلاتك وميزانيتك ومتطلبات جهة الابتعاث إن وُجدت.
- مراجعة المستندات والسيرة الذاتية وخطاب الدافع.
- التقديم الرسمي للجامعات ومتابعة لجنة القبول.
- متابعة القبول المشروط حتى النهائي، ودعم إصدار خطاب CAS في بريطانيا أو CoE في أستراليا.

## خدمات ما بعد القبول (اختيارية)
بعد صدور قبولك تختار ما تحتاجه فقط، بأسعار نعلنها لك قبل الطلب:
- **ملف التأشيرة**: تدقيق كشوف الحساب والضمان المالي، وحجز موعد البصمة، وتجهيز الاستمارة والتأمين الصحي الإلزامي.
- **السكن**: حجز سكن جامعي رسمي أو استوديو خاص موثوق أو إقامة مع عائلة.
- **الاستقبال**: استقبال من المطار وتوصيل حتى باب السكن.
- **الاستقرار**: المساعدة في شريحة الاتصال والحساب البنكي وبطاقة المواصلات الطلابية.
- **الترجمة المعتمدة** للشهادات والوثائق.

> **لطلبة الابتعاث الحكومي:** كثير من جهات الابتعاث تغطي رسوم التأشيرة والتأمين الصحي وتذاكر السفر. نساعدك في التحقق مما تغطيه جهتك قبل أي مصروف.

[ابدأ باستشارة مجانية](/consultation)`,
    bodyEn: `## University admission services (free)
Students pay no fees for these services: our commission is paid directly by the university and is not added to your tuition.
- Academic advice matching your course to your qualifications, budget and any sponsor requirements.
- Review of your documents, CV and personal statement.
- Official submission to universities and follow-up with admissions.
- Support from conditional to unconditional offer, and with your CAS (UK) or CoE (Australia).

## Post-offer services (optional)
Once you have your offer, choose only what you need, at prices we share before you order:
- **Visa file**: checking bank statements and financial guarantees, booking biometrics, preparing the form and mandatory health cover.
- **Housing**: official university halls, a trusted private studio or a homestay.
- **Arrival**: airport pickup and transfer to your door.
- **Settling in**: help with a local SIM, bank account and student transport card.
- **Certified translation** of certificates and documents.

> **Government-sponsored students:** many sponsors cover visa fees, health cover and flights. We help you check what yours covers before you spend anything.

[Start with a free consultation](/en/consultation)`,
  },
  {
    kind: 'page',
    slug: 'faq',
    titleAr: 'الأسئلة الشائعة',
    titleEn: 'Frequently asked questions',
    summaryAr: 'إجابات مختصرة عن الرسوم والقبول واللغة والتأشيرة والعمل أثناء الدراسة.',
    summaryEn:
      'Quick answers about fees, admission, English tests, visas and working while you study.',
    bodyAr: `### هل خدمة التقديم مجانية فعلاً؟
نعم. لا ندفّعك أي أتعاب مقابل التقديم للجامعات ومتابعة القبول؛ عمولتنا تدفعها الجامعة مباشرة، ورسومك الدراسية هي نفسها لو تقدمت بنفسك. خدمات ما بعد القبول مثل السكن والاستقبال اختيارية، وأسعارها معلنة قبل الطلب.

### متى أبدأ التقديم؟
يُفضَّل قبل موعد البدء بستة إلى تسعة أشهر، خاصة للتخصصات المطلوبة والجامعات الكبرى. مواعيد البدء الرئيسية: سبتمبر ويناير في بريطانيا، وفبراير ويوليو في أستراليا ونيوزيلندا.

### لا أملك شهادة IELTS بعد، هل أستطيع التقديم؟
نعم في كثير من الحالات. يمكن الحصول على قبول مشروط بتقديم نتيجة اللغة لاحقاً، أو البدء بدورة لغة أو سنة تأسيسية تابعة للجامعة.

### ما المستندات المطلوبة؟
عادة: جواز السفر، والشهادات وكشوف الدرجات مع ترجمتها، ونتيجة اختبار اللغة، والسيرة الذاتية، وخطاب الدافع، وخطابات التوصية للدراسات العليا. ترفعها كلها من بوابتك.

### هل يمكنني العمل أثناء الدراسة؟
نعم ضمن حدود التأشيرة: حتى 20 ساعة أسبوعياً في بريطانيا، و48 ساعة كل أسبوعين في أستراليا، و25 ساعة أسبوعياً في نيوزيلندا، مع دوام كامل في العطلات.

### هل أستطيع العمل بعد التخرج؟
نعم. بريطانيا: 18 شهراً عبر Graduate Route لمن يتقدم من يناير 2027 (3 سنوات للدكتوراه). أستراليا: سنتان إلى 3 سنوات عبر تأشيرة 485. نيوزيلندا: حتى 3 سنوات حسب المؤهل.

### كيف أتابع طلبي؟
من بوابة الطالب: ترى حالة كل طلب ومستنداتك ورسائلك مع مستشارك، وتصلك التنبيهات بالبريد وتيليجرام.

### هل تساعدون طلاب الابتعاث؟
نعم. نساعدك في اختيار جامعة وتخصص ضمن قائمة جهة ابتعاثك وفي تجهيز ما تطلبه من مستندات.

لم تجد إجابتك؟ [احجز استشارة مجانية](/consultation).`,
    bodyEn: `### Is applying through you really free?
Yes. We charge you nothing to apply to universities and follow up your offers; our commission is paid directly by the university, and your tuition is the same as if you applied yourself. Post-offer services such as housing and airport pickup are optional, with prices shared before you order.

### When should I apply?
Ideally six to nine months before your start date, especially for competitive courses and top universities. Main intakes are September and January in the UK, and February and July in Australia and New Zealand.

### I don't have IELTS yet. Can I still apply?
Often, yes. You can receive a conditional offer and submit your English result later, or start with a university-linked English course or foundation year.

### Which documents do I need?
Usually: passport, certificates and transcripts with translations, English test result, CV, personal statement and, for postgraduate study, references. You upload them all in your portal.

### Can I work while studying?
Yes, within visa limits: up to 20 hours a week in the UK, 48 hours per fortnight in Australia and 25 hours a week in New Zealand, with full-time work during breaks.

### Can I work after graduating?
Yes. UK: 18 months on the Graduate Route for applications from January 2027 (3 years for PhDs). Australia: 2 to 3 years on the 485 visa. New Zealand: up to 3 years depending on your qualification.

### How do I track my application?
In the student portal: see the status of each application, your documents and messages with your counselor, with email and Telegram alerts.

### Do you help sponsored students?
Yes. We help you choose a university and course on your sponsor's approved list and prepare the documents they require.

Can't find your answer? [Book a free consultation](/en/consultation).`,
  },
  {
    kind: 'page',
    slug: 'terms',
    titleAr: 'الشروط والأحكام',
    titleEn: 'Terms and conditions',
    summaryAr: 'شروط استخدام موقع آفاق العالمية وخدماتها.',
    summaryEn: 'Terms for using the Afaq Global website and services.',
    alwaysDraft: true,
    bodyAr: `> **مسودة أولية**: تُراجع قانونياً قبل النشر.

## 1. نطاق الخدمة
تقدم آفاق العالمية خدمات الإرشاد الأكاديمي والتقديم للجامعات ومتابعة القبول، وخدمات اختيارية بعد القبول. قرار القبول ومنح التأشيرة يعود للجامعة والجهات الحكومية المختصة وحدها، ولا نضمن نتيجة أي منهما.

## 2. الرسوم
التقديم للجامعات مجاني للطالب، وعمولة آفاق العالمية تدفعها الجامعة. خدمات ما بعد القبول اختيارية، وتُعلن أسعارها وشروط استردادها كتابياً قبل الطلب. الرسوم الدراسية والعربون ورسوم التأشيرة تُدفع للجهات المعنية مباشرة.

## 3. مسؤولية الطالب
يلتزم الطالب بصحة المعلومات والمستندات التي يقدمها، وتقديم الوثائق المطلوبة في مواعيدها. تقديم مستندات غير صحيحة قد يؤدي إلى رفض الطلب أو إلغاء القبول.

## 4. المعلومات على الموقع
نحرص على دقة المعلومات عن الجامعات والرسوم والتأشيرات، لكنها إرشادية وقد تتغير؛ المرجع النهائي هو الموقع الرسمي للجامعة والجهة الحكومية.

## 5. الخصوصية
نعالج بياناتك وفق [سياسة الخصوصية](/privacy)، ولا نشاركها إلا مع الجامعات والجهات اللازمة لتنفيذ طلبك.

## 6. التواصل
لأي استفسار عن هذه الشروط تواصل معنا عبر بيانات التواصل في الموقع.`,
    bodyEn: `> **Initial draft**: to be legally reviewed before publishing.

## 1. Scope of service
Afaq Global provides academic guidance, university applications and offer follow-up, plus optional post-offer services. Admission and visa decisions rest solely with universities and the relevant government authorities, and we do not guarantee either outcome.

## 2. Fees
Applying to universities is free for students; Afaq Global's commission is paid by the university. Post-offer services are optional; their prices and refund terms are confirmed in writing before you order. Tuition, deposits and visa fees are paid directly to the relevant bodies.

## 3. Student responsibilities
Students must provide accurate information and genuine documents on time. Incorrect documents may lead to rejection or withdrawal of an offer.

## 4. Information on this website
We work to keep information on universities, fees and visas accurate, but it is for guidance and may change; the official university or government website is the final reference.

## 5. Privacy
We process your data under our [privacy policy](/en/privacy) and share it only with universities and bodies needed to handle your application.

## 6. Contact
For any question about these terms, contact us using the details on this website.`,
  },
  {
    kind: 'article',
    slug: 'uk-graduate-route-2027',
    titleAr: 'تأشيرة الخريجين في بريطانيا تصبح 18 شهراً من يناير 2027: ماذا يعني ذلك لك؟',
    titleEn: 'The UK Graduate Route becomes 18 months from January 2027: what it means for you',
    summaryAr:
      'بريطانيا تختصر تأشيرة العمل بعد التخرج من سنتين إلى 18 شهراً لمن يتقدم من 1 يناير 2027. إليك التفاصيل وكيف تخطط لها.',
    summaryEn:
      'The UK is cutting post-study work from two years to 18 months for applications from 1 January 2027. Here are the details and how to plan.',
    bodyAr: `أعلنت الحكومة البريطانية اختصار مدة **تأشيرة الخريجين (Graduate Route)** من سنتين إلى **18 شهراً** لطلبات البكالوريوس والماجستير المقدَّمة من **1 يناير 2027**. أما حملة الدكتوراه فتبقى مدتهم **3 سنوات**.

## من يتأثر؟
- من يتقدم بطلب تأشيرة الخريجين في 1 يناير 2027 أو بعده.
- من قدّم طلبه قبل هذا التاريخ يحصل على المدة السابقة (سنتان).

## هل ما زالت بريطانيا خياراً جيداً؟
نعم، لأسباب واضحة:
- **الماجستير في سنة واحدة** يعني أنك تدخل سوق العمل أسرع وبتكلفة أقل من معظم الوجهات.
- 18 شهراً وقت كافٍ لاكتساب خبرة عملية دولية أو الانتقال إلى تأشيرة عمل ماهر إذا وجدت وظيفة مؤهلة.
- شهادة الجامعة البريطانية تبقى من أقوى الشهادات عند أصحاب العمل في الخليج والعالم.

## كيف تخطط؟
1. اختر تخصصاً مطلوباً في سوق العمل، وابحث عن برامج فيها تدريب عملي أو سنة في الصناعة.
2. ابدأ البحث عن العمل في الفصل الأخير من دراستك، لا بعد التخرج.
3. إن كان العمل بعد التخرج أولوية، قارن مع أستراليا (سنتان إلى 3 سنوات) ونيوزيلندا (حتى 3 سنوات).

مستشارونا يساعدونك على اختيار الوجهة والتخصص الأنسب لخطتك المهنية. [احجز استشارة مجانية](/consultation).

*المصدر: إعلانات وزارة الداخلية البريطانية حول تعديل قواعد الهجرة (أكتوبر 2025). تحقق دائماً من موقع gov.uk قبل التقديم.*`,
    bodyEn: `The UK government has shortened the **Graduate Route** visa from two years to **18 months** for bachelor's and master's graduates who apply from **1 January 2027**. PhD graduates keep **3 years**.

## Who is affected?
- Anyone applying for the Graduate visa on or after 1 January 2027.
- Applications made before that date keep the previous two-year length.

## Is the UK still a good choice?
Yes, for clear reasons:
- **One-year master's degrees** get you into the job market faster and at lower cost than most destinations.
- 18 months is enough to gain international work experience or switch to a Skilled Worker visa if you land a qualifying job.
- A UK degree remains one of the strongest credentials with employers in the Gulf and worldwide.

## How to plan
1. Choose a course in demand, ideally with a placement or year in industry.
2. Start your job search in your final term, not after graduation.
3. If post-study work is a priority, compare Australia (2 to 3 years) and New Zealand (up to 3 years).

Our counselors can help you pick the destination and course that fit your career plan. [Book a free consultation](/en/consultation).

*Source: UK Home Office announcements on immigration rule changes (October 2025). Always check gov.uk before applying.*`,
  },
  {
    kind: 'article',
    slug: 'uk-australia-or-new-zealand',
    titleAr: 'بريطانيا أم أستراليا أم نيوزيلندا؟ دليلك لاختيار وجهة الدراسة',
    titleEn: 'UK, Australia or New Zealand? Your guide to choosing where to study',
    summaryAr:
      'مقارنة سريعة بين الوجهات الثلاث في مدة الدراسة والتكاليف والعمل أثناء الدراسة وبعدها، لتختار ما يناسبك.',
    summaryEn:
      'A quick comparison of the three destinations on course length, costs and work rights during and after study, so you can choose with confidence.',
    bodyAr: `اختيار الدولة قرار يسبق اختيار الجامعة. إليك مقارنة مختصرة تساعدك على البدء.

## مدة الدراسة
- **بريطانيا**: البكالوريوس 3 سنوات غالباً (4 في اسكتلندا)، والماجستير سنة واحدة.
- **أستراليا**: البكالوريوس 3 – 4 سنوات، والماجستير سنة ونصف إلى سنتين.
- **نيوزيلندا**: البكالوريوس 3 – 4 سنوات، والماجستير سنة إلى سنتين.

## التكاليف التقديرية سنوياً
- **بريطانيا**: الرسوم نحو 18,000 – 38,000 جنيه، والمعيشة نحو 1,100 – 1,500 جنيه شهرياً.
- **أستراليا**: الرسوم نحو 35,000 – 55,000 دولار أسترالي، والمعيشة نحو 2,000 – 2,800 شهرياً.
- **نيوزيلندا**: الرسوم نحو 30,000 – 50,000 دولار نيوزيلندي، والمعيشة نحو 1,700 – 2,300 شهرياً.

## العمل أثناء الدراسة وبعدها
- **بريطانيا**: 20 ساعة أسبوعياً، ثم 18 شهراً بعد التخرج (للطلبات من يناير 2027).
- **أستراليا**: 48 ساعة كل أسبوعين، ثم سنتان إلى 3 سنوات عبر تأشيرة 485.
- **نيوزيلندا**: 25 ساعة أسبوعياً، ثم حتى 3 سنوات حسب المؤهل.

## أي وجهة تناسبك؟
- **اختر بريطانيا** إن كان الوقت والتكلفة الإجمالية أولوية، أو تريد ماجستيراً في سنة.
- **اختر أستراليا** إن كانت الخبرة العملية بعد التخرج أولوية، وتحب المدن الكبيرة النابضة.
- **اختر نيوزيلندا** إن كنت تبحث عن بيئة هادئة وآمنة بتكاليف أقل.

كل ملف مختلف، ومستشارونا يقارنون لك الخيارات حسب معدلك وميزانيتك وتخصصك. [احجز استشارة مجانية](/consultation).

*الأرقام تقديرية وتتغير؛ المرجع النهائي هو موقع الجامعة والجهة الحكومية.*`,
    bodyEn: `Choosing a country comes before choosing a university. Here is a short comparison to get you started.

## Course length
- **UK**: bachelor's usually 3 years (4 in Scotland), master's one year.
- **Australia**: bachelor's 3 – 4 years, master's 1.5 to 2 years.
- **New Zealand**: bachelor's 3 – 4 years, master's 1 to 2 years.

## Estimated yearly costs
- **UK**: tuition around £18,000 – £38,000; living around £1,100 – £1,500 a month.
- **Australia**: tuition around AUD 35,000 – 55,000; living around AUD 2,000 – 2,800 a month.
- **New Zealand**: tuition around NZD 30,000 – 50,000; living around NZD 1,700 – 2,300 a month.

## Work during and after study
- **UK**: 20 hours a week, then 18 months after graduation (applications from January 2027).
- **Australia**: 48 hours per fortnight, then 2 to 3 years on the 485 visa.
- **New Zealand**: 25 hours a week, then up to 3 years depending on your qualification.

## Which one suits you?
- **Choose the UK** if total time and cost matter most, or you want a one-year master's.
- **Choose Australia** if post-study work experience is your priority and you love big, vibrant cities.
- **Choose New Zealand** if you want a calm, safe environment at a lower cost.

Every profile is different, and our counselors compare the options against your grades, budget and course. [Book a free consultation](/en/consultation).

*Figures are estimates and change; the university and government websites are the final reference.*`,
  },
];

/** الصفحات والمقالان الأولان ثم دفعة مقالات النمو (articles.ts) */
export const SITE_POSTS: PostSeed[] = [...BASE_POSTS, ...SEO_ARTICLES];
