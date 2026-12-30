// Browser check for the full Vite deployment.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const base = process.env.PREVIEW_URL || "http://127.0.0.1:9324";
async function check(width) {
  const browser = await chromium.launch({ executablePath: process.env.PREVIEW_CHROME });
  try {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(base);
    await page.getByRole("button", { name: "zead", exact: true }).click();
    await page.getByRole("heading", { name: "خطة التعلّم" }).waitFor();
    await page.getByRole("link", { name: "افتح الدرس", exact: true }).click();
    await page.getByLabel("سؤالك").fill("Explain cross validation");
    await page.getByRole("button", { name: "ابعت السؤال" }).click();
    await page.getByText("مساعد العرض التجريبي", { exact: false }).waitFor();
    await page.getByRole("button", { name: "خروج", exact: true }).click();
    await page.getByRole("button", { name: "هوست", exact: true }).click();
    await page.getByRole("heading", { name: "لوحة الليدر" }).waitFor();
    await page.getByRole("button", { name: "المشاريع", exact: true }).click();
    await page.getByRole("heading", { name: "مشاريع للمراجعة" }).waitFor();
    await page.getByLabel("ملاحظات المراجعة").first().fill("مراجعة تجريبية");
    await page.getByRole("button", { name: "اقبل المشروع" }).first().click();
    await page.getByRole("heading", { name: "مشروع تصنيف وتقييم · مريم خالد" }).waitFor({ state: "hidden" });
    assert.deepEqual(errors, []);
    console.log("PASS full preview", width);
  } finally { await browser.close(); }
}
(async () => { for (const width of [390, 1366]) await check(width); })().catch(error => { console.error(error); process.exitCode = 1; });
