import type { PostSeed } from './site.js';

/**
 * الدفعة الأولى من مقالات النمو (خطة docs/seo/content-plan.md، ديسمبر 2026).
 * كل رقم هنا من مصدر رسمي مذكور في آخر المقال، تحقّقنا منه في 2026-12-14:
 * - بريطانيا (gov.uk): رسوم التأشيرة £558، رسوم الصحة £776 سنوياً، المعيشة £1,570 لندن و£1,203
 *   خارجها شهرياً لـ 9 أشهر للطلبات من 30 نوفمبر 2026، 28 يوماً متتالية، التقديم قبل 6 أشهر.
 * - أستراليا (Home Affairs/Study Australia): رسوم 500 = AUD 2,500 منذ 1 يوليو 2026،
 *   المعيشة AUD 29,710 سنوياً، 48 ساعة كل أسبوعين.
 * - نيوزيلندا (immigration.govt.nz): الرسوم من NZD 850، المعيشة NZD 20,000 سنوياً، 25 ساعة أسبوعياً.
 * - UCAS: 3 أسئلة، 350 حرفاً على الأقل لكل سؤال و4,000 للمجموع؛ مواعيد 2027: 15 أكتوبر 2026 و13 يناير 2027.
 * - Chevening: التقديم أغسطس إلى أكتوبر، الدراسة سبتمبر/أكتوبر من العام التالي.
 * لا إحصاءات ولا شهادات مختلقة. الروابط الداخلية بالعربية بلا بادئة، وبالإنجليزية تحت /en.
 */
export const SEO_ARTICLES: PostSeed[] = [
  {
    kind: 'article',
    slug: 'uk-student-visa-guide',
    titleAr: 'تأشيرة الطالب البريطانية 2027: الشروط والتكاليف خطوة بخطوة',
    titleEn: 'UK Student visa 2027: requirements and costs, step by step',
    summaryAr:
      'كل ما تحتاجه لتأشيرة الدراسة في بريطانيا: خطاب CAS، المبلغ المطلوب في حسابك بعد زيادة نوفمبر 2026، الرسوم، ومتى تقدّم.',
    summaryEn:
      'Everything you need for a UK Student visa: your CAS, the funds rule after the November 2026 increase, the fees and when to apply.',
    bodyAr: `حصلت على قبول من جامعة بريطانية؟ مبروك! الخطوة التالية هي **تأشيرة الطالب (Student visa)**. الخبر الجيد أن شروطها واضحة ومكتوبة، وإذا جهّزت ملفك مبكراً فالطريق سهل.

## الشروط الأساسية
- **خطاب CAS** (تأكيد القبول للدراسة) من جامعتك، يصلك بعد أن يصبح قبولك نهائياً وتدفع العربون إن طُلب.
- **مستوى إنجليزي** مناسب: B2 على الأقل لدراسة البكالوريوس وما فوقها، والجامعة تحدد الاختبار والدرجة المقبولة.
- **إثبات القدرة المالية**: رسوم السنة الأولى غير المدفوعة، ومصاريف المعيشة (التفاصيل أدناه).
- **جواز سفر ساري** وصور ومستندات الشهادات التي اعتمدت عليها الجامعة.

## كم يجب أن يكون في حسابك؟
للطلبات المقدَّمة من **30 نوفمبر 2026** ارتفع مبلغ المعيشة المطلوب:
- **في لندن**: £1,570 شهرياً.
- **خارج لندن**: £1,203 شهرياً.

يُحسب المبلغ لمدة تصل إلى **9 أشهر**، أي نحو £14,130 في لندن و£10,827 خارجها، **إضافة** إلى رسوم السنة الأولى المتبقية. ويجب أن يبقى المال في الحساب **28 يوماً متتالية** على الأقل، وأن ينتهي هذا الكشف خلال 31 يوماً قبل تقديم الطلب.

**ملاحظة لطلاب الخليج:** مواطنو البحرين والكويت وعُمان وقطر والإمارات (وتونس) ضمن قائمة «الترتيبات المميزة»، فلا يُطلب منهم عادةً إرفاق كشف الحساب مع الطلب. لكن يجب أن يملكوا المبلغ فعلاً، وقد تطلبه السفارة في أي وقت. القائمة تتغير، فتحقق منها قبل التقديم.

## الرسوم الحكومية
- **رسوم الطلب من خارج بريطانيا**: £558.
- **رسوم الصحة (IHS)**: £776 عن كل سنة من مدة التأشيرة، وتمنحك العلاج في الخدمة الصحية الوطنية NHS.

## متى تقدّم وكم تنتظر؟
- يمكنك التقديم قبل بداية الدراسة بـ **6 أشهر** كحد أقصى.
- يصدر القرار عادةً خلال **3 أسابيع** من موعد البصمات، وتتوفر خدمة أسرع برسوم إضافية.
- نصيحتنا: لا تؤجل. اطلب الـ CAS مبكراً، وجهّز كشف الحساب قبل موعده بوقت كافٍ.

## العمل أثناء الدراسة وبعدها
- حتى **20 ساعة أسبوعياً** أثناء الفصول لطلاب البكالوريوس وما فوق، ودوام كامل في العطل الرسمية.
- بعد التخرج: **تأشيرة الخريجين 18 شهراً** للطلبات من يناير 2027. اقرأ [مقالنا عن التغيير](/articles/uk-graduate-route-2027).

## أخطاء شائعة تؤخر التأشيرة
1. كشف حساب لم يمر عليه 28 يوماً كاملة، أو انخفض الرصيد يوماً واحداً تحت المطلوب.
2. اختلاف الأسماء أو الأرقام بين الـ CAS والجواز والشهادات.
3. التقديم قبل وصول الـ CAS أو بعد انتهاء صلاحيته.

## كيف نساعدك؟
نراجع ملفك كاملاً قبل التقديم، ونتابع مع الجامعة حتى يصلك الـ CAS، ونرتب معك المستندات المالية حسب حالتك. ابدأ من [تخصصات بريطانيا](/programs?country=GB) أو تعرّف على [الدراسة في بريطانيا](/destinations/gb)، و[احجز استشارة مجانية](/consultation) متى شئت.

*المصادر: موقع الحكومة البريطانية gov.uk (صفحات تأشيرة الطالب، والمبلغ المطلوب، ورسوم الصحة)، ومجلس شؤون الطلاب الدوليين UKCISA حول تعديلات القواعد في سبتمبر 2026. الأرقام بتاريخ ديسمبر 2026، فتحقق دائماً من gov.uk قبل التقديم.*`,
    bodyEn: `Got an offer from a UK university? Congratulations! Next comes the **Student visa**. The good news: the rules are clear and written down, and if you prepare early the process is straightforward.

## The core requirements
- A **CAS** (Confirmation of Acceptance for Studies) from your university, issued once your offer is unconditional and any deposit is paid.
- **English** at B2 or above for degree-level study; your university sets the accepted test and score.
- **Proof of funds**: any unpaid first-year tuition plus living costs (details below).
- A **valid passport** and the qualification documents your university relied on.

## How much money do you need?
For applications made on or after **30 November 2026**, the living-cost amounts went up:
- **In London**: £1,570 a month.
- **Outside London**: £1,203 a month.

You show this for up to **9 months**, about £14,130 in London or £10,827 elsewhere, **on top of** any first-year tuition still owed. The money must be held for **28 consecutive days**, and that period must end within 31 days of your application.

**A note for Gulf students:** nationals of Bahrain, Kuwait, Oman, Qatar and the UAE (and Tunisia) are on the "differentiation arrangements" list, so they usually do not need to upload bank statements with the application. They must still hold the money, and the Home Office can ask for evidence at any time. The list changes, so check it before you apply.

## Government fees
- **Application fee from outside the UK**: £558.
- **Immigration Health Surcharge (IHS)**: £776 for each year of your visa, giving you access to the NHS.

## When to apply and how long it takes
- You can apply up to **6 months** before your course starts.
- Decisions usually take about **3 weeks** after your biometrics appointment; faster services cost extra.
- Our advice: do not wait. Chase your CAS early and line up your bank statement well ahead of time.

## Working during and after your studies
- Up to **20 hours a week** in term time at degree level, full time during official vacations.
- After graduation: the **Graduate Route is 18 months** for applications from January 2027. Read [our article on the change](/en/articles/uk-graduate-route-2027).

## Common mistakes that delay visas
1. A bank statement that does not cover a full 28 days, or a balance that dips below the required amount for a single day.
2. Names or numbers that do not match across the CAS, passport and certificates.
3. Applying before the CAS arrives, or after it has expired.

## How we help
We review your whole file before you apply, follow up with the university until your CAS arrives and plan the financial documents around your situation. Start with [UK courses](/en/programs?country=GB) or read about [studying in the UK](/en/destinations/gb), and [book a free consultation](/en/consultation) whenever you are ready.

*Sources: gov.uk (Student visa, Money you need, Healthcare surcharge) and UKCISA on the September 2026 rule changes. Figures as of December 2026; always check gov.uk before applying.*`,
  },
  {
    kind: 'article',
    slug: 'australia-student-visa-500',
    titleAr: 'تأشيرة الطالب الأسترالية (500): الشروط والتكاليف في 2027',
    titleEn: 'Australian Student visa (subclass 500): requirements and costs for 2027',
    summaryAr:
      'دليل عملي لتأشيرة الدراسة في أستراليا: خطاب CoE، شرط الطالب الحقيقي، التأمين الصحي OSHC، المبلغ المطلوب والرسوم الجديدة.',
    summaryEn:
      'A practical guide to the Australian Student visa: your CoE, the Genuine Student requirement, OSHC health cover, the funds you need and the new fee.',
    bodyAr: `أستراليا من أكثر الوجهات جذباً للطلاب العرب: جامعات قوية، ومدن نابضة، وفرص عمل بعد التخرج. وبوابتك إليها **تأشيرة الطالب (Subclass 500)**.

## ما الذي تحتاجه؟
- **خطاب CoE** (تأكيد التسجيل) من الجامعة بعد قبول العرض ودفع العربون، ويجب أن يبقى سارياً حتى صدور القرار.
- **شرط الطالب الحقيقي (Genuine Student)**: تجيب عن أسئلة تشرح ظروفك وسبب اختيار التخصص والجامعة وما تخطط له بعد الدراسة. هذا الشرط حلّ محل اختبار GTE القديم، والإجابات الصادقة المترابطة هي الأهم.
- **تأمين صحي للطلاب (OSHC)** يغطي مدة إقامتك كلها، ما لم تنطبق عليك إعفاءات محددة.
- **مستوى إنجليزي** حسب متطلبات الجامعة ووزارة الشؤون الداخلية.

## القدرة المالية
عليك أن تثبت أنك تغطي:
- **مصاريف المعيشة**: AUD 29,710 للسنة للطالب نفسه (الرقم المعتمد منذ مايو 2024).
- **رسوم السنة الأولى** الدراسية.
- **تكاليف السفر**.

وتُضاف مبالغ أخرى إن رافقك الزوج أو الأبناء.

## الرسوم الحكومية
رسوم طلب التأشيرة **AUD 2,500** للمتقدم الرئيسي للطلبات المقدَّمة من **1 يوليو 2026**، ولكل فرد من العائلة رسوم مستقلة.

## العمل أثناء الدراسة
- حتى **48 ساعة كل أسبوعين** أثناء الفصول الدراسية.
- ساعات مفتوحة في العطل الرسمية.
- لا يُسمح بالعمل قبل بدء الدراسة.

## وبعد التخرج؟
تأشيرة الخريجين (485) تمنح عادةً **سنتين** لخريجي البكالوريوس والماجستير الدراسي و**3 سنوات** للماجستير البحثي والدكتوراه، بشروط تشمل العمر ومستوى الإنجليزية. لهذا يختار كثير من طلابنا أستراليا حين تكون الخبرة العملية أولوية.

## نصائح تختصر عليك الوقت
1. اختر تخصصاً يتسق مع دراستك السابقة وخطتك المهنية، فهذا يقوّي إجابات شرط الطالب الحقيقي.
2. جهّز كشوف الحساب ومصدر الأموال مبكراً.
3. قدّم بمجرد وصول الـ CoE، وقبل موعد السفر بوقت كافٍ.

## نحن معك
نساعدك على اختيار الجامعة، ونتابع العرض والـ CoE، ونراجع إجاباتك ومستنداتك قبل التقديم. تصفّح [تخصصات أستراليا](/programs?country=AU)، واقرأ عن [الدراسة في أستراليا](/destinations/au)، ثم [احجز استشارة مجانية](/consultation).

*المصادر: موقع Study Australia الحكومي ووزارة الشؤون الداخلية الأسترالية (Home Affairs). الأرقام بتاريخ ديسمبر 2026 وقد تتغير، فتحقق من immi.homeaffairs.gov.au قبل التقديم.*`,
    bodyEn: `Australia is one of the most attractive destinations for Arab students: strong universities, vibrant cities and real post-study work options. Your way in is the **Student visa (subclass 500)**.

## What you need
- A **CoE** (Confirmation of Enrolment) from your university once you accept the offer and pay the deposit; it must stay valid until a decision is made.
- The **Genuine Student requirement**: you answer questions about your circumstances, why you chose the course and provider, and your plans after study. It replaced the old GTE test, and honest, consistent answers matter most.
- **Overseas Student Health Cover (OSHC)** for your whole stay, unless a specific exemption applies.
- **English** that meets your university's and the Department of Home Affairs' requirements.

## Financial capacity
You need to show you can cover:
- **Living costs**: AUD 29,710 a year for the student (the figure applied since May 2024).
- **First-year tuition**.
- **Travel costs**.

Extra amounts apply if a partner or children come with you.

## Government fee
The visa application charge is **AUD 2,500** for the main applicant for applications lodged from **1 July 2026**, with separate charges for each family member.

## Working while you study
- Up to **48 hours per fortnight** while your course is in session.
- Unlimited hours during scheduled course breaks.
- No work before your course starts.

## And after graduation?
The Temporary Graduate visa (485) usually gives **2 years** to bachelor's and coursework master's graduates and **3 years** to research master's and PhD graduates, subject to conditions including age and English. That is why many of our students choose Australia when work experience is the priority.

## Tips that save time
1. Choose a course that builds on your previous study and career plan; it strengthens your Genuine Student answers.
2. Prepare bank statements and proof of where the money comes from early.
3. Apply as soon as your CoE arrives, well before your travel date.

## We are with you
We help you choose a university, follow up on your offer and CoE, and review your answers and documents before you apply. Browse [Australian courses](/en/programs?country=AU), read about [studying in Australia](/en/destinations/au), then [book a free consultation](/en/consultation).

*Sources: the Australian Government's Study Australia website and the Department of Home Affairs. Figures as of December 2026 and subject to change; check immi.homeaffairs.gov.au before applying.*`,
  },
  {
    kind: 'article',
    slug: 'new-zealand-student-visa',
    titleAr: 'الدراسة في نيوزيلندا: دليل تأشيرة الطالب والتكاليف 2027',
    titleEn: 'Studying in New Zealand: Student visa and costs guide for 2027',
    summaryAr:
      'كيف تحصل على تأشيرة الدراسة في نيوزيلندا: المبلغ المطلوب للمعيشة، التأمين، الرسوم، مدة المعالجة، والعمل 25 ساعة أسبوعياً.',
    summaryEn:
      'How to get a New Zealand Student visa: the living-cost funds, insurance, fees, processing time and the right to work 25 hours a week.',
    bodyAr: `نيوزيلندا وجهة هادئة وآمنة بجامعات مصنفة عالمياً وطبيعة لا تُنسى، وتكاليفها غالباً أقل من أستراليا. إليك ما تحتاجه لـ **تأشيرة الطالب (Fee Paying Student Visa)**.

## الشروط الأساسية
- **عرض دراسي** من مؤسسة تعليمية معتمدة، وإثبات دفع الرسوم أو القدرة على دفعها.
- **إثبات أموال المعيشة** (التفاصيل أدناه)، وتذكرة عودة أو مال يكفي لها.
- **تأمين طبي وسفر** يغطي مدة إقامتك كاملة ويوافق «مدونة السلوك 2021» وتقبله مؤسستك (طلاب الدكتوراه معفون من هذا الشرط).
- **حسن السيرة والصحة** حسب متطلبات الهجرة.

لا تفرض الهجرة النيوزيلندية اختبار إنجليزي بعينه، لكن الجامعة تشترط مستوى محدداً للقبول، وتؤكد للهجرة أنك قادر على إكمال الدراسة.

## كم تحتاج للمعيشة؟
- **NZD 20,000 للسنة** للدراسة الجامعية إذا كانت مدتها سنة أو أكثر.
- **NZD 1,667 شهرياً** إذا كانت الدراسة أقل من سنة.

هذه المبالغ منفصلة عن الرسوم الدراسية وتكلفة السفر، ويمكن خصم السكن المدفوع مسبقاً منها.

## الرسوم ومدة المعالجة
- رسوم الطلب تبدأ من **NZD 850**.
- تصدر **80% من القرارات خلال 5 أسابيع** تقريباً، فقدّم مبكراً.

## العمل أثناء الدراسة وبعدها
- حتى **25 ساعة أسبوعياً** أثناء الدراسة، ودوام كامل في العطل المجدولة لمن تتوفر فيه الشروط.
- بعد التخرج: تأشيرة عمل لما بعد الدراسة **تصل إلى 3 سنوات** حسب المؤهل ومدة الدراسة.

## لمن تناسب نيوزيلندا؟
- لمن يبحث عن بيئة آمنة ومجتمع مرحّب وإيقاع حياة أهدأ.
- لمن يريد خبرة عمل دولية بعد التخرج بتكاليف معقولة.
- لتخصصات الزراعة والبيئة والهندسة والإدارة والسياحة التي تتميز بها جامعاتها.

## خطوتك التالية
تصفّح [تخصصات نيوزيلندا](/programs?country=NZ)، واقرأ عن [الدراسة في نيوزيلندا](/destinations/nz). ومستشارونا يقارنون لك بين نيوزيلندا وبريطانيا وأستراليا حسب ميزانيتك وهدفك. [احجز استشارة مجانية](/consultation).

*المصادر: هيئة الهجرة النيوزيلندية immigration.govt.nz (صفحتا تأشيرة الطالب ومتطلبات أموال الطالب). الأرقام بتاريخ ديسمبر 2026 وقد تتغير، فتحقق من الموقع الرسمي قبل التقديم.*`,
    bodyEn: `New Zealand is a calm, safe destination with world-ranked universities and unforgettable nature, and it often costs less than Australia. Here is what you need for the **Fee Paying Student Visa**.

## Core requirements
- An **offer of place** from an approved education provider, and proof you have paid or can pay the fees.
- **Proof of living funds** (see below), plus an onward ticket or money to buy one.
- **Medical and travel insurance** for your whole stay that meets the 2021 Code of Practice and is acceptable to your provider (PhD students are exempt).
- **Good character and health** as Immigration New Zealand requires.

Immigration New Zealand does not set a specific English test, but your university sets an entry level and confirms to Immigration that you can complete the course.

## How much do you need for living costs?
- **NZD 20,000 a year** for tertiary study of one year or more.
- **NZD 1,667 a month** if your study is shorter than a year.

These amounts are separate from tuition and travel, and prepaid accommodation can be deducted.

## Fees and processing
- The application fee starts **from NZD 850**.
- About **80% of decisions take up to 5 weeks**, so apply early.

## Working during and after study
- Up to **25 hours a week** during study, and full time in scheduled holidays if you meet the conditions.
- After graduation: a post-study work visa of **up to 3 years**, depending on your qualification and length of study.

## Who is New Zealand for?
- Students looking for a safe environment, a welcoming community and a calmer pace of life.
- Those who want international work experience after graduation at a reasonable cost.
- Fields where its universities stand out, such as agriculture, environment, engineering, business and tourism.

## Your next step
Browse [New Zealand courses](/en/programs?country=NZ) and read about [studying in New Zealand](/en/destinations/nz). Our counselors compare New Zealand with the UK and Australia against your budget and goals. [Book a free consultation](/en/consultation).

*Sources: Immigration New Zealand, immigration.govt.nz (Fee Paying Student Visa, Student fund requirements). Figures as of December 2026 and subject to change; check the official site before applying.*`,
  },
  {
    kind: 'article',
    slug: 'ucas-personal-statement-2027',
    titleAr: 'الخطاب الشخصي في UCAS بصيغته الجديدة: 3 أسئلة وكيف تجيب عنها',
    titleEn: 'The new UCAS personal statement: 3 questions and how to answer them',
    summaryAr:
      'UCAS استبدل المقال الحر بثلاثة أسئلة محددة. إليك الأسئلة وحدود الأحرف ومواعيد التقديم لدراسة 2027، مع نصائح عملية للطالب العربي.',
    summaryEn:
      'UCAS replaced the free-form essay with three set questions. Here are the questions, character limits and 2027 deadlines, with practical tips.',
    bodyAr: `إن كنت تتقدم لدراسة **البكالوريوس** في بريطانيا عبر UCAS، فالخطاب الشخصي تغيّر: بدل مقال حر واحد، تجيب الآن عن **ثلاثة أسئلة** محددة. هذا يسهّل عليك الكتابة، لأنك تعرف بالضبط ما تريد الجامعة معرفته.

## الأسئلة الثلاثة
1. **لماذا تريد دراسة هذا التخصص أو المجال؟**
2. **كيف أعدّتك مؤهلاتك أو دراستك لهذا التخصص؟**
3. **ماذا فعلت خارج المدرسة استعداداً للجامعة، ولماذا كانت هذه التجارب مفيدة؟**

## حدود الأحرف
- **350 حرفاً على الأقل** لكل إجابة.
- **4,000 حرف كحد أقصى** للإجابات الثلاث مجتمعة (تشمل المسافات).

## مواعيد التقديم لدراسة 2027
- **15 أكتوبر 2026**: أكسفورد وكامبريدج ومعظم تخصصات الطب وطب الأسنان والطب البيطري.
- **13 يناير 2027 (18:00 بتوقيت غرينتش)**: الموعد الموحد لمعظم التخصصات الأخرى. الطلبات حتى هذا الموعد تُدرس بالتساوي.
- بعده تقبل جامعات كثيرة الطلبات إن بقيت مقاعد، لكن الخيارات تقل.

## كيف تكتب إجابات قوية؟
**السؤال الأول:** ابدأ بموقف حقيقي أثار اهتمامك بالتخصص، ثم بيّن ما قرأته أو جربته لتعمّق هذا الاهتمام. تجنب العبارات العامة مثل «منذ صغري وأنا أحب...».

**السؤال الثاني:** اربط مواد بعينها درستها (رياضيات، أحياء، مشروع بحثي) بمهارات يحتاجها التخصص. إن درست سنة تحضيرية أو منهجاً غير بريطاني، اشرح ما تعلمته منه.

**السؤال الثالث:** تطوع، عمل صيفي، دورة أونلاين، مسابقة، مشروع شخصي... المهم ليس كثرة الأنشطة بل ما تعلمته منها وعلاقته بالتخصص.

## نصائح للطالب العربي
- اكتب بإنجليزية واضحة وبسيطة أفضل من إنجليزية معقدة مليئة بالأخطاء.
- لا تترجم نصاً كتبته بالعربية حرفياً؛ فكّر وخطط بالعربية، ثم اكتب مباشرة بالإنجليزية.
- اجعل كل جملة دليلاً على اهتمامك، لا وصفاً لشخصيتك.
- لا تنسخ نماذج من الإنترنت: UCAS يفحص التشابه، والجامعات تلاحظ ذلك.

> **ملاحظة:** طلبات **الماجستير** لا تمر عبر UCAS، وتطلب كل جامعة خطاب دافع (Statement of Purpose) بشروطها الخاصة.

## نراجع معك
مستشارونا يراجعون إجاباتك ويقترحون تحسينات تُبقي صوتك أنت، ويتابعون الطلب حتى صدور العروض. ابحث عن [تخصصات البكالوريوس في بريطانيا](/programs?country=GB&level=bachelor)، ثم [احجز استشارة مجانية](/consultation).

*المصادر: UCAS، وصفحات القبول في جامعة Bath لمواعيد دراسة 2027، وTimes Higher Education حول الأسئلة الجديدة.*`,
    bodyEn: `If you are applying for an **undergraduate** degree in the UK through UCAS, the personal statement has changed: instead of one free-form essay, you now answer **three set questions**. That makes writing easier, because you know exactly what universities want to learn about you.

## The three questions
1. **Why do you want to study this course or subject?**
2. **How have your qualifications or studies helped you prepare for this course or subject?**
3. **What else have you done to prepare for university outside school, and why are these experiences useful?**

## Character limits
- **At least 350 characters** for each answer.
- **Up to 4,000 characters** for all three answers combined (including spaces).

## Deadlines for 2027 entry
- **15 October 2026**: Oxford, Cambridge and most medicine, dentistry and veterinary courses.
- **13 January 2027 (18:00 GMT)**: the equal consideration deadline for most other courses.
- After that, many universities still accept applications if places remain, but choice narrows.

## How to write strong answers
**Question 1:** start with a real moment that sparked your interest, then show what you read or tried to deepen it. Avoid clichés such as "ever since I was young I have loved...".

**Question 2:** link specific subjects you studied (maths, biology, a research project) to skills the course needs. If you took a foundation year or a non-UK curriculum, explain what it taught you.

**Question 3:** volunteering, a summer job, an online course, a competition, a personal project... What counts is not how many activities, but what you learned and how it relates to the course.

## Tips for Arab students
- Clear, simple English beats complex English full of mistakes.
- Do not translate an Arabic draft word for word; plan in Arabic, then write directly in English.
- Make every sentence evidence of your interest rather than a description of your personality.
- Do not copy samples from the internet: UCAS checks for similarity, and universities notice.

> **Note:** **postgraduate** applications do not go through UCAS; each university asks for its own statement of purpose.

## We review it with you
Our counselors review your answers and suggest improvements that keep your own voice, then follow your application until offers arrive. Search [UK bachelor's courses](/en/programs?country=GB&level=bachelor), then [book a free consultation](/en/consultation).

*Sources: UCAS, University of Bath admissions pages for 2027 entry dates, and Times Higher Education on the new questions.*`,
  },
  {
    kind: 'article',
    slug: 'scholarships-uk-australia-new-zealand',
    titleAr: 'منح دراسية في بريطانيا وأستراليا ونيوزيلندا: أين تبحث ومتى تقدّم',
    titleEn: 'Scholarships in the UK, Australia and New Zealand: where to look and when to apply',
    summaryAr:
      'خريطة واقعية للمنح المتاحة للطلاب العرب: منح حكومية مثل Chevening، ومنح الجامعات، والابتعاث، مع مواعيد التقديم ونصائح تزيد فرصتك.',
    summaryEn:
      'A realistic map of scholarships for Arab students: government awards such as Chevening, university scholarships and sponsorship, with timelines and tips.',
    bodyAr: `المنحة الدراسية قد تغطي جزءاً من الرسوم أو كلها، لكن المنافسة عليها كبيرة والمواعيد مبكرة جداً. السر هو أن تعرف **أين تبحث** و**متى تبدأ**.

## 1. المنح الحكومية الكبرى
**Chevening (بريطانيا):** منحة الحكومة البريطانية لماجستير سنة واحدة، تغطي الرسوم والمعيشة والسفر عادةً، وتستهدف أصحاب الخبرة العملية والإمكانات القيادية. الجدول المعتاد:
- التقديم من **أغسطس** حتى **أكتوبر** (الموعد الدقيق يختلف حسب الدولة).
- المقابلات بين **مارس وأبريل**، والنتائج من **منتصف يونيو**.
- يجب أن تحصل على **قبول غير مشروط** من جامعة بريطانية قبل الموعد المحدد في يوليو.
- الدراسة تبدأ في **سبتمبر/أكتوبر** من العام التالي.

**Australia Awards وManaaki (نيوزيلندا):** منح حكومية لمواطني دول شريكة محددة. تحقق من صفحة الأهلية لدولتك قبل أن تخطط لها.

## 2. منح الجامعات
هنا الفرصة الأكبر لمعظم الطلاب. كثير من الجامعات تقدم:
- **خصومات تلقائية** على الرسوم للطلاب الدوليين المتفوقين.
- **منح تنافسية** تتطلب طلباً مستقلاً وخطاباً، ومواعيدها غالباً قبل بداية الدراسة بأشهر.
- **خصومات العربون المبكر** أو للخريجين السابقين.

قيمتها تختلف من جامعة لأخرى، فاطّلع على صفحة الرسوم والمنح لكل جامعة في [دليل الجامعات](/universities).

## 3. الابتعاث الحكومي وجهات العمل
برامج الابتعاث في بلدك وجهات العمل الكبرى قد تموّل دراستك بالكامل مقابل شروط محددة. ابدأ بها إن كانت متاحة لك، لأن قوائم الجامعات المعتمدة لديها قد تحدد اختيارك.

## كيف تزيد فرصتك؟
1. **ابدأ قبل سنة كاملة** من موعد الدراسة.
2. **احصل على القبول مبكراً**: معظم المنح تشترط قبولاً أو تعطي الأولوية لمن لديه قبول.
3. **اكتب خطاباً محدداً**: اربط هدفك المهني بأثر واضح في بلدك أو مجالك.
4. **جهّز اختبار اللغة** قبل التقديم، لا بعده.
5. **احذر الوعود**: لا أحد يضمن لك منحة، ولا تدفع رسوماً لجهة تعدك بذلك.

## كيف نساعدك؟
نرشّح لك جامعات تقدم منحاً تناسب ملفك، ونرتب مواعيد التقديم حتى لا يفوتك موعد. تصفّح [تخصصات الماجستير](/programs?level=master)، ثم [احجز استشارة مجانية](/consultation).

*المصادر: موقع Chevening الرسمي chevening.org (الجدول الزمني لدورة 2027/2028)، وAustralia Awards، وManaaki New Zealand Scholarships. المواعيد تتغير كل دورة، فتحقق من المواقع الرسمية.*`,
    bodyEn: `A scholarship can cover part or all of your fees, but competition is strong and deadlines come early. The secret is knowing **where to look** and **when to start**.

## 1. Major government scholarships
**Chevening (UK):** the UK government's award for a one-year master's, usually covering fees, living costs and travel, aimed at people with work experience and leadership potential. The usual timeline:
- Applications open in **August** and close in **October** (the exact date varies by country).
- Interviews run from **March to April**, and results come from **mid-June**.
- You need an **unconditional offer** from a UK university by the July deadline.
- Studies start in **September/October** the following year.

**Australia Awards and Manaaki (New Zealand):** government scholarships for citizens of specific partner countries. Check the eligibility page for your country before planning around them.

## 2. University scholarships
This is the biggest opportunity for most students. Many universities offer:
- **Automatic fee discounts** for high-achieving international students.
- **Competitive scholarships** with their own application and statement, often due months before the course starts.
- **Early deposit or alumni discounts**.

Values vary between universities, so check the fees and scholarships page of each one in our [university directory](/en/universities).

## 3. Government sponsorship and employers
Sponsorship programmes in your country and large employers may fully fund your studies under specific conditions. Start there if they are open to you, since their approved university lists may shape your choice.

## How to improve your chances
1. **Start a full year** before your course.
2. **Get your offer early**: most scholarships require one or give priority to applicants who have one.
3. **Write a specific statement**: link your career goal to a clear impact in your country or field.
4. **Take your English test** before applying, not after.
5. **Beware of promises**: nobody can guarantee you a scholarship, and you should never pay anyone who does.

## How we help
We suggest universities with scholarships that fit your profile and plan your deadlines so none slips past. Browse [master's courses](/en/programs?level=master), then [book a free consultation](/en/consultation).

*Sources: the official Chevening website, chevening.org (2027/2028 cycle timeline), Australia Awards, and Manaaki New Zealand Scholarships. Deadlines change every cycle; check the official websites.*`,
  },
  {
    kind: 'article',
    slug: 'foundation-year-uk-australia',
    titleAr: 'السنة التحضيرية (Foundation): متى تحتاجها وكيف تختارها؟',
    titleEn: 'Foundation year: when do you need one and how do you choose?',
    summaryAr:
      'إن لم تؤهلك شهادة الثانوية للقبول المباشر في البكالوريوس، فالسنة التحضيرية طريقك المضمون. إليك أنواعها وشروطها وكيف تختار.',
    summaryEn:
      'If your high school certificate does not give you direct entry to a bachelor’s degree, a foundation year is your route in. Here are the types and how to choose.',
    bodyAr: `كثير من شهادات الثانوية العربية لا تكفي وحدها للقبول المباشر في بكالوريوس بريطانيا، لأن الدراسة هناك تبدأ بعد 13 سنة دراسية غالباً. الحل الأشهر هو **السنة التحضيرية (Foundation Year)**.

## ما هي السنة التحضيرية؟
برنامج مدته **سنة دراسية واحدة** تقريباً، يجمع بين:
- **اللغة الإنجليزية الأكاديمية** وطرق الدراسة الجامعية.
- **مواد تخصصية** تمهّد لمجالك: الأعمال، أو الهندسة، أو العلوم، أو العلوم الإنسانية.

وعند اجتيازها بالمعدل المطلوب تنتقل إلى السنة الأولى من البكالوريوس.

## هل أحتاجها؟
تحتاجها غالباً إذا:
- كانت شهادتك الثانوية **12 سنة** والجامعة تطلب مؤهلاً يعادل A-Level.
- كان معدلك أقل من شرط القبول المباشر.
- كانت لغتك الإنجليزية تحتاج إلى سنة لتصل إلى مستوى البكالوريوس.

وقد لا تحتاجها إن كانت شهادتك (مثل IB أو A-Level أو بعض الشهادات الوطنية بمعدل مرتفع) مقبولة مباشرة. **القرار يختلف من جامعة لأخرى**، ولهذا نراجع شهادتك قبل أن تختار.

## أنواعها
1. **سنة تحضيرية داخل الجامعة (Integrated)**: تدرسها في الجامعة نفسها، وتضمن الانتقال لتخصص محدد بشرط المعدل.
2. **مراكز الدراسة الدولية (Pathway)**: كليات شريكة داخل الحرم الجامعي أو قربه، تمهّد لجامعة واحدة أو أكثر.
3. **برامج مستقلة**: تُقبل نتيجتها في عدة جامعات، وتمنحك مرونة في الاختيار لاحقاً.

وفي **أستراليا ونيوزيلندا** توجد برامج مشابهة باسم **Foundation Studies**، وبعضها يقبل خريجي الثانوية بعد 12 سنة.

## كيف تختار؟
- **ضمان الانتقال**: هل الانتقال إلى البكالوريوس مضمون بمعدل محدد؟ وما هو؟
- **التخصص**: هل المسار يؤهلك للتخصص الذي تريده فعلاً؟ (الطب مثلاً له مسارات خاصة ومحدودة.)
- **اللغة المطلوبة للبدء**: عادةً أقل من شرط البكالوريوس المباشر.
- **التكلفة الكلية**: سنة إضافية تعني رسوماً ومعيشة إضافية، فاحسبها ضمن الخطة.
- **التأشيرة**: السنة التحضيرية تحتاج تأشيرة طالب أيضاً، والجهة المقدمة يجب أن تكون مرخّصة لكفالة الطلاب.

## ابدأ من هنا
تصفّح [برامج السنة التحضيرية](/programs?level=foundation)، أو أرسل لنا شهادتك ومعدلك لنخبرك هل تحتاجها أم يمكنك البدء مباشرة. [احجز استشارة مجانية](/consultation).

*شروط القبول تختلف بين الجامعات وتتغير سنوياً؛ المرجع النهائي هو صفحة القبول في كل جامعة.*`,
    bodyEn: `Many Arab high school certificates are not enough on their own for direct entry to a UK bachelor's degree, because UK degrees usually follow 13 years of schooling. The most common solution is a **foundation year**.

## What is a foundation year?
A programme lasting about **one academic year** that combines:
- **Academic English** and university study skills.
- **Subject modules** that prepare you for your field: business, engineering, science or humanities.

Pass it with the required grade and you progress to the first year of your bachelor's degree.

## Do I need one?
You probably do if:
- Your high school certificate covers **12 years** and the university asks for an A-Level equivalent.
- Your grades are below the direct-entry requirement.
- Your English needs a year to reach degree level.

You may not need one if your qualification (such as the IB, A-Levels or some national certificates with high grades) is accepted directly. **Every university decides differently**, which is why we review your certificate before you choose.

## Types of foundation programmes
1. **Integrated foundation years** taught by the university itself, with guaranteed progression to a specific course if you meet the grade.
2. **International study centres (pathways)**: partner colleges on or near campus that prepare you for one or more universities.
3. **Independent programmes** whose results are accepted by several universities, keeping your options open.

**Australia and New Zealand** have similar **Foundation Studies** programmes, and some accept students after 12 years of schooling.

## How to choose
- **Guaranteed progression**: is progression to the degree guaranteed with a set grade? Which grade?
- **Subject**: does the pathway really lead to the course you want? (Medicine, for example, has its own limited routes.)
- **English to start**: usually lower than direct degree entry.
- **Total cost**: an extra year means extra fees and living costs, so plan for it.
- **Visa**: a foundation year also needs a student visa, and the provider must be licensed to sponsor students.

## Start here
Browse [foundation programmes](/en/programs?level=foundation), or send us your certificate and grades and we will tell you whether you need one or can start directly. [Book a free consultation](/en/consultation).

*Entry requirements vary between universities and change every year; each university's admissions page is the final reference.*`,
  },
];
