/**
 * أوصاف تسويقية للجامعات العشر التي يضيفها import-legacy-catalog، مُعاد صياغتها من نصوص
 * الموقع القديم مع حقائق عامة قابلة للتحقق. التصنيف: QS World University Rankings 2027
 * (صدر يونيو 2026). الفقرة الأولى تصلح وصفاً مختصراً لمحركات البحث.
 * لا ادعاءات تمثيل رسمي أو اعتماد حكومي: هذه تُضاف بعد التحقق من العقود والجهات.
 */
export type UniversityCopy = {
  slug: string;
  worldRanking: number;
  descriptionAr: string;
  descriptionEn: string;
};

export const QS_EDITION = 'QS 2027';

export const UNIVERSITY_COPY: UniversityCopy[] = [
  {
    slug: 'university-of-manchester',
    worldRanking: 40,
    descriptionAr: `جامعة مانشستر من أعرق جامعات بريطانيا وأكبرها، وعضو مؤسس في مجموعة راسل للجامعات البحثية. ارتبط اسمها بخمسة وعشرين فائزاً بجائزة نوبل من أساتذتها وطلابها، وفي مختبراتها عُزل الجرافين لأول مرة.

تجمع الجامعة بين قوة البحث وقرب سوق العمل: علاقاتها بالشركات في مانشستر ولندن تمنح طلابها فرص تدريب ومشاريع تطبيقية، وسمعة شهادتها معروفة لدى أصحاب العمل في بريطانيا والخليج.

ومانشستر مدينة طلابية نابضة بالحياة وأقل كلفة من لندن، فيها مجتمع عربي ومسلم كبير ومساجد ومطاعم حلال قريبة من الحرم الجامعي.`,
    descriptionEn: `The University of Manchester is one of Britain's largest and most respected universities and a founding member of the Russell Group of research-intensive universities. Twenty-five Nobel laureates have studied or worked there, and graphene was first isolated in its labs.

Manchester pairs research strength with close industry ties: partnerships with employers in Manchester and London give students placements and applied projects, and the degree is well recognised by employers in the UK and the Gulf.

The city is a lively, more affordable alternative to London, with a large Arab and Muslim community, mosques and halal food close to campus.`,
  },
  {
    slug: 'university-of-edinburgh',
    worldRanking: 35,
    descriptionAr: `جامعة إدنبرة، التي تأسست عام 1583، واحدة من أقدم جامعات العالم الناطق بالإنجليزية وعضو في مجموعة راسل، وتحتل مكاناً ثابتاً بين أفضل الجامعات عالمياً.

تتميز بقوة كبيرة في الطب والعلوم والذكاء الاصطناعي والهندسة وإدارة الأعمال، وببيئة بحثية دولية يأتي طلابها من أكثر من 150 دولة.

والدراسة فيها تعني العيش في عاصمة اسكتلندا التاريخية، المدرجة مدينتها القديمة والجديدة على قائمة التراث العالمي لليونسكو، في مدينة آمنة يسهل التنقل فيها سيراً على الأقدام.`,
    descriptionEn: `Founded in 1583, the University of Edinburgh is one of the oldest universities in the English-speaking world, a Russell Group member and a fixture among the world's top universities.

It is especially strong in medicine, the sciences, artificial intelligence, engineering and business, with a truly international community drawn from more than 150 countries.

Students live in Scotland's historic capital, whose Old and New Towns are a UNESCO World Heritage Site, in a safe city that is easy to explore on foot.`,
  },
  {
    slug: 'university-of-bristol',
    worldRanking: 57,
    descriptionAr: `جامعة بريستول عضو في مجموعة راسل ومن الجامعات الأكثر طلباً في بريطانيا، معروفة بقوتها في الهندسة والطيران والعلوم والقانون والاقتصاد.

تحظى بسمعة ممتازة لدى أصحاب العمل، وتربطها شراكات وثيقة بصناعات الطيران والتقنية في جنوب غرب إنجلترا، ما يفتح لطلابها باب التدريب العملي والمشاريع البحثية.

وبريستول مدينة خضراء مبدعة، كثيراً ما تُصنَّف بين أفضل مدن بريطانيا للعيش، على بعد أقل من ساعتين بالقطار من لندن.`,
    descriptionEn: `The University of Bristol is a Russell Group member and one of the most sought-after universities in the UK, known for engineering, aerospace, the sciences, law and economics.

It enjoys an excellent reputation with employers and close links to the aerospace and technology industries of South West England, opening doors to placements and research projects.

Bristol is a green, creative city often named among the best places to live in Britain, less than two hours from London by train.`,
  },
  {
    slug: 'university-of-leeds',
    worldRanking: 77,
    descriptionAr: `جامعة ليدز من أكبر جامعات بريطانيا وعضو في مجموعة راسل، تضم حرماً جامعياً واحداً متكاملاً قريباً من قلب المدينة.

تقدم مجموعة واسعة جداً من التخصصات في الأعمال والهندسة والحوسبة والعلوم الصحية والإعلام، وتشتهر كلية الأعمال فيها بارتباطها بسوق العمل وبرامج سنة التدريب المهني.

وليدز مدينة طلابية بامتياز، تكاليف المعيشة فيها معتدلة مقارنة بلندن، وفيها مجتمع دولي وعربي كبير ومواصلات سهلة إلى مانشستر ولندن.`,
    descriptionEn: `The University of Leeds is one of the UK's largest universities and a Russell Group member, with a single, self-contained campus a short walk from the city centre.

It offers an exceptionally wide range of subjects across business, engineering, computing, health and media, and its business school is known for industry links and year-in-industry options.

Leeds is a true student city with moderate living costs compared with London, a large international and Arab community, and easy rail links to Manchester and London.`,
  },
  {
    slug: 'university-of-birmingham',
    worldRanking: 68,
    descriptionAr: `جامعة برمنغهام أول جامعة «مدنية» في إنجلترا، تأسست بميثاق ملكي عام 1900، وهي عضو مؤسس في مجموعة راسل.

يمتد حرمها في إدجباستون على مساحة واسعة خضراء، وفيه محطة قطار خاصة تصله بوسط المدينة في دقائق. وتتميز بقوة في الهندسة والطب وطب الأسنان وإدارة الأعمال، بمختبرات ومرافق حديثة.

وبرمنغهام ثاني أكبر مدن بريطانيا، مدينة متعددة الثقافات بتكاليف معيشة معقولة وجالية مسلمة كبيرة.`,
    descriptionEn: `The University of Birmingham was England's first civic university, founded by Royal Charter in 1900, and is a founding member of the Russell Group.

Its green Edgbaston campus even has its own railway station, minutes from the city centre. It is strong in engineering, medicine, dentistry and business, with modern labs and facilities.

Birmingham is the UK's second-largest city: multicultural, affordable to live in and home to a large Muslim community.`,
  },
  {
    slug: 'university-of-melbourne',
    worldRanking: 22,
    descriptionAr: `جامعة ملبورن الأعلى تصنيفاً في أستراليا وواحدة من أفضل جامعات العالم، تأسست عام 1853 وهي عضو في مجموعة الثماني (Go8) للجامعات البحثية الأسترالية.

تعتمد «نموذج ملبورن» الذي يبدأ بشهادة بكالوريوس واسعة ثم تخصص مهني في الدراسات العليا، ما يمنح الطالب مرونة في اختيار مساره. وتتميز في الطب والقانون والهندسة والأعمال والتعليم.

وملبورن من أكثر مدن العالم ملاءمة للعيش، مدينة آمنة متعددة الثقافات بمجتمع طلابي دولي كبير.`,
    descriptionEn: `The University of Melbourne is Australia's top-ranked university and one of the best in the world. Founded in 1853, it is a member of the Group of Eight (Go8), Australia's leading research universities.

Its "Melbourne Model" starts with a broad undergraduate degree followed by professional graduate study, giving students real flexibility. It excels in medicine, law, engineering, business and education.

Melbourne is regularly named one of the world's most liveable cities: safe, multicultural and home to a large international student community.`,
  },
  {
    slug: 'university-of-sydney',
    worldRanking: 28,
    descriptionAr: `جامعة سيدني أول جامعة في أستراليا، تأسست عام 1850، وعضو في مجموعة الثماني (Go8)، وتجمع مبانيها التاريخية الشهيرة مع مرافق بحثية حديثة.

تشتهر بقوتها في الطب والعلوم الصحية والهندسة والأعمال والقانون، ويحظى خريجوها بسمعة عالية لدى أصحاب العمل في أستراليا وخارجها.

وموقعها في قلب سيدني، أكبر مدن أستراليا ومركزها الاقتصادي، يمنح الطلاب فرص تدريب وعمل واسعة إلى جانب حياة ساحلية مميزة.`,
    descriptionEn: `The University of Sydney is Australia's first university, founded in 1850, and a Group of Eight member whose famous sandstone buildings sit alongside modern research facilities.

It is renowned for medicine and health, engineering, business and law, and its graduates are highly regarded by employers in Australia and beyond.

Its location in Sydney, Australia's largest city and economic hub, gives students wide internship and career opportunities, plus a coastal lifestyle like no other.`,
  },
  {
    slug: 'monash-university',
    worldRanking: 31,
    descriptionAr: `جامعة موناش أكبر جامعة في أستراليا وعضو في مجموعة الثماني (Go8)، وحرمها الرئيسي في كلايتون بملبورن مع حضور دولي واسع.

تُعد من الأقوى عالمياً في الصيدلة وعلوم الأدوية، وتتميز في الهندسة والطب والتقنية والأعمال، بمختبرات حديثة وشراكات صناعية تتيح للطلاب تدريباً عملياً أثناء الدراسة.

وتجمع الدراسة فيها بين قوة الجامعة البحثية وحياة ملبورن الآمنة والمتنوعة.`,
    descriptionEn: `Monash University is Australia's largest university and a Group of Eight member, with its main campus at Clayton in Melbourne and a strong international footprint.

It is among the world's best for pharmacy and pharmaceutical sciences and excels in engineering, medicine, technology and business, with modern labs and industry partnerships that offer hands-on experience.

Studying at Monash combines research strength with life in safe, diverse Melbourne.`,
  },
  {
    slug: 'university-of-auckland',
    worldRanking: 67,
    descriptionAr: `جامعة أوكلاند الأعلى تصنيفاً في نيوزيلندا وأكبر جامعاتها، تأسست عام 1883 وتقع في قلب أكبر مدن البلاد.

تقدم طيفاً واسعاً من التخصصات في الهندسة والأعمال والطب والعلوم والحوسبة، وتمنح طلابها تجربة بحثية وتطبيقية قوية بفضل علاقاتها بالشركات والمستشفيات.

وأوكلاند مدينة آمنة متعددة الثقافات بين البحر والجبال، وتتيح نيوزيلندا لخريجيها تأشيرة عمل بعد التخرج تصل إلى ثلاث سنوات حسب المؤهل.`,
    descriptionEn: `The University of Auckland is New Zealand's highest-ranked and largest university, founded in 1883 in the heart of the country's biggest city.

It offers a broad range of subjects across engineering, business, medicine, science and computing, with strong research and practical experience through its links with industry and hospitals.

Auckland is a safe, multicultural city between sea and mountains, and New Zealand offers eligible graduates a post-study work visa of up to three years.`,
  },
  {
    slug: 'university-of-otago',
    worldRanking: 198,
    descriptionAr: `جامعة أوتاغو أقدم جامعة في نيوزيلندا، تأسست عام 1869 في مدينة دنيدن، وفيها أقدم كلية طب في البلاد.

تشتهر بالعلوم الصحية والطب وطب الأسنان والصيدلة، وبحرمها التاريخي الجميل وحياتها الطلابية المميزة.

ودنيدن مدينة جامعية هادئة وآمنة بتكاليف معيشة أقل من المدن الكبرى، مثالية لطالب يبحث عن التركيز ومجتمع جامعي متماسك.`,
    descriptionEn: `Founded in 1869 in Dunedin, the University of Otago is New Zealand's oldest university and home to the country's oldest medical school.

It is renowned for health sciences, medicine, dentistry and pharmacy, a beautiful historic campus and a famously vibrant student life.

Dunedin is a calm, safe university city with lower living costs than the big centres: ideal for students who want focus and a close-knit community.`,
  },
];
