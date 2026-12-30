// Exposes a disposable SQL database and deterministic auth and AI fixtures to the built application.
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { Readable } from 'node:stream';
import pg from 'pg';

const worker = (await import(process.argv[2])).default;
const root = resolve(process.argv[3]);
const pool = new pg.Pool({ max: 16 });
const origin = 'http://127.0.0.1:8794';
const { rows: [localCohort] } = await pool.query(
  "select m.cohort_id as id from public.memberships m join auth.users u on m.user_id = u.id where u.email = $1 and m.role = 'leader' limit 1",
  ['demo_leader@accounts.aitrack.invalid'],
);
const demoAccounts = {
  host: { email: process.env.TRACK_DEMO_HOST_EMAIL, role: 'leader' },
  student: { email: process.env.TRACK_DEMO_STUDENT_EMAIL, role: 'student' },
};
const demoAvailable = Boolean(demoAccounts.host.email && demoAccounts.student.email);
const publicCohort = localCohort ?? (await pool.query(
  "insert into public.cohorts(name) values('دفعة التسجيل التجريبية') returning id",
)).rows[0];
const fail = new Set();
let aiDelay = 0;
const refreshSessions = new Map();
// Fixed-window stand-in for the two Worker bindings on loopback.
function windowLimit(max) {
  const counts = new Map();
  let minute = -1;
  return { async limit({key}) {
    const now = Math.floor(Date.now()/60000);
    if (minute !== now) { counts.clear(); minute = now; }
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    return {success: count <= max};
  }};
}
const publicEnv = {
  ACCOUNT_SOURCE_LIMIT: windowLimit(60), ACCOUNT_HANDLE_LIMIT: windowLimit(6),
  SUPABASE_URL: origin + '/fixture', SUPABASE_PUBLIC_KEY: 'audit-fixture-public',
  SUPABASE_SERVER_KEY: 'audit-fixture-server', AI_MODEL: 'fixture', PUBLIC_COHORT_ID: publicCohort.id,
  AI_USER_DAILY_LIMIT: '2', AI_COHORT_DAILY_LIMIT: '200', AI_GLOBAL_DAILY_LIMIT: '200',
  AI: { run: async () => {
    if (fail.has('ai')) throw new Error('fixture AI error');
    if (aiDelay) await new Promise(r => setTimeout(r, aiDelay));
    return { choices: [{ message: { content: 'المساعد التجريبي بيشرح الفكرة [1]. <b>علامة اختبار</b>' } }] };
  } },
};
const headers = Object.fromEntries((await readFile(resolve(root, '_headers'), 'utf8')).split('\n').filter(line => line.startsWith('  ')).map(line => {
  const i = line.indexOf(':');
  return [line.slice(0, i).trim(), line.slice(i+1).trim()];
}));
const tableNames = new Set(['account_recovery','cohorts','memberships','invites','study_plans','lesson_attempts','lesson_progress','help_requests','ai_usage']);
const rpcNames = new Set(['track_join','track_record_attempt','track_review_project','track_reserve_ai']);
const fileTypes = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};

const column = name => {
  if (!/^[a-z_][a-z_0-9]*$/.test(name)) throw new Error('fixture column');
  return '"' + name + '"';
};
const hash = data => createHash('sha256').update(data).digest('hex');
// This launcher owns an empty, disposable PostgreSQL cluster.
if (process.env.TRACK_LOCAL_PREVIEW === '1') {
  await pool.query(
    `with student as (
       insert into auth.users(email,fixture_password,email_confirmed_at)
       values ($1,$2,now()) on conflict (email) do nothing returning id
     )
     insert into public.memberships(cohort_id,user_id,display_name,role)
     select $3,id,'زياد','student' from student`,
    ['zeadtest@gmail.com',hash('12345'),publicCohort.id],
  );
}
const json = (data, status = 200) => Response.json(data, {status});
const sig = raw => createHmac('sha256', 'disposable-test-only').update(raw).digest('base64url');
const encode = data => Buffer.from(JSON.stringify(data)).toString('base64url');
const userView = ({id,email,email_confirmed_at,user_metadata}) => ({id,email,email_confirmed_at,aud:'authenticated',role:'authenticated',user_metadata:user_metadata??{},app_metadata:{provider:'email'}});
function issue(row) {
  const user = userView(row);
  const raw = encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:user.id,exp:Math.floor(Date.now()/1000)+3600});
  const refreshToken = randomUUID();
  refreshSessions.set(refreshToken, row.id);
  return {user, access_token:raw+'.'+sig(raw),refresh_token:refreshToken,expires_in:3600,token_type:'bearer'};
}
async function currentUser(req) {
  const parts = (req.headers.get('authorization') ?? '').replace(/^Bearer /i,'').split('.');
  if (parts.length !== 3 || sig(parts[0]+'.'+parts[1]) !== parts[2]) return null;
  const jwt = JSON.parse(Buffer.from(parts[1],'base64url').toString());
  if (Date.now()/1000 >= jwt.exp) return null;
  return (await pool.query('select * from auth.users where id=$1',[jwt.sub])).rows[0];
}

async function auth(path, req) {
  if (fail.has('auth')) return json({ message:'fixture auth outage' }, 503);
  if (path === '/user') {
    const user = await currentUser(req);
    return user ? json(userView(user)) : json({message:'invalid test token'},401);
  }
  if (path === '/token') {
    const body = await req.json();
    if (new URL(req.url).searchParams.get('grant_type') === 'refresh_token') {
      const userId = refreshSessions.get(body.refresh_token);
      if (!userId) return json({message:'Refresh token not found',code:'refresh_token_not_found'},400);
      refreshSessions.delete(body.refresh_token);
      const user = (await pool.query('select * from auth.users where id=$1',[userId])).rows[0];
      return user ? json(issue(user)) : json({message:'Refresh token not found',code:'refresh_token_not_found'},400);
    }
    const {email,password} = body;
    const user = (await pool.query('select * from auth.users where email=$1 and fixture_password=$2',[email,hash(password)])).rows[0];
    return user ? json(issue(user)) : json({message:'Invalid login credentials',code:'invalid_credentials'},400);
  }
  if (path === '/logout') return new Response(null,{status:204});
  if (path === '/signup' && req.method === 'POST') {
    const {email,password,data} = await req.json();
    const result = await pool.query(
      'insert into auth.users(email,fixture_password,email_confirmed_at,user_metadata) values ($1,$2,now(),$3) on conflict do nothing returning *',
      [email.toLowerCase(),hash(password),JSON.stringify(data ?? {})],
    );
    return result.rowCount ? json(issue(result.rows[0])) : json({message:'exists',code:'user_already_exists'},422);
  }
  if (path === '/recover' && req.method === 'POST') return json({});
  if (req.headers.get('apikey') !== publicEnv.SUPABASE_SERVER_KEY) return json({message:'forbidden'},403);
  if (path === '/admin/users' && req.method === 'POST') {
    const {email,password} = await req.json();
    const r = await pool.query('insert into auth.users(email,fixture_password,email_confirmed_at) values ($1,$2,now()) on conflict do nothing returning *',[email,hash(password)]);
    return r.rowCount ? json(userView(r.rows[0]),201) : json({message:'exists'},422);
  }
  const id = /^\/admin\/users\/([\da-f-]+)$/.exec(path)?.[1];
  if (!id) return json({},404);
  if (req.method === 'DELETE') {
    await pool.query('delete from auth.users where id=$1',[id]);
    return json({});
  }
  if (fail.delete('password-once')) return json({message:'fixture upstream outage'},503);
  const {password} = await req.json();
  await pool.query('update auth.users set fixture_password=$1 where id=$2',[hash(password),id]);
  return json({});
}

async function rest(path, url, req) {
  if (fail.has('rest') || (path === 'rpc/track_join' && fail.delete('join-once'))) return json({},503);
  const params = url.searchParams;
  const args = [];
  const arg = data => { args.push(typeof data === 'object' && data !== null ? JSON.stringify(data) : data); return '$'+args.length; };
  let query;
  const rpc = path.startsWith('rpc/') ? path.slice(4) : null;
  if (rpc) {
    if (!rpcNames.has(rpc)) return json({},404);
    const fields = await req.json();
    query = 'select public.' + column(rpc) + '(' + Object.entries(fields).map(([k,v]) => column(k)+' => '+arg(v)).join(',') + ') as value';
  } else {
    if (!tableNames.has(path)) return json({},404);
    const table = 'public.'+column(path);
    const select = params.get('select');
    const selected = select && !select.includes('(') ? select.split(',').map(column).join(',') : '*';
    const wheres = [...params].filter(([k]) => !['select','limit','offset','order','on_conflict'].includes(k)).map(([key,value]) => {
      const dot = value.indexOf('.');
      const op = value.slice(0,dot), input=value.slice(dot+1);
      if (op==='is' && input==='null') return column(key)+' is null';
      if (op!=='eq' && op!=='gt') throw new Error('fixture filter');
      return column(key)+(op==='eq'?'=':'>')+arg(input);
    });
    const where = wheres.length ? ' where '+wheres.join(' and ') : '';
    if (req.method==='GET') {
      const order = params.get('order')?.split(',').map(clause => {
        const [name, direction] = clause.split('.');
        return column(name)+(direction==='desc'?' desc':' asc');
      }).join(',');
      const limit = Math.min(Number(params.get('limit') ?? 1000), 1000);
      query = 'select '+selected+' from '+table+where+(order?' order by '+order:'')+' limit '+limit+' offset '+arg(Number(params.get('offset') ?? 0));
    } else {
      const body = await req.json();
      if (req.method==='POST') {
        const keys = Object.keys(body);
        query = 'insert into '+table+' ('+keys.map(column).join(',')+') values ('+Object.values(body).map(arg).join(',')+')'
          +(params.has('on_conflict')?' on conflict ('+params.get('on_conflict').split(',').map(column).join(',')+') do nothing':'')+' returning '+selected;
      } else {
        query = 'update '+table+' set '+Object.entries(body).map(([k,v])=> column(k)+'='+arg(v)).join(',')+where+' returning '+selected;
      }
    }
  }
  const connection = await pool.connect();
  try {
    await connection.query('set role service_role');
    const result = await connection.query(query,args);
    if (path === 'memberships' && params.get('select')?.includes('cohorts(name)')) {
      for (const row of result.rows) row.cohorts=(await connection.query('select name from public.cohorts where id=$1',[row.cohort_id])).rows[0];
    }
    return json(rpc ? result.rows[0].value : result.rows, req.method==='POST' && !rpc ? 201 : 200);
  } finally {
    await connection.query('reset role');
    connection.release();
  }
}

async function demoSession(input) {
  if (!demoAvailable || input.method !== 'POST') return json({}, 404);
  if (input.headers.get('origin') !== origin || input.headers.get('content-type') !== 'application/json') {
    return json({}, 403);
  }
  const { role } = await input.json();
  if (role !== 'host' && role !== 'student') return json({}, 400);
  const account = demoAccounts[role];
  const { rows: [user] } = await pool.query(
    'select u.* from auth.users u join public.memberships m on m.user_id = u.id '
      + 'where u.email = $1 and m.cohort_id = $2 and m.role = $3',
    [account.email, publicCohort.id, account.role],
  );
  if (!user) return json({}, 404);
  const { access_token, refresh_token } = issue(user);
  return Response.json({ access_token, refresh_token }, { headers: { 'Cache-Control': 'no-store' } });
}

const server = createServer(async (req,res) => {
  try {
    const url = new URL(req.url,origin), path = url.pathname;
    const input = new Request(url,{method:req.method,headers:req.headers,...(['GET','HEAD'].includes(req.method)?{}:{body:Readable.toWeb(req),duplex:'half'})});
    let response;
    if (path === '/api/demo/session') response=await demoSession(input);
    else if (path === '/api/config' && req.method === 'GET' && demoAvailable) {
      const baseConfig = await worker.fetch(input,publicEnv);
      response = Response.json({ ...await baseConfig.json(), demoAvailable }, {
        status: baseConfig.status, headers: baseConfig.headers,
      });
    }
    else if (path.startsWith('/api/')) response=await worker.fetch(input,publicEnv);
    else if (path.startsWith('/fixture/auth/v1/')) response=await auth(path.slice('/fixture/auth/v1'.length),input);
    else if (path.startsWith('/fixture/rest/v1/')) response=input.headers.get('apikey')===publicEnv.SUPABASE_SERVER_KEY
      ? await rest(path.slice('/fixture/rest/v1/'.length),url,input) : json({},403);
    else if (path==='/test/fail' && req.method==='POST') {
      const {state,delay}=await input.json();
      fail.clear();
      for (const flag of state ?? []) fail.add(flag);
      aiDelay=delay ?? 0;
      response=json({ok:true});
    } else if (path==='/test/cohort' && req.method==='POST') {
      const {name,code,uses=1}=await input.json();
      const id=randomUUID();
      await pool.query('insert into public.cohorts(id,name) values ($1,$2)',[id,name]);
      await pool.query("insert into public.invites(cohort_id,code_hash,max_uses,expires_at,invite_role) values($1,$2,$3,now()+interval '1 hour','leader')",[id,hash(code),uses]);
      response=json({id});
    } else {
      const asset=path.startsWith('/assets/')?resolve(root,'.'+path):resolve(root,'index.html');
      if (!asset.startsWith(root+'/')) {res.writeHead(404).end();return;}
      response=new Response(await readFile(asset),{headers:{...headers,'Content-Type':fileTypes[extname(asset)]??'application/octet-stream'}});
    }
    res.writeHead(response.status,Object.fromEntries(response.headers));
    if (req.method==='HEAD') res.end(); else res.end(Buffer.from(await response.arrayBuffer()));
  } catch(error) {
    console.error('fixture adapter error',error.code??error.name,error.message);
    res.writeHead(500).end();
  }
});
server.listen(8794,'127.0.0.1',()=>console.log('AUDIT_READY '+origin));
for (const signal of ['SIGTERM','SIGINT']) process.on(signal,()=>server.close(async()=>{await pool.end();process.exit(0);}));
