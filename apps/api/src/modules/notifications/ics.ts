/**
 * ملف تقويم iCalendar (RFC 5545) لاجتماع واحد. METHOD:PUBLISH مع UID ثابت وSEQUENCE متزايد:
 * فتح الملف المحدَّث يحدّث الحدث نفسه في التقويم، والإلغاء يعلّمه CANCELLED.
 * Single-event iCalendar; stable UID + increasing SEQUENCE so updates replace the event.
 */
export type IcsEvent = {
  uid: string;
  sequence: number;
  startsAt: string | Date;
  endsAt: string | Date;
  summary: string;
  description?: string;
  url?: string | null;
  cancelled?: boolean;
  /** يُكتب في DTSTAMP (للاختبار) */
  now?: Date;
};

const utc = (d: string | Date): string =>
  new Date(d)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');

/** تهريب النص حسب RFC 5545: \ ; , وسطر جديد */
const text = (s: string): string =>
  s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** طيّ الأسطر عند 75 بايتاً دون كسر حرف UTF-8 */
const fold = (line: string): string => {
  const out: string[] = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const size = Buffer.byteLength(ch);
    if (bytes + size > (out.length === 0 ? 75 : 74)) {
      out.push(current);
      current = '';
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join('\r\n ');
};

export const buildIcs = (e: IcsEvent): string => {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Afaq Global//Consultations//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${e.uid}@afaq`,
    `SEQUENCE:${e.sequence}`,
    `DTSTAMP:${utc(e.now ?? new Date())}`,
    `DTSTART:${utc(e.startsAt)}`,
    `DTEND:${utc(e.endsAt)}`,
    `SUMMARY:${text(e.summary)}`,
    ...(e.description ? [`DESCRIPTION:${text(e.description)}`] : []),
    ...(e.url ? [`URL:${e.url}`, `LOCATION:${text(e.url)}`] : []),
    `STATUS:${e.cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
};
