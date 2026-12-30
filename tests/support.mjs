// Builds requests with disposable identities and known course fixtures.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export const base = 'http://127.0.0.1:8794';
const build = (await readFile("/tmp/ai-track-active-audit", "utf8")).trim();
export const content = JSON.parse(await readFile(build+"/backend/src/generated/curriculum.json"));
export const code = (length=12) => randomBytes(length).toString('hex');
export const password = 'fixture-Pass-1234';
export const answers = Object.fromEntries(content.placementQuestions.map(question=>[question.id,question.correct]));
export const placement = {version: content.version, goal: 'agents', weeklyHours: 3, answers};
export async function call(path, {method, token, cohort, body, raw, contentType, status=200, extraHeaders={}}={}) {
  const headers = new Headers(extraHeaders);
  if (cohort) headers.set('X-Cohort-Id',cohort);
  if (token) headers.set('Authorization','Bearer '+token);
  if (body || raw) headers.set('Content-Type', contentType ?? 'application/json');
  const response = await fetch(base+path,{method:method??(body||raw?'POST':'GET'),headers,body:raw??(body?JSON.stringify(body):undefined)});
  const text = await response.text();
  assert.equal(response.status,status,`${path}: ${text.slice(0,150)}`);
  return {data:text?JSON.parse(text):null,headers:response.headers};
}
export async function fixtureCohort() {
  const invite = code();
  const {data} = await call('/test/cohort',{body:{name:'Audit '+code(3),code:invite}});
  return {cohort:data.id, invite};
}
export async function register(invite, options={}) {
  const handle=options.handle??'qa_'+code(5), recoveryCode=options.recoveryCode??code(16);
  const {data}=await call('/api/accounts/register',{body:{name:handle,handle,password,invite,recoveryCode,...options.extra},status:201});
  return {handle,recoveryCode,cohort:data.cohort,token:await login(handle)};
}
export async function login(handle, secret=password, status=200) {
  const {data}=await call('/fixture/auth/v1/token?grant_type=password',{body:{email:handle+'@accounts.aitrack.invalid',password:secret},status});
  return data.access_token;
}
export async function pair() {
  const {invite,cohort}=await fixtureCohort();
  const leader=await register(invite);
  const {data}=await call('/api/leader/invites',{...leader,body:{maxUses:8,days:1},status:201});
  return {leader, student:await register(data.code),invite:data.code,cohort};
}
export const faults = (state=[],delay=0) => call('/test/fail',{body:{state,delay}});
