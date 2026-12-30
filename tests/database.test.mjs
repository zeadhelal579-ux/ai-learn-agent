// Checks transaction semantics, role grants, data constraints and recovery from a dump.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
const directory=(await readFile('/tmp/ai-track-audit-db','utf8')).trim();
const settings={host:directory,port:55463,user:'postgres',database:'postgres'};
const pool=new pg.Pool(settings);
const query=(sql,args)=>pool.query(sql,args);
async function registerFixture() {
  const id=randomUUID();
  await query("insert into auth.users(id,email,fixture_password,email_confirmed_at) values ($1,$2,'fixture',now())",[id,id+'@fixture.invalid']);
  return id;
}
test('03 migrations create protected tables and private RPCs',async()=>{
  const {rows}=await query(`select c.relname,c.relrowsecurity,
      has_table_privilege('anon',c.oid,'select') anonymous_read,
      has_table_privilege('authenticated',c.oid,'insert') authenticated_write
    from pg_class c where oid in ('public.study_plans'::regclass,'public.memberships'::regclass,'public.account_recovery'::regclass)`);
  assert.equal(rows.length,3);
  assert.ok(rows.every(r=>r.relrowsecurity&&!r.anonymous_read&&!r.authenticated_write));
  assert.equal((await query("select has_function_privilege('authenticated','public.track_join(uuid,text,text)','execute') p")).rows[0].p,false);
});
test('03 writes enforce foreign keys, roles and weekly-hour domains',async()=>{
  const [{id}]=(await query("insert into public.cohorts(name) values('Database fixture') returning id")).rows;
  const user=await registerFixture();
  await assert.rejects(query("insert into public.memberships values($1,$2,'Fake Name','bad-role',now())",[id,user]),{code:'23514'});
  await assert.rejects(query("insert into public.memberships values($1,$2,'Fake Name','student',now())",[id,randomUUID()]),{code:'23503'});
  await query("insert into public.memberships values($1,$2,'Fake Name','student',now())",[id,user]);
  await assert.rejects(query("insert into public.study_plans(cohort_id,user_id,version,start_level,goal,weekly_hours,scores) values ($1,$2,'test','agents','agents',0,'{}')",[id,user]),{code:'23514'});
});
test('03 a one-use invitation and duplicate join hold under concurrent requests',async()=>{
  const [{id}]=(await query("insert into public.cohorts(name) values('Concurrency fixture') returning id")).rows;
  const code=randomUUID().replaceAll('-','').repeat(2);
  await query("insert into public.invites(cohort_id,code_hash,max_uses,expires_at) values($1,$2,1,now()+interval '1 hour')",[id,code]);
  const users=await Promise.all([registerFixture(),registerFixture()]);
  const attempts=await Promise.all(users.map(user=>query("select public.track_join($1,$2,'Fixture') v",[user,code])));
  assert.equal(attempts.filter(r=>r.rows[0].v===id).length,1);
  const successful=users[attempts.findIndex(r=>r.rows[0].v===id)];
  assert.equal((await query("select public.track_join($1,$2,'Fixture') v",[successful,code])).rows[0].v,id);
  assert.equal((await query('select uses from public.invites where code_hash=$1',[code])).rows[0].uses,1);
});
test('03 per-user, cohort and global limits hold under concurrent requests',async()=>{
  const cohort=randomUUID(), user=randomUUID();
  const parallel=await Promise.all(Array.from({length:6},()=>query('select public.track_reserve_ai($1,$2,10000,2,1) yes',[cohort,user])));
  assert.equal(parallel.filter(r=>r.rows[0].yes).length,1);
  assert.equal((await query('select public.track_reserve_ai($1,$2,10000,2,1) yes',[cohort,randomUUID()])).rows[0].yes,true);
  assert.equal((await query('select public.track_reserve_ai($1,$2,10000,2,1) yes',[cohort,randomUUID()])).rows[0].yes,false);
  assert.equal((await query('select public.track_reserve_ai($1,$2,0,2,1) yes',[cohort,randomUUID()])).rows[0].yes,false);
});
test('03 backup and restore round trip on local throwaway database',async()=>{
  const db='audit_restore_'+randomUUID().replaceAll('-','');
  const env={...process.env,PGHOST:directory,PGPORT:'55463',PGUSER:'postgres',PGDATABASE:'postgres'};
  const {rows:[{count:expected}]}=await query("select count(*) from public.cohorts where name='Database fixture'");
  assert.ok(Number(expected)>0);
  const backup=execFileSync('pg_dump',['-Fc'],{env});
  await query('create database '+db);
  try {
    execFileSync('pg_restore',['-d',db,'--exit-on-error'],{input:backup,env,stdio:['pipe','pipe','pipe']});
    const restored=execFileSync('psql',['-d',db,'-AtXc',"select count(*) from public.cohorts where name='Database fixture';"],{env,encoding:'utf8'});
    assert.equal(restored.trim(),expected);
  } finally {await query('drop database '+db);}
});
test.after(async()=>pool.end());
