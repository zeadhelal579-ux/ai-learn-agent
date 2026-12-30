// Run against a disposable loopback preview only. Install Playwright outside the app.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const base = "http://127.0.0.1:9324";
const login = base + "/";
const dest = /#home/;
async function check(width) {
  const browser = await chromium.launch({
    executablePath: process.env.PREVIEW_CHROME,
  });
  try {
    if (process.env.CHECK_LOCAL === '1') {
      const port = Number(process.env.LOCAL_PORT || 8794);
      const origin = 'http://127.0.0.1:' + port;
      for (const width of [390, 970]) {
        const page = await browser.newPage({ viewport: { width, height: 844 } });
        page.setDefaultTimeout(10000);
        const errors = [];
        page.on('pageerror', err => errors.push(err.message));
        await page.route('**/*', route => new URL(route.request().url()).origin === origin
          ? route.continue() : route.abort());
        await page.goto(origin + '/');
        const quick = page.getByRole('button', { name: 'zead', exact: true });
        await quick.waitFor();
        const token = page.waitForResponse(r => r.url().includes('/auth/v1/token'));
        await quick.click();
        assert.equal((await token).status(), 200);
        await page.getByRole('heading', { name: 'اختبار تحديد المستوى' }).waitFor();
        await page.reload();
        await page.getByRole('button', { name: 'خروج', exact: true }).click();
        await quick.waitFor();
        assert.deepEqual(errors, []);
        console.log('PASS local zead', origin, width);
        await page.close();
      }
      return;
    }
    const page = await browser.newPage({
      viewport: { width, height: 844 },
    });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === base
        ? route.continue()
        : route.abort(),
    );
    const click = (sel) => page.locator(sel).first().click();
    const button = (name) =>
      page.getByRole("button", { name, exact: true }).first().click();
    const verify = (text) =>
      page.getByText(text, { exact: false }).first().waitFor();
    const fill = async (password) => {
      await page.locator("[name=email]").first().fill("zeadtest@gmail.com");
      await page.locator("[name=password]").first().fill(password);
      await button("دخول");
    };
    await page.goto(login);
    await page.waitForLoadState("networkidle");
    await fill("bad12345");
    await verify("بيانات التجربة غير صحيحة");
    await page.evaluate(() =>
      document.addEventListener(
        "submit",
        (event) => {
          const form = event.target.elements;
          if (
            form.email.value === "zeadtest@gmail.com" &&
            form.password.value === "12345"
          )
            sessionStorage.setItem("filled", (sessionStorage.getItem("filled") || "") + "ok");
        },
        true,
      ),
    );
    await button("zead");
    await page.waitForURL(dest);
    assert.equal(
      await page.evaluate(() => sessionStorage.getItem("filled")),
      "ok",
    );
    await page.reload();
    await page.waitForURL(dest);
    await click("#apply");
    await click("#next");
    await verify("1 من 3");
    await click("#reset");
    await verify("تمت إعادة الضبط");
    await click("#desk a");
    await page.waitForLoadState("networkidle");
    await fill("12345");
    await page.waitForURL(dest);
    await page.reload();
    await page.waitForURL(dest);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    assert.deepEqual(errors, []);
    console.log("PASS", base, width);
  } finally {
    await browser.close();
  }
}
(async () => {
  for (const width of process.env.CHECK_LOCAL === "1" ? [390] : [390, 1366]) {
    await check(width);
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
