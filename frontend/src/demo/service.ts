import type { Session, SupabaseClient } from '@supabase/supabase-js';
import type { Help, LeaderOverview, Membership } from '../api';
import { ApiError } from '../api';
import { ApiError as CurriculumError } from './http';
import { assessPlacement, checkLessonAccess, curriculumVersion, gradeQuiz, lessonView, lessons, levels, placementView, planLessons, roadmap, type Plan, type ProjectState } from './curriculum';

type Role = 'host' | 'student' | 'new' | 'advanced';
type DemoProject = ProjectState & { id: string; studentId: string; project_text: string };
type DemoHelp = Help & { studentId: string };
type DemoStudent = { id: string; name: string; plan: Plan | null; completed: string[] };
type Data = { students: DemoStudent[]; helps: DemoHelp[]; projects: DemoProject[]; invites: LeaderOverview['invites'] };
const key = 'ai-track-showcase-v2';
const cohort = 'demo-cohort';
const names = ['أحمد محمود','سارة علي','مريم خالد','يوسف حسن','نور محمد','عمر كريم','ملك سامي','علي إبراهيم','هنا أشرف','زياد مصطفى','ريم عادل','كريم أحمد','جنى عمرو','فريدة ياسر'];
const standardPlan = (id: string, start = 'foundations', hours = 6): Plan => ({
  cohort_id: cohort, user_id: id, version: curriculumVersion, start_level: start, goal: 'agents',
  weekly_hours: hours, scores: { foundations: start === 'foundations' ? 2 : 4, llm: start === 'agents' ? 4 : 2 },
});
function seed(): Data {
  const students: DemoStudent[] = names.map((name,index) => {
    const id = index === 0 ? 'demo-student' : 'sample-' + index;
    const plan = index === 13 ? null : standardPlan(id, index % 4 === 1 ? 'llm' : index % 5 === 4 ? 'agents' : 'foundations', 4 + index % 6);
    const complete = index === 0 ? 5 : (index * 3) % (plan ? planLessons(plan).length + 1 : 1);
    return { id, name, plan, completed: plan ? planLessons(plan).slice(0, complete) : [] };
  });
  students.push({ id: 'demo-new', name: 'طالب جديد', plan: null, completed: [] });
  const advancedPlan = standardPlan('demo-advanced', 'foundations', 8);
  students.push({ id: 'demo-advanced', name: 'طالب متقدم', plan: advancedPlan, completed: planLessons(advancedPlan).slice(0,-1) });
  const helps: DemoHelp[] = [
    {id:'help-1',studentId:'demo-student',student:'أحمد محمود',lesson_id:'model-evaluation',lesson:'تقييم نماذج تعلّم الآلة',note:'إيه الفرق بين Precision وRecall في حالة البيانات غير المتوازنة؟',reply:'ركّز على تكلفة الخطأ في كل فئة. جرّب confusion matrix وقارن F1.',resolved_at:'2026-12-20T10:00:00Z'},
    {id:'help-2',studentId:'sample-2',student:'مريم خالد',lesson_id:'rag',lesson:'بناء نظام RAG',note:'إزاي أختار حجم الـchunk المناسب للمستندات الطويلة؟',reply:null,resolved_at:null},
    {id:'help-3',studentId:'sample-3',student:'يوسف حسن',lesson_id:'classification',lesson:'التصنيف باستخدام Logistic Regression',note:'محتاج أفهم تأثير قيمة threshold على النتائج.',reply:null,resolved_at:null},
    {id:'help-4',studentId:'sample-4',student:'نور محمد',lesson_id:'agent-loop',lesson:'بناء Agent Loop',note:'إزاي أحدد شرط توقف للوكيل عشان ما يكررش نفس الأداة؟',reply:null,resolved_at:null},
    {id:'help-5',studentId:'sample-5',student:'عمر كريم',lesson_id:'embeddings',lesson:'تمثيل النص بـEmbeddings',note:'عايز مثال على cosine similarity بين نصين.',reply:null,resolved_at:null},
    {id:'help-6',studentId:'sample-6',student:'ملك سامي',lesson_id:'function-calling',lesson:'استدعاء الدوال',note:'هل لازم أتحقق من الـarguments قبل تنفيذ الدالة؟',reply:'نعم، طبّق schema validation واعرض الخطأ للوكيل.',resolved_at:'2026-12-24T12:00:00Z'},
  ];
  const projects: DemoProject[] = [
    {id:'project-1',studentId:'sample-2',lesson_id:'foundations-project',status:'pending',review_note:null,project_text:'درّبت Logistic Regression على بيانات تصنيف عامة. Precision = 0.87 وRecall = 0.81، وراجعت الأخطاء باستخدام confusion matrix.'},
    {id:'project-2',studentId:'sample-3',lesson_id:'llm-project',status:'pending',review_note:null,project_text:'بنيت مساعد مستندات مع 3 ملفات ومقاطع حجمها 400 token. اختبرت خمسة أسئلة، ورجّعت حالة عدم وجود الدليل بدل اختلاق إجابة.'},
    {id:'project-3',studentId:'sample-4',lesson_id:'agents-project',status:'pending',review_note:null,project_text:'صممت وكيل بأدوات بحث وحساب، مع حد 5 خطوات. سجلت الاستدعاءات واختبرت اختيار أداة خاطئة واستعادة التنفيذ.'},
  ];
  return { students, helps, projects, invites:[{id:'invite-1',uses:8,max_uses:20,expires_at:new Date(Date.now()+7*864e5).toISOString(),revoked_at:null},{id:'invite-2',uses:12,max_uses:30,expires_at:new Date(Date.now()+14*864e5).toISOString(),revoked_at:null},{id:'invite-3',uses:15,max_uses:15,expires_at:new Date(Date.now()-864e5).toISOString(),revoked_at:null}] };
}
function load(): Data {
  try { const saved=sessionStorage.getItem(key); return saved ? JSON.parse(saved) as Data : seed(); }
  catch { return seed(); }
}
function save(data: Data) { sessionStorage.setItem(key,JSON.stringify(data)); }
function currentRole(): Role | null { return sessionStorage.getItem(key + '-role') as Role | null; }
function userId(role: Role) { return role === 'host' ? 'demo-host' : role === 'new' ? 'demo-new' : role === 'advanced' ? 'demo-advanced' : 'demo-student'; }
function session(role: Role): Session {
  return { access_token:role, refresh_token:role, expires_in:3600, token_type:'bearer',
    user:{ id:userId(role), aud:'authenticated', app_metadata:{}, user_metadata:{}, created_at:'2026-12-01T00:00:00Z' } } as Session;
}
type AuthListener = (event:string,next:Session|null)=>void;
const listeners=new Set<AuthListener>();
function signIn(role: Role) {
  history.replaceState(null,'','/');
  sessionStorage.setItem(key+'-role',role);
  const next=session(role);
  listeners.forEach(fn=>fn('SIGNED_IN',next));
  return { data:{session:next,user:next.user},error:null };
}
export const demoClient = {
  auth: {
    onAuthStateChange(fn:AuthListener) {
      listeners.add(fn);
      queueMicrotask(()=>{if(listeners.has(fn)) { const role=currentRole(); fn('INITIAL_SESSION',role?session(role):null); }});
      return {data:{subscription:{unsubscribe:()=>{listeners.delete(fn);}}}};
    },
    async getSession(){ const role=currentRole(); return {data:{session:role?session(role):null},error:null}; },
    async setSession(tokens:{access_token:string}){ return signIn(tokens.access_token==='host'?'host':tokens.access_token==='new'?'new':tokens.access_token==='advanced'?'advanced':'student'); },
    async signInWithPassword(input:{email:string,password:string}) {
      if(input.email==='zeadtest@gmail.com'&&input.password==='12345') return signIn('student');
      if(input.email==='host@demo.invalid'&&input.password==='12345') return signIn('host');
      return {data:{session:null},error:{code:'invalid_credentials'}};
    },
    async signUp(){ return signIn('new'); },
    async resetPasswordForEmail(){ return {data:{},error:null}; },
    async updateUser(){return {data:{},error:null};},
    async signOut(){
      sessionStorage.removeItem(key+'-role');
      listeners.forEach(fn=>fn('SIGNED_OUT',null));
      return {error:null};
    },
  }
} as unknown as SupabaseClient;

export function resetDemo() {
  sessionStorage.removeItem(key);
  sessionStorage.removeItem(key+'-role');
  location.assign('/');
}

function error(code:string,message:string):never { throw new ApiError(message,code); }
function member(role:Role):Membership {
  const data=load();
  return {cohort_id:cohort,cohorts:{name:'دفعة هندسة الذكاء الاصطناعي • عرض'},display_name:role==='host'?'ليدر التراك':data.students.find(s=>s.id===userId(role))!.name,role:role==='host'?'leader':'student'};
}
function studentPlan(student: DemoStudent):Plan {
  if(!student.plan) error('placement_required','كمّل اختبار تحديد المستوى عشان نجهّز خطتك.');
  return student.plan;
}
function getRoadmap(data:Data, student:DemoStudent) {
  return roadmap(studentPlan(student),new Set(student.completed),data.projects.filter(p=>p.studentId===student.id));
}
function mentor(id:string, question:string, mode:string) {
  const lesson=lessons[id];
  const translated=question.toLowerCase().replace(/التقييم/g,'evaluation').replace(/التصنيف/g,'classification').replace(/الاسترجاع/g,'retrieval').replace(/المتجهات/g,'vectors').replace(/الدقة/g,'precision').replace(/الاستدعاء/g,'recall').replace(/الذاكرة/g,'memory').replace(/الأدوات/g,'tools').replace(/السياق/g,'context');
  const terms=translated.match(/[\p{L}\p{N}_]{3,}/gu)??[];
  const selected=lesson.chunks.map(chunk=>({ ...chunk,score:terms.reduce((sum,word)=>sum+Number(chunk.text.toLowerCase().includes(word))+2*Number(chunk.title.toLowerCase().includes(word)),0)}))
    .filter(chunk=>!(/exercises|further reading/i.test(chunk.title))).sort((a,b)=>b.score-a.score).slice(0,2);
  const short=(selected[0]?.text??lesson.markdown).slice(0,800).trim();
  const intro=mode==='hint'?'ابدأ بتجربة صغيرة وراجع الفكرة التالية.':mode==='code'?'راجع المدخلات والنتيجة المتوقعة، وقارن الكود بالمثال في الدرس.':'خلينا نراجع الفكرة من محتوى الدرس.';
  return {answer:'**مساعد العرض التجريبي — استرجاع محلي من المنهج**\n\n'+intro+'\n\n**'+(selected[0]?.title??lesson.title)+'** [1]\n\n'+short+'\n\nجرّب تطبّق الفكرة على مثال بسيط وتابع الشرح.',sources:selected.map((chunk,i)=>({id:i+1,title:chunk.title,lessonId:id}))};
}
export async function demoRequest<T>(path:string, options:{method?:string;body?:object;signal?:AbortSignal}={}):Promise<T> {
  if(options.signal?.aborted) throw new DOMException('Aborted','AbortError');
  const body=(options.body??{}) as Record<string,unknown>;
  const method=options.method??'GET';
  if(path==='/demo/session') { const role=body.role==='host'?'host':body.role==='new'?'new':body.role==='advanced'?'advanced':'student';return {access_token:role,refresh_token:role} as T; }
  const role=currentRole();
  if(!role)error('auth_required','سجّل دخول الأول.');
  const data=load();
  const student=data.students.find(s=>s.id===userId(role));
  let result:unknown;
  try {
    if(path==='/me')result={memberships:[member(role)]};
    else if(path==='/cohorts/enroll'||path==='/cohorts/join')result={cohort};
    else if(path==='/leader') {
      result={students:data.students.map(s=>{const p=s.plan?getRoadmap(data,s):null;return {id:s.id,name:s.name,start:p?.startLevel??null,total:p?.items.length??0,completed:s.completed.length,next:p?.items.find(i=>i.id===p.next)?.title??null};}),
        help:data.helps,projects:data.projects.filter(p=>p.status==='pending').map(p=>({id:p.id,student:data.students.find(s=>s.id===p.studentId)?.name??'طالب',lesson:lessons[p.lesson_id].title,project_text:p.project_text})),invites:data.invites};
    }
    else if(path==='/leader/projects'){
      const p=data.projects.find(p=>p.id===body.id);if(!p)error('not_found','المشروع مش موجود.');
      p.status=String(body.status);p.review_note=String(body.note??'');
      const owner=data.students.find(s=>s.id===p.studentId);
      if(p.status==='passed'&&owner&&!owner.completed.includes(p.lesson_id))owner.completed.push(p.lesson_id);
      result={ok:true};
    } else if(path==='/leader/help'){
      const h=data.helps.find(h=>h.id===body.id);if(!h)error('not_found','طلب المساعدة مش موجود.');
      h.reply=String(body.reply);h.resolved_at=new Date().toISOString();result={ok:true};
    } else if(path==='/leader/invites'){
      if(method==='POST'){
        const id=crypto.randomUUID();
        data.invites.unshift({id,uses:0,max_uses:Number(body.maxUses),expires_at:new Date(Date.now()+Number(body.days)*864e5).toISOString(),revoked_at:null});
        result={code:id.replaceAll('-','').slice(0,24)};
      }else{ const invite=data.invites.find(i=>i.id===body.id);if(invite)invite.revoked_at=new Date().toISOString();result={ok:true};}
    } else {
      if(!student)error('auth_required','اختار حساب الطالب.');
      if(path==='/placement'){
        if(method==='POST'){
          const p=assessPlacement(body);
          student.plan={...standardPlan(student.id,p.startLevel,p.weeklyHours),goal:p.goal,scores:p.scores};
          student.completed=[];result={ok:true};
        }else result=placementView();
      }else if(path==='/roadmap'){
        if(method==='PATCH')studentPlan(student).weekly_hours=Number(body.weeklyHours);
        result=getRoadmap(data,student);
      }else if(path.startsWith('/lessons/')){
        const id=path.split('/')[2], lesson=lessons[id];
        if(!lesson)error('lesson_missing','الدرس مش موجود.');
        checkLessonAccess(studentPlan(student),new Set(student.completed),id);
        if(method==='GET')result=lessonView(lesson);
        else if(lesson.kind==='project'){
          const existing=data.projects.find(p=>p.studentId===student.id&&p.lesson_id===id);
          if(existing){existing.status='pending';existing.project_text=String(body.projectText);}
          else data.projects.push({id:crypto.randomUUID(),studentId:student.id,lesson_id:id,status:'pending',review_note:null,project_text:String(body.projectText)});
          result={status:'pending',feedback:[]};
        }else{
          const grade=lesson.quiz.length?gradeQuiz(lesson.quiz,body.answers):{score:100,passed:true,results:[]};
          if(grade.passed&&!student.completed.includes(id))student.completed.push(id);
          result={status:grade.passed?'passed':'failed',score:grade.score,feedback:grade.results};
        }
      }else if(path==='/chat'){
        const id=String(body.lessonId);checkLessonAccess(studentPlan(student),new Set(student.completed),id);
        result=mentor(id,String(body.question),String(body.mode));
      }else if(path==='/help'){
        if(method==='POST'){
          const id=String(body.lessonId);
          data.helps.unshift({id:crypto.randomUUID(),studentId:student.id,student:student.name,lesson_id:id,lesson:lessons[id].title,note:String(body.note),reply:null,resolved_at:null});
          result={ok:true};
        }else result=data.helps.filter(h=>h.studentId===student.id);
      }else error('not_found','الصفحة مش موجودة.');
    }
  } catch(failure) {
    if(failure instanceof CurriculumError)throw new ApiError(failure.message,failure.code);
    throw failure;
  }
  save(data);
  return result as T;
}
