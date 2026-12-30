# تشغيل اختبارات تراك AI

شغّل الأوامر من جذر المشروع. الاختبارات تستخدم PostgreSQL محلي ونسخة بناء مؤقتة. تحتاج Node.js وnpm و`initdb` و`pg_ctl` و`psql` و`pg_dump` و`pg_restore`. خادم الاختبار يستخدم المنفذ المحلي 8794. قاعدة الاختبار تستخدم socket محلي في مجلد مؤقت ومنفذ 55463.

```bash
npm --prefix tests ci
bash tests/prepare.sh
bash tests/fixtures/run.sh
```

في نافذة تانية من جذر المشروع:

```bash
node --test --test-concurrency=1 tests/*.test.mjs
PLAYWRIGHT_BROWSERS_PATH=/tmp/ai-track-browsers tests/node_modules/.bin/playwright install chromium firefox
PLAYWRIGHT_BROWSERS_PATH=/tmp/ai-track-browsers tests/node_modules/.bin/playwright test --config tests/playwright.config.mjs --project chromium --project firefox
```

الملفات تستخدم حسابات واستجابات تجريبية. محاكاة Data API تستخدم PostgreSQL الحقيقي وتطبّق حد الصفوف المعتاد. لإعادة اختبار WebKit أضفه إلى أمر التثبيت وإلى المشاريع على بيئة تدعم مكتباته. يُغلق خادم الاختبار بإيقاف `run.sh`. جولة الاختبار الأصلية متاحة في [التقرير](../docs/audit/REPORT.md).
