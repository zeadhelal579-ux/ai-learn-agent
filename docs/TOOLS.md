# AI Track | أدوات التشغيل

Node 24 وnpm وPostgreSQL وأدوات initdb وpg_ctl وpsql

يرسل frontend/src/api.ts طلبات JSON إلى Worker في backend/src/index.ts. يتحقق db.ts من جلسة Supabase وعضوية الدفعة. تُبنى الدروس من محتوى المنهج قبل بناء Vite.

## ملفات التثبيت والقفل

### [backend/wrangler.jsonc](../backend/wrangler.jsonc)

### [package-lock.json](../package-lock.json)

### [package.json](../package.json)

| الحزمة | الإصدار أو القيد | الاستخدام |
|---|---|---|
| `@supabase/supabase-js` | ^2.0.0 | جلسات وخدمات Supabase |
| `katex` | ^0.19.1 | عرض النصوص والمعادلات |
| `react` | ^19.0.0 | عرض المكوّنات |
| `react-dom` | ^19.0.0 | عرض المكوّنات |
| `react-markdown` | ^10.0.0 | عرض المكوّنات |
| `rehype-katex` | ^7.0.1 | عرض النصوص والمعادلات |
| `remark-gfm` | ^4.0.0 | عرض النصوص والمعادلات |
| `remark-math` | ^6.0.0 | عرض النصوص والمعادلات |
| `@types/react` | ^19.0.0 | تعريفات TypeScript |
| `@types/react-dom` | ^19.0.0 | تعريفات TypeScript |
| `typescript` | ~5.9.0 | ترجمة وبناء الواجهة |
| `vite` | ^7.0.0 | ترجمة وبناء الواجهة |
| `wrangler` | ^4.0.0 | بناء وتشغيل Cloudflare Workers |

## إعداد البيئة

`AI_GLOBAL_DAILY_LIMIT` · `AI_MODEL` · `AI_USER_DAILY_LIMIT` · `MODE` · `PUBLIC_COHORT_ID` · `SUPABASE_PUBLIC_KEY` · `SUPABASE_SERVER_KEY` · `SUPABASE_URL` · `TRACK_DEMO_HOST_EMAIL` · `TRACK_DEMO_STUDENT_EMAIL`

يحتاج خادم التدريب أدوات PostgreSQL في PATH. ينشئ قاعدة مؤقتة عبر مقبس خاص ويطبق الترحيلات ثم يحذف القاعدة عند الإغلاق. خدمات الهوية والمساعد محلية تجريبية.

## الفحص من جذر المشروع

```bash
npm run check && npm run deploy:check
```

العرض المستقل يستعمل Other، بدون تثبيت أو أمر بناء. مجلد الناتج `public` وملف التوجيه `vercel.json`. حركة التنقل داخل الصفحة تعتمد على الجزء بعد #.

## بناء تراك AI

- تستخدم خدمة المساعد Workers AI مع الإعداد AI_MODEL في backend/wrangler.jsonc. يحاكي خادم الاختبارات الردود دون طلبات خارجية.
- يرتبط ACCOUNT_SOURCE_LIMIT وACCOUNT_HANDLE_LIMIT بالـ Worker. توثّق تعليمات backend/README.md حدود الطلبات ونتائج الرفض.
- يوحد npm نسخ KaTeX تحت الإصدار المباشر باستخدام overrides. اختُبر توليد HTML لمعادلة عبر remark-math وrehype-katex مع React. شغّل npm ci قبل إعادة البناء.
