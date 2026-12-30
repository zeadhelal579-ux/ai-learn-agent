# AI Track · backend

Worker للمصادقة وتقييم المنهج وطلب إجابات المساعد عبر Workers AI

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

- [content/track.mjs](../../backend/content/track.mjs)
- [scripts/build-content.mjs](../../backend/scripts/build-content.mjs) — `sections`، `add`
- [src/ai.ts](../../backend/src/ai.ts) — `terms`، `chatReady`، `dailyLimit`، `askMentor`
- [src/curriculum.ts](../../backend/src/curriculum.ts) — `Level`، `Question`، `Lesson`، `Plan`، `ProjectState`، `publicQuestions`، `lessonView`، `placementView`، `grade`، `gradeQuiz`، `assessPlacement`، `planLessons`، `roadmap`، `checkLessonAccess`
- [src/db.ts](../../backend/src/db.ts) — `Env`، `User`، `Membership`، `config`، `Database`
- [src/http.ts](../../backend/src/http.ts) — `ApiError`، `json`، `readBody`، `requiredText`، `numberIn`، `uuid`
- [src/index.ts](../../backend/src/index.ts) — `Attempt`، `Help`، `Invite`، `digest`، `recoveryCode`، `accountRoute`، `missing`، `requirePlan`، `completedLessons`، `currentRoadmap`، `studentLesson`، `leaderRoute`، `chatHistory`، `route`
- [supabase/.temp/linked-project.json](../../backend/supabase/.temp/linked-project.json)
- [supabase/bootstrap.sql](../../backend/supabase/bootstrap.sql)
- [supabase/migrations/202612020001_track.sql](../../backend/supabase/migrations/202612020001_track.sql) — `public.cohorts`، `public.memberships`، `public.invites`، `public.study_plans`، `public.lesson_attempts`، `public.lesson_progress`، `public.help_requests`، `public.ai_usage`
- [supabase/migrations/202612020002_invite_accounts.sql](../../backend/supabase/migrations/202612020002_invite_accounts.sql) — `public.account_recovery`
- [tsconfig.json](../../backend/tsconfig.json)

[مخطط النظام](../ARCHITECTURE.md)

## استرجاع الحساب ومزامنة لوحة الليدر

تطبق حدود المصدر واسم المستخدم قبل الوصول إلى خدمة الهوية. عند فشل الانضمام يبحث الخادم عن العضوية أولًا لحماية الحساب إذا ضاع رد عملية ناجحة. تعالج محاولة الاسترجاع المرفوضة تحديث الرمز بشرط تطابق البصمة. يبقى تنظيف الحساب ومزامنة الرمز بحاجة لمراجعة تشغيلية إذا انقطعت الخدمتان معًا.

يقرأ cohortProgress دفعات مرتبة حسب المستخدم والدرس، ويزيد offset بعدد السجلات العائدة حتى تنفد النتائج. اختبر tests/leader-capacity.test.mjs إجمالي 1008 إنجازات.
