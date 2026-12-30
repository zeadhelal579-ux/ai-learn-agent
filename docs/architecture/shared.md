# AI Track · shared

shared للتحقق المشترك من مدخلات تسجيل الطالب

## حدود المسؤولية

يرسل frontend/src/api.ts طلبات JSON إلى Worker في backend/src/index.ts. يتحقق db.ts من جلسة Supabase وعضوية الدفعة. تُبنى الدروس من محتوى المنهج قبل بناء Vite.

تربط memberships الطالب بالدفعة. تحفظ study_plans قرار تحديد المستوى وتُجمع lesson_progress حسب الطالب والدرس. يسجل lesson_attempts المحاولات ويُراجع الليدر المشاريع.

## التعامل مع الإخفاق

تعاد محاولة التسجيل عند فشل الانضمام بعد التحقق من غياب العضوية. فشل تغيير كلمة المرور يسترجع رمز الاسترداد بشرط عدم تبدّله. ينتهي انتظار المساعد بعد 15 ثانية وتظل الدروس متاحة.

## التشغيل والاختبار

Node 24 وnpm وPostgreSQL وأدوات initdb وpg_ctl وpsql. يحتاج خادم التدريب أدوات PostgreSQL في PATH. ينشئ قاعدة مؤقتة عبر مقبس خاص ويطبق الترحيلات ثم يحذف القاعدة عند الإغلاق. خدمات الهوية والمساعد محلية تجريبية.

بعد التثبيت شغّل من الجذر داخل بيئة المشروع

```bash
npm run check && npm run deploy:check
```

## ملفات التنفيذ والرموز

- [student-registration.ts](../../shared/student-registration.ts) — `normalizeContactPhone`، `validContactPhone`

[مخطط النظام](../ARCHITECTURE.md)
