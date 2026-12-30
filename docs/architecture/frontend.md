# AI Track · frontend

واجهة الطالب والليدر وتخزين حالة الجلسة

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

- [src/api.ts](../../frontend/src/api.ts) — `ApiError`، `Membership`، `Question`، `Level`، `Placement`، `Item`، `Roadmap`، `Lesson`، `Help`، `LeaderOverview`، `request`، `errorText`
- [src/common.tsx](../../frontend/src/common.tsx) — `Icon`، `Message`، `Loading`، `useLoad`، `LoadError`، `Questions`، `Navigate`، `navClick`، `inviteFromLocation`
- [src/leader.tsx](../../frontend/src/leader.tsx) — `ReviewForm`، `send`، `InvitePanel`، `submit`، `Leader`، `refresh`، `update`
- [src/lesson-markdown.tsx](../../frontend/src/lesson-markdown.tsx) — `nodeText`، `linkFor`، `LessonMarkdown`
- [src/main.tsx](../../frontend/src/main.tsx) — `DemoRole`، `Auth`، `Mode`، `changeMode`، `submit`، `signInDemo`، `Join`، `submit`، `SignedIn`، `choose`، `WithAuth`، `App`
- [src/student.tsx](../../frontend/src/student.tsx) — `PlacementForm`، `submit`، `PlanPage`، `reschedule`، `ChatMessage`، `Mentor`، `submit`، `HelpPanel`، `submit`، `LessonWork`، `submit`، `LessonPage`، `Student`، `refresh`
- [tsconfig.json](../../frontend/tsconfig.json)

[مخطط النظام](../ARCHITECTURE.md)
