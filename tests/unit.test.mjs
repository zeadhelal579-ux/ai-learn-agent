// Covers pure curriculum, request validation and AI behavior independently of storage.
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answers as correct, content, placement } from './support.mjs';

const temp=(await readFile('/tmp/ai-track-active-audit','utf8')).trim();
for(const name of ['curriculum','http','ai']) {
  execFileSync(temp+'/node_modules/.bin/esbuild',[temp+'/backend/src/'+name+'.ts','--bundle','--platform=node','--format=esm','--outfile='+temp+'/'+name+'.mjs'],{stdio:'ignore'});
}
const { assessPlacement, roadmap, gradeQuiz, checkLessonAccess, planLessons, lessonView, levels }=await import(temp+'/curriculum.mjs');
const { readBody, numberIn, uuid }=await import(temp+'/http.mjs');
const { askMentor, dailyLimit }=await import(temp+'/ai.mjs');
const plan={start_level:'foundations',goal:'agents',version:content.version,weekly_hours:1,scores:{}};
const q=Array.from({length:10},(_,i)=>({id:'q'+i,options:['A','B'],correct:0}));
const picks=score=>Object.fromEntries(q.map((row,i)=>[row.id,Number(i>=score)]));

for(const [expected,count,goal] of [['foundations',0,'agents'],['llm',4,'agents'],['agents',8,'agents'],['foundations',8,'foundations']]) {
  test('02 placement '+expected+' from '+count+' correct '+goal,()=>{
    const answers=Object.fromEntries(Object.entries(correct).map(([key,value],index)=>[key,index<count?value:3]));
    assert.equal(assessPlacement({...placement,goal,answers}).startLevel,expected);
  });
}
test('02 distinguishes 60 and 70 percent and rejects malformed answers',()=>{
  assert.equal(gradeQuiz(q,picks(6)).passed,false);
  assert.equal(gradeQuiz(q,picks(7)).passed,true);
  assert.throws(()=>gradeQuiz(q,{q0:1}),{status:400});
});
test('02 roadmap schedules unfinished work and enforces prerequisite scopes',()=>{
  const done=new Set(['dev-environment']);
  const items=roadmap(plan,done,[]).items;
  assert.equal(items[0].status,'completed');
  assert.equal(items[1].status,'available');
  assert.equal(items[2].status,'locked');
  assert.ok(items.some(row=>row.weekEnd>row.week));
  assert.throws(()=>checkLessonAccess(plan,done,'vectors'),{status:409});
  assert.throws(()=>checkLessonAccess({...plan,goal:'foundations'},done,'rag'),{status:404});
  assert.throws(()=>planLessons({...plan,version:'past'}),{status:409});
});
test('02 course structure and public rendering model keep internal answers and chunks private',()=>{
  const ids=levels.flatMap(level=>level.lessonIds);
  assert.equal(ids.length,21);
  assert.equal(new Set(ids).size,21);
  assert.equal(Object.values(content.lessons).filter(lesson=>lesson.kind==='project').length,3);
  for(const lesson of Object.values(content.lessons)) {
    assert.ok(lesson.markdown.length);
    const view=lessonView(lesson);
    assert.equal(view.chunks,undefined);
    assert.ok(view.quiz.every(row=>row.correct===undefined && row.explanation===undefined));
  }
});
test('02 numeric and JSON validation boundaries',async()=>{
  assert.equal(numberIn(1,1,20,'time'),1);
  assert.throws(()=>numberIn('1',1,20,'time'),{status:400});
  assert.throws(()=>uuid('plain-text'),{status:400});
  await assert.rejects(readBody(new Request('http://localhost',{method:'POST',body:'[]',headers:{'Content-Type':'application/json'}})),{status:400});
});
test('02 AI grounding prioritizes relevant chunks, limits output and sends no app secrets',async()=>{
  let seen;
  const lesson=content.lessons.rag;
  const result=await askMentor({SUPABASE_SERVER_KEY:'private-fixture',AI_MODEL:'mock',AI:{run:async(_,input)=>{
    seen=input;
    return {choices:[{message:{content:'ج'.repeat(6000)}}]};
  }}},lesson,'llm','hint','تقسيم المستندات',[],[content.lessons.embeddings]);
  assert.equal(result.answer.length,5000);
  assert.ok(result.sources.length<=3);
  assert.ok(result.sources.every(source=>[lesson.id,'embeddings'].includes(source.lessonId)));
  assert.equal(seen.max_tokens,600);
  assert.match(seen.messages[0].content,/short hint/);
  assert.doesNotMatch(JSON.stringify(seen),/private-fixture/);
  assert.equal(dailyLimit('bad',60),0);
  assert.equal(dailyLimit(undefined,60),60);
});
test('02 AI fails safely for missing binding and rejects empty provider output',async()=>{
  const items=[content.lessons.rag,'llm','explain','question',[],[]];
  await assert.rejects(askMentor({},...items),{status:503});
  await assert.rejects(askMentor({AI_MODEL:'mock',AI:{run:async()=>({response:''})}},...items),/Empty model/);
});

test('mentor stops waiting when the provider never answers', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const result = askMentor({AI_MODEL:'mock', AI:{run:()=>new Promise(()=>{})}},
    content.lessons.rag,'llm','explain','question',[],[]);
  const rejection = assert.rejects(result, /Model timed out/);
  t.mock.timers.tick(15000);
  await rejection;
});

test('account limits stop requests before database work',async()=>{
  execFileSync(temp+'/node_modules/.bin/esbuild',[temp+'/backend/src/index.ts','--bundle','--platform=node','--format=esm','--outfile='+temp+'/limits.mjs'],{stdio:'ignore'});
  const worker=(await import(temp+'/limits.mjs')).default;
  for(const sourceAllowed of [false,true]){
    let checkedHandle=false;
    const env={SUPABASE_URL:'http://127.0.0.1:1',SUPABASE_PUBLIC_KEY:'fixture',SUPABASE_SERVER_KEY:'fixture',
      ACCOUNT_SOURCE_LIMIT:{limit:async()=>({success:sourceAllowed})},
      ACCOUNT_HANDLE_LIMIT:{limit:async()=>{checkedHandle=true;return {success:false};}}};
    const request=new Request('http://localhost/api/accounts/register',{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({handle:'fixture_user'})});
    const result=await worker.fetch(request,env);
    assert.equal(result.status,429);
    assert.equal(result.headers.get('Retry-After'),'60');
    assert.equal(checkedHandle,sourceAllowed);
  }
});
