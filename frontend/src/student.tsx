import type { SupabaseClient } from '@supabase/supabase-js';
import { lazy, Suspense, useState, type FormEvent } from 'react';
import Markdown from 'react-markdown';
import { ApiError, errorText, levelName, request, type Help, type Item, type Lesson, type Membership, type Placement, type Roadmap } from './api';
import { Icon, LoadError, Loading, Message, Questions, useLoad, idFor, navClick, type Navigate } from './common';

const stateText: Record<Item['status'], string> = {
  available: 'متاح', locked: 'مقفول', completed: 'مكتمل', in_review: 'بانتظار المراجعة', changes: 'محتاج تعديل',
};

function PlacementForm({ client, cohort, done }: { client: SupabaseClient; cohort: string; done: () => void }) {
  const placement = useLoad(signal => request<Placement>(client, '/placement', { cohort, signal }), cohort);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [goal, setGoal] = useState('agents');
  const [hours, setHours] = useState(4);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      await request(client, '/placement', { cohort, method: 'POST', body: { goal, weeklyHours: hours, version: placement.data?.version, answers } });
      done();
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  if (placement.error) return <LoadError error={placement.error} reload={placement.reload} />;
  if (!placement.data) return <Loading />;
  return <div className="form-page">
    <div className="page-heading"><h1>اختبار تحديد المستوى</h1><p>اختار هدفك، وبعدها جاوب على الأسئلة عشان نحدد أفضل درس تبدأ منه.</p></div>
    <form className="panel block-stack" onSubmit={submit}>
      <div className="form-grid">
        <label className="field">عايز توصل لإيه؟<select value={goal} onChange={event => setGoal(event.target.value)}>
          {placement.data.levels.map(level => <option key={level.id} value={level.id}>{level.title}</option>)}
        </select></label>
        <label className="field">ساعات المذاكرة في الأسبوع<input type="number" min={1} max={20} required value={hours || ''} onChange={event => setHours(Number(event.target.value))} /></label>
      </div>
      <Questions items={placement.data.questions} answers={answers} onChange={(id, index) => setAnswers({ ...answers, [id]: index })} />
      <Message>{error}</Message>
      <button className="primary" disabled={busy}>{busy ? 'بنجهّز خطتك…' : 'اعرض خطتي'}</button>
    </form>
  </div>;
}

function PlanPage({ client, member, plan, navigate, updated }: {
  client: SupabaseClient; member: Membership; plan: Roadmap; navigate: Navigate; updated: () => void;
}) {
  const [hours, setHours] = useState(plan.weeklyHours);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const completed = plan.items.filter(item => item.status === 'completed').length;
  const percentage = Math.round(completed / Math.max(plan.items.length, 1) * 100);
  const next = plan.items.find(item => item.id === plan.next);
  async function reschedule(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      await request(client, '/roadmap', { cohort: member.cohort_id, method: 'PATCH', body: { weeklyHours: hours } });
      updated();
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }
  return <>
    <div className="page-heading"><div className="eyebrow">{member.cohorts.name}</div><h1>خطة التعلّم</h1><p>أهلًا يا {member.display_name}. بداية خطتك من مستوى {levelName[plan.startLevel]}.</p></div>
    <div className="student-overview">
      <section className="next-card"><div className="eyebrow"><Icon name="spark" />{next ? 'خطوتك الجاية' : 'الخطة مكتملة'}</div>
        <h2>{next?.title ?? 'أنهيت كل الوحدات المطلوبة'}</h2>
        <p>{next ? next.status === 'in_review' ? 'الليدر بيراجع تسليم المشروع.' : `${next.minutes} دقيقة · ${levelName[next.level]}` : 'تقدر ترجع لأي درس وتراجع محتواه.'}</p>
        {next && <a className="primary" href={`/lesson/${next.id}`} onClick={event => navClick(event, navigate)}>{next.status === 'in_review' ? 'شوف حالة المشروع' : next.kind === 'project' ? 'افتح المشروع' : 'افتح الدرس'}</a>}
      </section>
      <section className="panel progress-card"><div className="eyebrow"><Icon name="map" />تقدّمك</div>
        <div className="progress-number">{percentage}<small>%</small></div>
        <progress value={completed} max={plan.items.length} aria-label="التقدّم" />
        <p>{completed} من {plan.items.length} وحدات مكتملة</p>
      </section>
    </div>
    <details className="placement-summary">
      <summary>ليه بدأت من المستوى ده؟</summary>
      <p>جبت {plan.scores.foundations ?? 0} من 4 في الأساسيات، و{plan.scores.llm ?? 0} من 4 في تطبيقات نماذج اللغة. النتيجة وهدفك «{levelName[plan.goal]}» حدّدوا أول درس في الخطة.</p>
    </details>
    <div className="section-heading"><h2>مراحل خطتك</h2><form className="hours-form" onSubmit={reschedule}><label>ساعات أسبوعيًا<input aria-label="ساعات أسبوعيًا" type="number" min={1} max={20} required value={hours || ''} onChange={event => setHours(Number(event.target.value))} /></label><button className="secondary compact" disabled={busy || hours === plan.weeklyHours}>حفظ الوقت</button></form></div>
    <Message>{error}</Message>
    <div className="levels">
      {plan.levels.map(level => {
        const items = plan.items.filter(item => item.level === level.id);
        if (!items.length) return null;
        return <section className="panel level-card" key={level.id}>
          <header><h3>{level.title}</h3><p>{level.description}</p></header>
          <ul className="lesson-list">{items.map(item => {
            const inner = <><span className={`item-icon ${item.status}`}><Icon name={item.status === 'completed' ? 'check' : item.status === 'locked' ? 'lock' : 'book'} size={19} /></span><span className="item-label"><strong>{item.title}</strong><small>{item.minutes} دقيقة{item.week ? ` · أسبوع ${item.week}${item.weekEnd !== item.week ? `–${item.weekEnd}` : ''} من الخطة الحالية` : ''}</small></span><span className={`pill ${item.status}`}>{stateText[item.status]}</span></>;
            return <li key={item.id}>{item.status === 'locked' ? <div className="lesson-row">{inner}</div> : <a className="lesson-row" href={`/lesson/${item.id}`} onClick={event => navClick(event, navigate)}>{inner}</a>}</li>;
          })}</ul>
        </section>;
      })}
    </div>
  </>;
}

const LessonMarkdown = lazy(() => import('./lesson-markdown'));

type ChatMessage = { role: 'user' | 'assistant'; content: string; sources?: { id: number; title: string; lessonId: string }[] };
function Mentor({ client, cohort, lessonId }: { client: SupabaseClient; cohort: string; lessonId: string }) {
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState('');
  const [mode, setMode] = useState('explain');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const result = await request<{ answer: string; sources: ChatMessage['sources'] }>(client, '/chat', {
        cohort, method: 'POST', body: { lessonId, mode, question, history: history.slice(-4).map(({ role, content }) => ({ role, content })) },
      });
      setHistory(previous => [...previous, { role: 'user', content: question }, { role: 'assistant', content: result.answer, sources: result.sources }]);
      setQuestion('');
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }
  return <section className="panel mentor block-stack" id="mentor"><div className="section-title"><Icon name="spark" /><h2>مساعد الدرس</h2></div>
    <p className="muted">اسأل عن مفهوم، اطلب تلميح، أو الصق الجزء اللي محتاج تفهمه من الكود.</p>
    {history.length > 0 && <div className="chat" aria-live="polite">
      {history.map((item, index) => <div className={`chat-message ${item.role}`} key={index}>
        <strong>{item.role === 'user' ? 'إنت' : 'المساعد'}</strong>
        <Markdown skipHtml allowedElements={['p', 'ul', 'ol', 'li', 'strong', 'em', 'pre', 'code', 'blockquote']} unwrapDisallowed>{item.content}</Markdown>
        {Boolean(item.sources?.length) && <div className="sources"><small>مقاطع من الدرس</small>{item.sources?.map(source => <a key={source.id} href={`${source.lessonId === lessonId ? '' : '/lesson/' + source.lessonId}#${idFor(source.title)}`}
          target={source.lessonId === lessonId ? undefined : '_blank'} rel="noreferrer">[{source.id}] {source.title}</a>)}</div>}
      </div>)}
    </div>}
    <form className="block-stack" onSubmit={submit}>
      <label className="field">طريقة المساعدة<select value={mode} onChange={event => setMode(event.target.value)}>
        <option value="explain">اشرح الفكرة</option><option value="hint">اديني تلميح</option><option value="code">راجع الكود</option>
      </select></label>
      <label className="field">سؤالك<textarea rows={3} dir="auto" required minLength={3} maxLength={1800} value={question} onChange={event => setQuestion(event.target.value)} placeholder="إيه الجزء اللي محتاج توضّح أكتر؟" /></label>
      <Message>{error}</Message><button className="primary" disabled={busy}>{busy ? 'المساعد بيرد…' : 'ابعت السؤال'}</button>
    </form>
  </section>;
}

function HelpPanel({ client, cohort, lessonId }: { client: SupabaseClient; cohort: string; lessonId: string }) {
  const history = useLoad(signal => request<Help[]>(client, '/help', { cohort, signal }), `${cohort}/${lessonId}`);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(''); setSent(false); setBusy(true);
    try {
      await request(client, '/help', { cohort, method: 'POST', body: { lessonId, note } });
      setNote(''); setSent(true); history.reload();
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }
  const requests = history.data?.filter(item => item.lesson_id === lessonId);
  return <section className="panel block-stack"><div className="section-title"><Icon name="help" /><h2>اسأل الليدر</h2></div>
    <form className="block-stack" onSubmit={submit}>
      <label className="field">رسالة هتشاركها مع الليدر<textarea required minLength={5} maxLength={800} value={note} onChange={event => setNote(event.target.value)} rows={3} /></label>
      <Message>{error}</Message><Message positive>{sent && 'وصل طلب المساعدة.'}</Message>
      <button className="secondary" disabled={busy}>ابعت طلب مساعدة</button>
    </form>
    {Boolean(history.error) && <Message>{errorText(history.error)}</Message>}
    {requests?.map(item => <div className="help-thread" key={item.id}><p dir="auto">{item.note}</p><p dir="auto">{item.reply ?? 'بانتظار الرد'}</p></div>)}
  </section>;
}

function LessonWork({ client, cohort, lesson, item, refresh }: { client: SupabaseClient; cohort: string; lesson: Lesson; item: Item; refresh: () => void }) {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [projectText, setProjectText] = useState('');
  const [attemptId, setAttemptId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ status: string; score?: number; feedback: { id: string; passed: boolean; explanation?: string }[] }>();
  const complete = item.status === 'completed' || result?.status === 'passed';
  const pending = item.status === 'in_review' || result?.status === 'pending';

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const response = await request<NonNullable<typeof result>>(client, `/lessons/${lesson.id}/complete`, {
        cohort, method: 'POST', body: { attemptId, answers, projectText },
      });
      setResult(response); setAttemptId(crypto.randomUUID());
      if (response.status !== 'failed') refresh();
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }
  return <section className="panel block-stack" id="practice">
    <h2>{lesson.kind === 'project' ? 'تسليم المشروع' : lesson.quiz.length ? 'اختبار الدرس' : 'إكمال الدرس'}</h2>
    {item.review && <Message positive={complete}>{item.review}</Message>}
    {complete ? <Message positive>الوحدة دي مكتملة.</Message>
      : pending ? <Message positive>تسليمك مستني مراجعة الليدر.</Message>
      : <form className="block-stack" onSubmit={submit}>
        {lesson.kind === 'project' ? <label className="field">ملخص المشروع<textarea rows={5} minLength={40} maxLength={2500} required value={projectText} onChange={event => setProjectText(event.target.value)} /></label>
          : lesson.quiz.length ? <Questions items={lesson.quiz} answers={answers} onChange={(id, index) => setAnswers({ ...answers, [id]: index })} />
            : <p>بعد ما تقرأ الشرح وتجرّب التطبيق المقترح، سجّل إكمال الدرس.</p>}
        <Message>{error}</Message>
        <button className="primary" disabled={busy}>{busy ? 'جاري الحفظ…' : lesson.kind === 'project' ? 'سلّم المشروع' : lesson.quiz.length ? 'صحّح إجاباتي' : 'تمت المذاكرة'}</button>
      </form>}
    {typeof result?.score === 'number' && <Message positive={result.status === 'passed'}>
      درجتك {result.score}%{result.status === 'failed' && ' · راجع الشرح وجرّب تاني. درجة الإكمال 70%.'}
    </Message>}
    {result?.feedback.length ? <ol className="feedback-list">{result.feedback.map((answer, index) => <li key={answer.id}><strong>{answer.passed ? 'صحيحة' : 'راجع الإجابة'}</strong>{answer.explanation && <p dir="auto">{answer.explanation}</p>}<span className="sr-only">سؤال {index + 1}</span></li>)}</ol> : null}
  </section>;
}

function LessonPage({ client, cohort, item, navigate, refresh }: {
  client: SupabaseClient; cohort: string; item: Item; navigate: Navigate; refresh: () => void;
}) {
  const lessonState = useLoad(signal => request<Lesson>(client, `/lessons/${item.id}`, { cohort, signal }), `${cohort}/${item.id}`);
  if (lessonState.error) return <LoadError error={lessonState.error} reload={lessonState.reload} />;
  const lesson = lessonState.data;
  if (!lesson) return <Loading />;
  return <>
    <a className="back-link" href="/" onClick={event => navClick(event, navigate)}>خطة التعلّم</a>
    <div className="page-heading lesson-heading"><div className="eyebrow">{levelName[item.level]} · {item.minutes} دقيقة</div><h1>{lesson.title}</h1>
      <nav className="lesson-jumps" aria-label="أقسام الوحدة"><a href="#practice">التطبيق</a><a href="#mentor">مساعد الدرس</a></nav>
    </div>
    <div className="lesson-layout">
      <div className="block-stack"><section className="panel lesson-paper"><Suspense fallback={<Loading text="جاري تجهيز الشرح…" />}><LessonMarkdown lesson={lesson} /></Suspense></section>
        <LessonWork client={client} cohort={cohort} lesson={lesson} item={item} refresh={refresh} /></div>
      <aside className="block-stack"><Mentor client={client} cohort={cohort} lessonId={lesson.id} /><HelpPanel client={client} cohort={cohort} lessonId={lesson.id} /></aside>
    </div>
  </>;
}

export function Student({ client, member, path, navigate }: {
  client: SupabaseClient; member: Membership; path: string; navigate: Navigate;
}) {
  const cohort = member.cohort_id;
  const summary = useLoad(signal => request<Roadmap>(client, '/roadmap', { cohort, signal }), cohort);
  const [latest, setLatest] = useState<Roadmap | null>(null);
  const plan = latest ?? summary.data;
  async function refresh() {
    try { setLatest(await request<Roadmap>(client, '/roadmap', { cohort })); }
    catch { setLatest(null); summary.reload(); }
  }
  const id = /^\/lesson\/([a-z0-9-]+)$/.exec(path)?.[1];
  const item = id ? plan?.items.find(row => row.id === id) : null;
  return <main className="page">
    {plan ? id ? item && item.status !== 'locked' ? <LessonPage key={id} client={client} cohort={cohort} item={item} navigate={navigate} refresh={refresh} />
      : <section className="panel block-stack"><h1>الدرس غير متاح</h1><p>ارجع للخطة عشان تشوف أنهي درس تقدر تبدأه.</p><a href="/" className="secondary" onClick={event => navClick(event, navigate)}>ارجع للخطة</a></section>
      : <PlanPage client={client} member={member} plan={plan} navigate={navigate} updated={refresh} />
      : summary.error instanceof ApiError && summary.error.code === 'placement_required' ? <PlacementForm client={client} cohort={cohort} done={refresh} />
        : summary.error ? <LoadError error={summary.error} reload={summary.reload} /> : <Loading />}
  </main>;
}
