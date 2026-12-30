// Exercises product contracts and role boundaries against local PostgreSQL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { call, code, content, faults, fixtureCohort, login, pair, password, placement, register } from './support.mjs';

const { leader, student, cohort, invite } = await pair();
const other = await register(invite);

test('04 public config, health and license use safe JSON and no private keys',async()=>{
  const health=await call('/api/health');
  assert.equal(health.data.version,content.version);
  assert.match(health.headers.get('content-type'),/application\/json/);
  assert.equal(health.headers.get('cache-control'),'no-store');
  assert.deepEqual(Object.keys((await call('/api/config')).data).sort(),['supabaseKey','supabaseUrl']);
  assert.match((await call('/api/license')).data.license,/MIT License/);
});
test('06 guests, invalid identity, roles and cross-cohort membership',async()=>{
  for(const path of ['/api/me','/api/placement','/api/roadmap','/api/help','/api/leader','/api/lessons/tool-interface']) {
    assert.equal((await call(path,{cohort,status:401})).data.error.code,'login_required');
  }
  await call('/api/me',{token:'invalid-fixture-token',status:401});
  await call('/api/leader',{...student,status:403});
  await call('/api/leader/invites',{...student,body:{maxUses:1,days:1},status:403});
  await call('/api/roadmap',{...leader,status:403});
  await call('/api/me',{...student});
  assert.equal((await call('/api/leader',{...leader,cohort:randomUUID(),status:403})).data.error.code,'cohort_access');
});
test('06 student invite ignores claimed role, supports membership reuse, and revoked invites close',async()=>{
  const extra=await register(invite,{extra:{role:'leader',user_id:leader.handle}});
  assert.equal((await call('/api/me',extra)).data.memberships[0].role,'student');
  assert.equal((await call('/api/cohorts/join',{...extra,body:{name:'Test Name',code:invite}})).data.cohort,cohort);
  const newInvite=(await call('/api/leader/invites',{...leader,body:{maxUses:1,days:1},status:201})).data;
  await call('/api/leader/invites',{...leader,method:'PATCH',body:{id:newInvite.id}});
  await call('/api/accounts/register',{body:{handle:'qa_'+code(5),invite:newInvite.code,password,name:'Fixture',recoveryCode:code(16)},status:404});
});
test('05 assessment contract, validation, lesson lock and plan persistence',async()=>{
  await call('/api/roadmap',{...student,status:409});
  const quiz=(await call('/api/placement',student)).data;
  for (const item of quiz.questions) assert.deepEqual(Object.keys(item).sort(),['id','options','text']);
  await call('/api/placement',{...student,body:{...placement,answers:{}},status:400});
  await call('/api/placement',{...student,body:{...placement,version:'old-version'},status:409});
  await call('/api/placement',{...student,body:{...placement,weeklyHours:0},status:400});
  await call('/api/placement',{...student,raw:'{',status:400});
  await call('/api/placement',{...student,raw:'{}',contentType:'text/plain',status:415});
  await call('/api/placement',{...student,raw:JSON.stringify({large:'x'.repeat(17000)}),status:413});
  const first=(await call('/api/placement',{...student,body:placement,status:201})).data;
  assert.equal(first.startLevel,'agents');
  assert.equal(first.items.length,7);
  await call('/api/placement',{...student,body:{...placement,weeklyHours:10},status:201});
  assert.equal((await call('/api/roadmap',student)).data.weeklyHours,3);
  await call('/api/lessons/agent-loop',{...student,status:409});
  await call('/api/lessons/no-module',{...student,status:404});
});
test('07 cross-origin headers, asset security headers and protected fixture data',async()=>{
  const response=await fetch('http://127.0.0.1:8794/');
  assert.equal(response.headers.get('x-content-type-options'),'nosniff');
  assert.match(response.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  assert.equal(response.headers.get('referrer-policy'),'no-referrer');
  const {headers}=await call('/api/health',{extraHeaders:{Origin:'https://fixture-origin.invalid'}});
  assert.equal(headers.get('access-control-allow-origin'),null);
  await call('/fixture/rest/v1/study_plans',{extraHeaders:{apikey:'audit-fixture-public'},status:403});
});
test('08 misses, retries, prerequisites, project revisions, progress and help',async()=>{
  let roadmap=(await call('/api/roadmap',student)).data;
  const {next}=roadmap;
  const lesson=(await call('/api/lessons/'+next,student)).data;
  assert.ok(lesson.markdown.length>200);
  assert.ok(lesson.quiz.every(q=>!Object.hasOwn(q,'correct')));
  await call('/api/help',{...student,body:{lessonId:next,note:'محتاج مساعدة في التمرين ده.'},status:201});
  assert.equal((await call('/api/help',other)).data.length,0);
  const help=(await call('/api/leader',leader)).data.help[0];
  const foreign=await pair();
  await call('/api/leader/help',{...foreign.leader,method:'PATCH',body:{id:help.id,reply:'رد تجريبي'},status:404});
  await call('/api/leader/help',{...leader,method:'PATCH',body:{id:help.id,reply:'راجع المثال الأول.'}});
  assert.equal((await call('/api/help',student)).data[0].reply,'راجع المثال الأول.');
  let checkedFailure=false;
  for(const item of roadmap.items.slice(0,-1)) {
    const quiz=content.lessons[item.id].quiz;
    if(quiz.length && !checkedFailure) {
      const wrong=Object.fromEntries(quiz.map(q=>[q.id,(q.correct+1)%q.options.length]));
      const failed=(await call('/api/lessons/'+item.id+'/complete',{...student,body:{attemptId:randomUUID(),answers:wrong}})).data;
      assert.equal(failed.status,'failed');
      assert.equal((await call('/api/roadmap',student)).data.next,item.id);
      checkedFailure=true;
    }
    const body={attemptId:randomUUID(),answers:Object.fromEntries(content.lessons[item.id].quiz.map(q=>[q.id,q.correct]))};
    const path='/api/lessons/'+item.id+'/complete';
    const done=await Promise.all([call(path,{...student,body}),call(path,{...student,body})]);
    assert.ok(done.every(r=>r.data.status==='passed'));
  }
  assert.equal(checkedFailure,true);
  const project=roadmap.items.at(-1);
  const path='/api/lessons/'+project.id+'/complete';
  const body={attemptId:randomUUID(),projectText:'ملخص تجريبي مفصل يوضح الأدوات التي اختبرتها وطريقة التحقق من النتيجة.'};
  assert.equal((await call(path,{...student,body})).data.status,'pending');
  const firstReview=(await call('/api/leader',leader)).data.projects[0];
  assert.equal((await call('/api/roadmap',student)).data.items.at(-1).status,'in_review');
  await call('/api/leader/projects',{...leader,method:'PATCH',body:{id:firstReview.id,status:'changes',note:'كمّل القياسات المطلوبة.'}});
  assert.equal((await call('/api/roadmap',student)).data.items.at(-1).status,'changes');
  await call(path,{...student,body:{...body,attemptId:randomUUID()}});
  const secondReview=(await call('/api/leader',leader)).data.projects[0];
  await call('/api/leader/projects',{...leader,method:'PATCH',body:{id:secondReview.id,status:'passed',note:'تمت المراجعة.'}});
  roadmap=(await call('/api/roadmap',{...student,method:'PATCH',body:{weeklyHours:4}})).data;
  assert.equal(roadmap.next,null);
  assert.equal(roadmap.items.filter(item=>item.status==='completed').length,7);
  assert.equal(roadmap.items.at(-1).review,'تمت المراجعة.');
  assert.equal((await call('/api/roadmap',{...student,token:await login(student.handle)})).data.next,null);
});
test('08 AI citations and per-student quota preserve reading',async()=>{
  const body={lessonId:'tool-interface',question:'إيه مسؤولية الأدوات في الدرس؟',mode:'explain'};
  for (const mode of ['explain','hint']) {
    const result=(await call('/api/chat',{...student,body:{...body,mode}})).data;
    assert.match(result.answer,/[\u0600-\u06ff]/);
    assert.ok(result.sources.length<=3 && result.sources.every(q=>content.lessons[q.lessonId]));
  }
  const reject=await call('/api/chat',{...student,body,status:429});
  assert.equal(reject.data.error.code,'chat_quota');
  assert.ok(Number(reject.headers.get('retry-after'))>0);
  assert.ok((await call('/api/lessons/tool-interface',student)).data.markdown);
});
test('06 happy account recovery rotates the code and updates password',async()=>{
  const {invite}=await fixtureCohort();
  const account=await register(invite);
  const body={handle:account.handle,password:'Updated-fixture-1234',recoveryCode:account.recoveryCode,newRecoveryCode:code(16)};
  await call('/api/accounts/recover',{body});
  await login(account.handle,password,400);
  assert.ok(await login(account.handle,body.password));
  await call('/api/accounts/recover',{body:{...body,newRecoveryCode:code(16)},status:400});
});
test('14 AI and data service failure return safe results',async()=>{
  const fresh=await pair();
  await call('/api/placement',{...fresh.student,body:placement,status:201});
  try {
    await faults(['ai']);
    const failure=await call('/api/chat',{...fresh.student,body:{lessonId:'tool-interface',question:'ممكن تشرح الدرس؟',mode:'code'},status:503});
    assert.equal(failure.data.error.code,'chat_unavailable');
    await call('/api/roadmap',fresh.student);
    await faults(['rest']);
    assert.equal((await call('/api/roadmap',{...fresh.student,status:503})).data.error.code,'data_unavailable');
  } finally {await faults();}
});
test('14 failed recovery preserves the currently saved recovery code for retry',async()=>{
  const {invite}=await fixtureCohort();
  const user=await register(invite);
  const body={handle:user.handle,password:'Updated-fixture-4321',recoveryCode:user.recoveryCode,newRecoveryCode:code(16)};
  try {
    await faults(['password-once']);
    await call('/api/accounts/recover',{body,status:503});
    await call('/api/accounts/recover',{body});
  } finally {await faults();}
});
test('14 registration retry after temporary database failure can complete normally',async()=>{
  const {invite}=await fixtureCohort();
  const body={handle:'qa_'+code(6),password,invite,name:'Retry fixture',recoveryCode:code(16)};
  try {
    await faults(['join-once']);
    await call('/api/accounts/register',{body,status:503});
    await call('/api/accounts/register',{body,status:201});
  } finally {await faults();}
});
