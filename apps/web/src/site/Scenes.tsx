/**
 * رسوم مسطحة أصلية للموقع العام بأسلوب صفحة HRMS (لا نسخ لعمل بعينه). زخرفية فقط
 * (aria-hidden)، وتُستبدل بصورة حقيقية حين يرفعها المحرر في الفقرة المعنية.
 * الألوان في app.css (.scene-*) من لوحة الثيم، عدا ألوان البشرة والشعر.
 */

/** البطل: طالبة متخرجة أمام كرة أرضية وطائرة ومسار رحلة */
export const HeroScene = () => (
  <svg viewBox="0 0 520 330" className="scene" focusable="false" aria-hidden>
    <defs>
      <clipPath id="hero-scene-clip">
        <rect x="6" y="6" width="508" height="300" rx="22" />
      </clipPath>
    </defs>
    <g clipPath="url(#hero-scene-clip)">
      <rect x="6" y="6" width="508" height="300" className="scene-wall" />
      {/* نافذة وأفق مدن الوجهات */}
      <rect x="40" y="34" width="190" height="150" rx="6" className="scene-win" />
      <rect x="54" y="120" width="22" height="64" className="scene-sky1" />
      <path d="M84 184 V104 L98 88 L112 104 V184Z" className="scene-sky2" />
      <rect x="118" y="132" width="26" height="52" className="scene-sky1" />
      <rect x="150" y="112" width="12" height="72" className="scene-sky2" />
      <circle cx="156" cy="106" r="8" className="scene-sky2" />
      <rect x="170" y="126" width="46" height="58" className="scene-sky1" />
      <rect x="6" y="262" width="508" height="50" className="scene-floor" />
    </g>

    {/* مسار الرحلة والطائرة */}
    <path d="M250 70 C300 24 380 24 430 64" className="scene-route" />
    <g transform="translate(424 52) rotate(28)">
      <path d="M0 6 L26 0 L34 6 L26 12Z" className="scene-plane" />
      <path d="M12 6 L4 -8 L10 -8 L22 6Z" className="scene-plane" />
      <path d="M12 6 L4 20 L10 20 L22 6Z" className="scene-plane" />
    </g>

    {/* الكرة الأرضية على حامل */}
    <circle cx="380" cy="150" r="56" className="scene-globe" />
    <path
      d="M352 120 C364 112 380 118 384 128 C388 140 374 146 366 156 C358 166 344 158 340 146 C336 134 342 126 352 120Z"
      className="scene-land"
    />
    <path
      d="M396 158 C408 150 424 156 426 168 C428 182 414 192 402 188 C392 184 388 166 396 158Z"
      className="scene-land"
    />
    <path d="M318 150 A62 62 0 0 0 442 150" className="scene-arc" />
    <rect x="374" y="210" width="12" height="40" className="scene-stand" />
    <rect x="348" y="246" width="64" height="12" rx="6" className="scene-stand" />

    {/* كتب */}
    <rect x="440" y="226" width="62" height="14" rx="3" className="scene-book1" />
    <rect x="446" y="212" width="54" height="14" rx="3" className="scene-book2" />
    <rect x="436" y="240" width="68" height="16" rx="3" className="scene-book3" />

    {/* نبتة */}
    <path d="M44 258 C22 232 26 200 46 178 C62 204 60 234 44 258Z" className="scene-leafA" />
    <path d="M44 258 C64 236 82 226 98 228 C90 248 70 258 44 258Z" className="scene-leafB" />
    <path d="M22 256 H70 L63 292 H29Z" className="scene-pot" />

    {/* الطالبة بالقبعة والشهادة */}
    <g>
      <rect x="188" y="208" width="16" height="78" rx="7" className="scene-pants" />
      <rect x="208" y="208" width="16" height="78" rx="7" className="scene-pants" />
      <ellipse cx="194" cy="290" rx="14" ry="6" className="scene-shoe" />
      <ellipse cx="218" cy="290" rx="14" ry="6" className="scene-shoe" />
      <path
        d="M176 222 C176 160 186 128 206 128 C226 128 236 160 236 222Z"
        className="scene-gown"
      />
      <path d="M196 128 L206 150 L216 128Z" className="scene-collar" />
      <rect x="198" y="104" width="16" height="26" rx="7" className="scene-skin" />
      <circle cx="206" cy="92" r="20" className="scene-skin" />
      <path
        d="M186 96 C182 68 230 66 226 96 C226 112 232 124 236 130 C222 128 220 112 220 100 C214 92 198 92 192 100 C192 112 190 126 176 130 C182 120 186 110 186 96Z"
        className="scene-hair"
      />
      {/* قبعة التخرج */}
      <path d="M174 72 L206 58 L238 72 L206 86Z" className="scene-cap" />
      <rect x="192" y="74" width="28" height="12" rx="3" className="scene-cap" />
      <path d="M236 72 V94" className="scene-tassel" />
      <circle cx="236" cy="96" r="4" className="scene-gold" />
      {/* اليد ترفع الشهادة */}
      <path d="M232 160 C250 150 258 134 262 118" className="scene-sleeve" />
      <circle cx="263" cy="114" r="6" className="scene-skin" />
      <rect x="256" y="92" width="36" height="14" rx="7" className="scene-diploma" />
      <rect x="268" y="92" width="6" height="14" className="scene-gold" />
      <path d="M180 162 C172 182 174 200 180 212" className="scene-sleeve" />
    </g>
  </svg>
);

/** الدعوة للحجز: مستشار وطالب حول طاولة مع علامة اعتماد */
export const MeetingScene = () => (
  <svg viewBox="0 0 420 260" className="scene" focusable="false" aria-hidden>
    <rect x="6" y="6" width="408" height="228" rx="20" className="scene-wall" />
    <path
      d="M6 196 H414 V214 a20 20 0 0 1 -20 20 H26 a20 20 0 0 1 -20 -20Z"
      className="scene-floor"
    />
    {/* فقاعة حوار وعلامة اعتماد */}
    <rect x="150" y="30" width="120" height="64" rx="14" className="scene-paper" />
    <path d="M196 94 L208 110 L214 94Z" className="scene-paper" />
    <circle cx="210" cy="62" r="20" className="scene-gold" />
    <path d="M200 62 l8 8 l14 -16" className="scene-tick" />
    {/* الطاولة */}
    <rect x="120" y="168" width="180" height="12" rx="4" className="scene-paper" />
    <rect x="134" y="180" width="9" height="50" className="scene-stand" />
    <rect x="277" y="180" width="9" height="50" className="scene-stand" />
    <rect x="186" y="150" width="48" height="18" rx="2" className="scene-book1" />
    {/* المستشارة */}
    <rect x="70" y="150" width="15" height="80" rx="7" className="scene-pants" />
    <rect x="89" y="150" width="15" height="80" rx="7" className="scene-pants" />
    <rect x="62" y="80" width="50" height="80" rx="20" className="scene-gown" />
    <rect x="78" y="64" width="16" height="22" rx="7" className="scene-skin" />
    <circle cx="87" cy="56" r="17" className="scene-skin" />
    <path d="M69 54 C66 30 108 30 105 54 C100 42 76 42 69 54Z" className="scene-hair" />
    <path d="M108 100 C124 110 134 130 140 150" className="scene-sleeve" />
    {/* الطالب */}
    <rect x="316" y="150" width="15" height="80" rx="7" className="scene-pants2" />
    <rect x="335" y="150" width="15" height="80" rx="7" className="scene-pants2" />
    <rect x="308" y="80" width="50" height="80" rx="20" className="scene-top2" />
    <rect x="324" y="64" width="16" height="22" rx="7" className="scene-skin2" />
    <circle cx="333" cy="56" r="17" className="scene-skin2" />
    <path d="M316 54 C314 34 352 34 350 54 C344 44 322 44 316 54Z" className="scene-hair2" />
    <path d="M312 100 C296 112 288 130 284 150" className="scene-sleeve2" />
  </svg>
);
