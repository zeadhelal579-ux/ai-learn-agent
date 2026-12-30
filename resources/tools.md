# أدوات البناء والتشغيل

Node.js وnpm لإدارة المشروع. TypeScript للواجهة والـWorker، Vite لبناء الواجهة، وWrangler لتشغيل Worker ورفع الموقع. Supabase يوفر Auth وPostgres. Workers AI ينفذ طلبات المساعد وقت وصولها.

```sh
npm ci
npm run check
npm run deploy:check
```

إعداد الخدمات والنشر الكامل في [دليل الرفع](../backend/README.md). التطوير المحلي يستخدم بيانات الخدمات اللي تختارها حسب المتغيرات، والـWorker المنشور يشتغل عند Cloudflare. يفضل تجربة الحسابات على مشروع Supabase منفصل ببيانات اختبار.

الخطة المجانية تستوعب تجربة دفعة حسب حمل الاستخدام. حجم استهلاك AI مرتبط بالموديل وطول النص. إعدادات حد الطالب والدفعة والحد الإجمالي موجودة في Worker، وتتظبط من القياس في Cloudflare. [حدود Workers](https://developers.cloudflare.com/workers/platform/limits/) · [تسعير Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) · [تسعير Supabase](https://supabase.com/pricing)
