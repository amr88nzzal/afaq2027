import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// مهلة findBy الافتراضية ثانية واحدة تنكسر تحت ضغط CPU عند تشغيل ملفات كثيرة بالتوازي
// (CI بطيء/مشترك)، فتفشل اختبارات سليمة عند البحث عن عناصر تظهر بعد تحميل كسول.
configure({ asyncUtilTimeout: 10000 });

afterEach(() => cleanup());

// Mantine يعتمد على واجهات متصفح غير موجودة في jsdom
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }),
});
class RO {
  observe() {}
  unobserve() {}
  disconnect() {}
}
window.ResizeObserver = RO as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView = vi.fn();

// Textarea autosize (Mantine) يستمع إلى document.fonts وهي غير موجودة في jsdom
if (!('fonts' in document)) {
  Object.defineProperty(document, 'fonts', {
    value: { addEventListener() {}, removeEventListener() {}, ready: Promise.resolve() },
  });
}

// الموجّه يستدعي scrollTo عند التنقل وهي غير منفّذة في jsdom
window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
