// Reconciles the leader's aggregate with PostgreSQL when the API has its standard row cap.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { call, content, fixtureCohort, register } from './support.mjs';

test('08 leader totals reconcile for 48 learners with 21 completions each',async()=>{
  const {invite,cohort}=await fixtureCohort();
  const leader=await register(invite);
  const host=(await readFile('/tmp/ai-track-audit-db','utf8')).trim();
  const db=new pg.Client({host,port:55463,user:'postgres',database:'postgres'});
  await db.connect();
  try {
    await db.query(`with users as (
      insert into auth.users(email,fixture_password,email_confirmed_at)
      select $1::uuid::text||'-'||seq||'@fixture.invalid','fixture',now() from generate_series(1,48) seq returning id
    ), members as (
      insert into public.memberships(cohort_id,user_id,display_name,role)
      select $1,id,'Fixture student','student' from users returning user_id
    ), plans as (
      insert into public.study_plans(cohort_id,user_id,version,start_level,goal,weekly_hours,scores)
      select $1,user_id,$2,'foundations','agents',3,'{}' from members returning user_id
    )
    insert into public.lesson_progress(cohort_id,user_id,lesson_id)
    select $1,user_id,unnest($3::text[]) from plans`,[cohort,content.version,Object.keys(content.lessons)]);
    const expected=(await db.query('select count(*) as count from public.lesson_progress where cohort_id=$1',[cohort])).rows[0];
    const {students}=(await call('/api/leader',leader)).data;
    assert.equal(students.length,48);
    assert.equal(students.reduce((sum,row)=>sum+row.completed,0),Number(expected.count));
  } finally {await db.end();}
});
