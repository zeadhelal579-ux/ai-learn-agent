// Tests the actual built React UI in isolated browsers against the local fixture.
import { expect, test } from '@playwright/test';
import { createRequire } from 'node:module';
import { base, call, code, content, fixtureCohort, pair, placement, register } from './support.mjs';
const require=createRequire(import.meta.url);
const axe=require.resolve('axe-core/axe.min.js');

test.beforeEach(async({page})=>{
  await page.route('**/*',route=>route.request().url().startsWith(base) ? route.continue() : route.abort());
});
async function signIn(page,handle) {
  await page.goto(base);
  await page.getByRole('button',{name:'الدخول باسم المستخدم',exact:true}).click();
  await page.getByLabel('اسم المستخدم',{exact:true}).fill(handle);
  await page.getByLabel('كلمة السر',{exact:true}).fill('fixture-Pass-1234');
  await page.getByRole('button',{name:'تسجيل الدخول',exact:true}).click();
}
async function setPlacement(page) {
  const questions=page.locator('fieldset.question');
  await expect(questions).toHaveCount(content.placementQuestions.length);
  for(const [index, entry] of content.placementQuestions.entries()){
    await questions.nth(index).getByRole('radio').nth(entry.correct).check();
  }
  await page.getByRole('button',{name:'اعرض خطتي'}).click();
}
async function createStudentWithPlan() {
  const {student}=await pair();
  await call('/api/placement',{...student,body:placement,status:201});
  return student;
}
test('09 invite creation, legacy student placement, AI, progress and reload', async({page,browser})=>{
  const owner=await fixtureCohort();
  const leader=await register(owner.invite,{extra:{name:'ليدر تجريبي'}});
  await signIn(page,leader.handle);
  await expect(page.getByRole('heading',{name:'لوحة الليدر'})).toBeVisible();
  await page.getByRole('button',{name:'الدعوات',exact:true}).click();
  await page.getByRole('button',{name:'أنشئ دعوة',exact:true}).click();
  const invite=await page.getByLabel('رابط الدعوة',{exact:true}).inputValue();
  const student=await register(new URLSearchParams(new URL(invite).hash.slice(1)).get('invite'),{extra:{name:'طالب تجريبي'}});
  const other=await browser.newContext();
  try {
    const studentPage=await other.newPage();
    await studentPage.route('**/*',route=>route.request().url().startsWith(base) ? route.continue() : route.abort());
    await signIn(studentPage,student.handle);
    await expect(studentPage.getByRole('heading',{name:'اختبار تحديد المستوى'})).toBeVisible();
    await setPlacement(studentPage);
    await expect(studentPage.getByRole('heading',{name:'خطة التعلّم'})).toBeVisible();
    await studentPage.getByRole('link',{name:'افتح الدرس',exact:true}).click();
    await expect(studentPage.getByRole('heading',{name:'مساعد الدرس'})).toBeVisible();
    await studentPage.getByLabel('سؤالك',{exact:true}).fill('إيه فايدة الأدوات؟');
    await studentPage.getByRole('button',{name:'ابعت السؤال'}).click();
    await expect(studentPage.locator('.chat-message.assistant')).toContainText('المساعد التجريبي');
    await expect(studentPage.locator('.sources a').first()).toHaveAttribute('href',/^#/);
    await expect(studentPage.locator('.chat-message.assistant b')).toHaveCount(0);
    await studentPage.getByRole('button',{name:'تمت المذاكرة'}).click();
    await expect(studentPage.getByText('الوحدة دي مكتملة.')).toBeVisible();
    await studentPage.reload();
    await expect(studentPage.getByText('الوحدة دي مكتملة.')).toBeVisible();
    await page.getByRole('button',{name:'الطلاب',exact:true}).click();
    await page.getByRole('button',{name:'حدّث البيانات'}).click();
    await expect(page.getByRole('cell',{name:'طالب تجريبي'})).toBeVisible();
  } finally {await other.close();}
});

for(const viewport of [{width:320,height:750},{width:768,height:900},{width:1440,height:900}]) {
  test('10 RTL and no horizontal overflow at '+viewport.width,async({page})=>{
    await page.setViewportSize(viewport);
    await page.goto(base);
    await expect(page.getByRole('button',{name:'تسجيل الدخول',exact:true})).toBeVisible();
    expect(await page.locator('html').getAttribute('dir')).toBe('rtl');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    const user=await createStudentWithPlan();
    await signIn(page,user.handle);
    await expect(page.getByRole('heading',{name:'خطة التعلّم'})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    await page.getByRole('link',{name:'افتح الدرس',exact:true}).click();
    await expect(page.locator('.prose h1')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  });
}

test('11 keyboard access and axe on login and roadmap',async({page},testInfo)=>{
  await page.goto(base);
  const handle=page.getByLabel('البريد الإلكتروني',{exact:true});
  await expect(handle).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(handle).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('كلمة السر',{exact:true})).toBeFocused();
  const records=[];
  const axeUrl=base+'/assets/audit-axe.js';
  await page.route(axeUrl, route=>route.fulfill({path:axe,contentType:'text/javascript'}));
  async function scan(name) {
    await page.addScriptTag({url:axeUrl});
    const result=await page.evaluate(async()=>await window.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}));
    records.push({page:name,violations:result.violations.map(x=>({id:x.id,impact:x.impact,targets:x.nodes.map(n=>n.target)}))});
  }
  await scan('login');
  const user=await createStudentWithPlan();
  await signIn(page,user.handle);
  await expect(page.getByRole('heading',{name:'خطة التعلّم'})).toBeVisible();
  await scan('roadmap');
  await testInfo.attach('axe-results',{body:JSON.stringify(records,null,2),contentType:'application/json'});
  expect(records.flatMap(item=>item.violations)).toEqual([]);
});

test('12 initial desktop and mobile baselines',async({page},testInfo)=>{
  test.skip(testInfo.project.name!=='chromium','baselines recorded with Chromium');
  const user=await createStudentWithPlan();
  for(const [label,viewport] of [['mobile',{width:390,height:844}],['desktop',{width:1440,height:900}]]) {
    await page.setViewportSize(viewport);
    await page.goto(base);
    if(label==='mobile') {
      await expect(page.getByRole('button',{name:'تسجيل الدخول',exact:true})).toBeVisible();
      await page.screenshot({path:'docs/audit/screenshots/login-mobile.png',animations:'disabled'});
      await signIn(page,user.handle);
    }
    await expect(page.getByRole('heading',{name:'خطة التعلّم'})).toBeVisible();
    await page.screenshot({path:'docs/audit/screenshots/roadmap-'+label+'.png',animations:'disabled'});
  }
});

test('09 student signs up with four fields, enrolls once and logs in by email',async({page})=>{
  const email='audit-signup-'+code(5)+'@example.test';
  await page.goto(base+'/?view=signup');
  await expect(page.locator('form.auth-panel input')).toHaveCount(4);
  for (const removed of ['اسم العرض','اسم المستخدم','رمز الدعوة','رمز استرجاع جديد']) {
    await expect(page.getByLabel(removed,{exact:true})).toHaveCount(0);
  }
  await page.getByLabel('الاسم',{exact:true}).fill('طالب تسجيل تجريبي');
  await page.getByLabel('البريد الإلكتروني',{exact:true}).fill(email);
  await page.getByLabel('كلمة السر',{exact:true}).fill('fixture-Pass-1234');
  await page.getByLabel('رقم التليفون',{exact:true}).fill('٠١٢٣٤٥٦٧٨٩٠');
  await page.getByRole('button',{name:'إنشاء حساب',exact:true}).click();
  await expect(page.getByRole('heading',{name:'اختبار تحديد المستوى'})).toBeVisible();
  await page.getByRole('button',{name:'خروج',exact:true}).click();
  await page.goto(base);
  await page.getByLabel('البريد الإلكتروني',{exact:true}).fill(email);
  await page.getByLabel('كلمة السر',{exact:true}).fill('fixture-Pass-1234');
  await page.getByRole('button',{name:'تسجيل الدخول',exact:true}).click();
  await expect(page.getByRole('heading',{name:'اختبار تحديد المستوى'})).toBeVisible();
  await expect(page.getByRole('combobox',{name:'الدفعة النشطة'})).toHaveCount(0);
});

for (const [role, path, heading] of [
  ['هوست', '/', 'لوحة الليدر'],
  ['ستيودنت', '/?view=signup', /اختبار تحديد المستوى|خطة التعلّم/],
]) {
  test('demo shortcut signs in as '+role, async({page,request})=>{
    const config = await (await request.get(base+'/api/config')).json();
    test.skip(!config.demoAvailable, 'Run the local fixture with both demo accounts configured.');
    await page.goto(base+path);
    await page.getByRole('button',{name:role,exact:true}).click();
    await expect(page.getByRole('heading',{name:heading})).toBeVisible();
  });
}
