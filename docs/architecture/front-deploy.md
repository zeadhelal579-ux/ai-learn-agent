# عرض مستقل للعميل

نسخة كاملة من واجهة React الأصلية للطالب والليدر، تعمل ببيانات تجريبية داخل الجلسة.

- frontend/src/demo/service.ts يحاكي جلسات الدخول والخطة والتقدم والمشاريع وطلبات المساعدة والدعوات.
- frontend/src/demo/curriculum.ts يستخدم منطق المنهج الأصلي لاختبار المستوى والتصحيح وحساب الخطة.
- frontend/src/demo/generated/curriculum.json يحتوي 21 وحدة حقيقية على 3 مستويات.
- المساعد يعرض مقاطع من الدرس محليًا دون اتصال بموديل سحابي.

## التشغيل والنشر

```bash
cd front-deploy
npm ci
npm run build
npm run preview -- --port 9324
```

على Vercel استخدم فرع frontend-deploy وإطار Vite وجذر المستودع، والأمر npm run build ومجلد الناتج frontend/dist. لا يحتاج العرض مفاتيح أو قاعدة بيانات خارجية.
