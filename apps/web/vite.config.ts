import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * يحمّل خطّي العربية (النص والعناوين) مبكراً مع الصفحة بدل انتظار CSS: تبديل خط العنوان بعد
 * الرسم كان يعيد لفّ عنوان البطل ويزيح ما تحته (CLS في Core Web Vitals). العربية فقط لأنها
 * اللغة الافتراضية؛ الأسماء مجزّأة (hash) فتُقرأ من الحزمة وقت البناء.
 */
const PRELOAD_FONTS = [
  /el-messiri-arabic-700-normal-.+\.woff2$/,
  /noto-sans-arabic-arabic-wght-normal-.+\.woff2$/,
];
const preloadFonts = (): Plugin => ({
  name: 'afaq-preload-fonts',
  apply: 'build',
  transformIndexHtml: (_html, ctx) =>
    Object.keys(ctx.bundle ?? {})
      .filter((f) => PRELOAD_FONTS.some((re) => re.test(f)))
      .map((f) => ({
        tag: 'link',
        attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `/${f}`, crossorigin: '' },
        injectTo: 'head',
      })),
});

export default defineConfig({
  plugins: [react(), preloadFonts()],
  build: {
    rolldownOptions: {
      output: {
        // مكتبات ثابتة في حزم مستقلة تُخزَّن طويلاً في المتصفح
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 30,
            },
            // ‏@mantine/charts خارج الحزمة: يبقى مع صفحة المؤشرات الكسولة فلا يحمّله الموقع العام
            {
              name: 'vendor-mantine',
              test: /node_modules[\\/]@mantine[\\/](?!charts[\\/])/,
              priority: 20,
            },
            { name: 'vendor-tanstack', test: /node_modules[\\/]@tanstack[\\/]/, priority: 20 },
            { name: 'vendor-icons', test: /node_modules[\\/]@tabler[\\/]/, priority: 20 },
            {
              name: 'vendor-i18n',
              test: /node_modules[\\/](i18next|react-i18next)[\\/]/,
              priority: 20,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // اختبارات الواجهة ثقيلة (Mantine + axe) وتتجاوز مهلة 5 ثوانٍ الافتراضية على CI بطيء
    testTimeout: 30000,
    hookTimeout: 20000,
  },
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:3000', '/health': 'http://localhost:3000' },
  },
});
