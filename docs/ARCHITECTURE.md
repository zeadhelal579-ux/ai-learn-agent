# AI Track | معمارية التنفيذ

```mermaid
flowchart LR
  A["React"] -->|HTTP| B["Cloudflare Worker"] --> C["Supabase"]
```

يرسل frontend/src/api.ts طلبات JSON إلى Worker في backend/src/index.ts. يتحقق db.ts من جلسة Supabase وعضوية الدفعة. تُبنى الدروس من محتوى المنهج قبل بناء Vite.

تربط memberships الطالب بالدفعة. تحفظ study_plans قرار تحديد المستوى وتُجمع lesson_progress حسب الطالب والدرس. يسجل lesson_attempts المحاولات ويُراجع الليدر المشاريع.

## فصل البيئات

العرض منفصل عن Workers AI وSupabase ومجلد اختبارات الدفعات. سؤال تدريبي مختصر وخطة محلية. المساعد السحابي وحسابات الدفعات خارج العرض. لا تُضاف بيانات دخول العرض إلى مخزن الهوية الفعلي.

## مراجع التنفيذ

- [frontend](architecture/frontend.md) — واجهة الطالب والليدر وتخزين حالة الجلسة
- [backend](architecture/backend.md) — Worker للمصادقة وتقييم المنهج وطلب إجابات المساعد عبر Workers AI
- [shared](architecture/shared.md) — shared للتحقق المشترك من مدخلات تسجيل الطالب
- [front-deploy](architecture/front-deploy.md) — عرض مستقل للعميل
