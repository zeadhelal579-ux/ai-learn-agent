# ملف المشروع قبل الاختبار

منصة تراك AI ببنية React وTypeScript وVite، وواجهة API على Cloudflare Workers. Supabase Auth يدير تسجيل الدخول، وSupabase Postgres يحفظ الأدوار والخطط والتقدم. Workers AI يولّد ردود المساعد. كل من الواجهة ونصوص الدروس يُجهّز وقت البناء. المشروع فيه 3 مستويات و21 وحدة و3 مشاريع. فيه RTL ودعوات وأدوار ضيف وطالب وليدر. المشروع لا يستخدم مدفوعات أو ملفات مرفوعة أو أجهزة IoT أو WebSockets أو طوابير تشغيل.

| المجموعة | المسارات والجهة |
|---|---|
| عام | GET /api/health, /api/config, /api/license وPOST /api/accounts/register, /api/accounts/recover |
| حساب | GET /api/me وPOST /api/cohorts/join بعد تحقق الجلسة |
| طالب | GET/POST /api/placement، GET/PATCH /api/roadmap، GET /api/lessons/:id، POST /api/lessons/:id/complete، GET/POST /api/help، POST /api/chat |
| ليدر | GET /api/leader، POST/PATCH /api/leader/invites، PATCH /api/leader/help، PATCH /api/leader/projects |

الواجهة تعرض الدخول والإنشاء والاسترجاع والانضمام والخطة والاختبارات ولوحة الليدر من المسار الرئيسي، وصفحة الدرس من `/lesson/:id`. صلاحية الحساب والدفعة تُفحص في الباك إند. لم تكن هناك حزمة اختبارات مستقلة للمشروع قبل هذه الجولة. مسار الشرح الحالي مثبت في `track-1`. المجلد لا يحتوي مستودع Git، فاستُخدمت بصمات SHA-256 للتحقق من سلامة ملفات المشروع. نتيجة البناء وتجربة الحزمة وملفات الحالة تحت [السجلات](logs/).
