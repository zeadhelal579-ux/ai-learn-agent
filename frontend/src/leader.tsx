import type { SupabaseClient } from '@supabase/supabase-js';
import { useState, type FormEvent } from 'react';
import { errorText, levelName, request, type LeaderOverview, type Membership } from './api';
import { Icon, LoadError, Loading, Message, useLoad } from './common';

function ReviewForm({ project, submit }: {
  project: boolean; submit: (note: string, status?: 'passed' | 'changes') => Promise<void>;
}) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const action = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const status = project ? action?.value === 'changes' ? 'changes' : 'passed' : undefined;
    setBusy(true); setError('');
    try { await submit(note, status); }
    catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }
  return <form className="block-stack" onSubmit={send}>
    <label className="field">{project ? 'ملاحظات المراجعة' : 'ردّك للطالب'}<textarea rows={3} maxLength={800} required={!project} minLength={!project ? 3 : undefined}
      value={note} onChange={event => setNote(event.target.value)} /></label>
    <Message>{error}</Message>
    <div className="button-row">
      <button className="primary compact" disabled={busy} type="submit" value="passed">{project ? 'اقبل المشروع' : 'ابعت الرد واقفل الطلب'}</button>
      {project && <button className="secondary compact" disabled={busy} type="submit" value="changes">اطلب تعديل</button>}
    </div>
  </form>;
}

function InvitePanel({ data, create, revoke }: {
  data: LeaderOverview['invites']; create: (maxUses: number, days: number) => Promise<{ code: string }>;
  revoke: (id: string) => Promise<void>;
}) {
  const [maxUses, setMaxUses] = useState(20);
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  const link = code ? `${location.origin}/#invite=${code}` : '';
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(''); setBusy(true); setCopied(false);
    try { setCode((await create(maxUses, days)).code); }
    catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }
  return <section className="panel block-stack">
    <h2>دعوات الدفعة</h2><p>ابعت رابط الدعوة للطلاب اللي عايزهم ينضموا.</p>
    <form className="invite-form" onSubmit={submit}>
      <label className="field">عدد الاستخدامات<input type="number" min={1} max={100} required value={maxUses || ''} onChange={event => setMaxUses(Number(event.target.value))} /></label>
      <label className="field">الصلاحية بالأيام<input type="number" min={1} max={30} required value={days || ''} onChange={event => setDays(Number(event.target.value))} /></label>
      <button className="primary" disabled={busy}>أنشئ دعوة</button>
    </form>
    <Message>{error}</Message>
    {code && <div className="invite-link">
      <label className="field">رابط الدعوة<input dir="ltr" readOnly value={link} onFocus={event => event.currentTarget.select()} /></label>
      <button className="secondary compact" onClick={async () => {
        try { await navigator.clipboard.writeText(link); setCopied(true); }
        catch { setError('حدّد الرابط وانسخه من الحقل.'); }
      }}>{copied ? 'اتنسخ' : 'انسخ الرابط'}</button>
    </div>}
    {data.map(invite => <div className="invite-row" key={invite.id}>
      <span>{invite.uses} من {invite.max_uses} استخدام · لحد {new Date(invite.expires_at).toLocaleDateString('ar-EG')}</span>
      {!invite.revoked_at && invite.uses < invite.max_uses && Date.parse(invite.expires_at) > Date.now()
        ? <button className="link-button" disabled={busy} onClick={async () => {
          setBusy(true); setError('');
          try { await revoke(invite.id); }
          catch (failure) { setError(errorText(failure)); }
          finally { setBusy(false); }
        }}>أوقف الدعوة</button> : <span className="muted">مقفولة</span>}
    </div>)}
  </section>;
}

export function Leader({ client, member }: { client: SupabaseClient; member: Membership }) {
  const cohort = member.cohort_id;
  const initial = useLoad(signal => request<LeaderOverview>(client, '/leader', { cohort, signal }), cohort);
  const [current, setCurrent] = useState<LeaderOverview>();
  const [tab, setTab] = useState<'students' | 'projects' | 'help' | 'invites'>('students');
  const [error, setError] = useState('');
  const overview = current ?? initial.data;
  async function refresh() {
    try {
      setCurrent(await request<LeaderOverview>(client, '/leader', { cohort }));
      setError('');
    } catch (failure) { setError(errorText(failure)); }
  }
  async function update(path: string, body: object, method = 'PATCH') {
    await request(client, path, { cohort, method, body });
    await refresh();
  }
  if (!overview) return <main className="page">{initial.error ? <LoadError error={initial.error} reload={initial.reload} /> : <Loading />}</main>;
  const waitingHelp = overview.help.filter(item => !item.resolved_at).length;
  return <main className="page">
    <div className="page-heading"><div className="eyebrow">{member.cohorts.name}</div><h1>لوحة الليدر</h1><p>تابع مذاكرة الدفعة ورد على طلبات الطلاب.</p></div>
    <div className="stats-grid">
      {[['people', 'طلاب في الدفعة', overview.students.length], ['book', 'مشاريع للمراجعة', overview.projects.length],
        ['help', 'طلبات مساعدة مفتوحة', waitingHelp]].map(([icon, title, count]) => <section className="panel stat" key={title}>
          <Icon name={String(icon)} /><strong>{count}</strong><span>{title}</span>
        </section>)}
    </div>
    <nav className="view-tabs" aria-label="أقسام لوحة الليدر">
      <button aria-pressed={tab === 'students'} onClick={() => setTab('students')}>الطلاب</button>
      <button aria-pressed={tab === 'projects'} onClick={() => setTab('projects')}>المشاريع</button>
      <button aria-pressed={tab === 'help'} onClick={() => setTab('help')}>طلبات المساعدة</button>
      <button aria-pressed={tab === 'invites'} onClick={() => setTab('invites')}>الدعوات</button>
      <button className="link-button view-refresh" onClick={refresh}>حدّث البيانات</button>
    </nav>
    <Message>{error}</Message>
    {tab === 'students' && <section className="panel block-stack"><h2>تقدّم الطلاب</h2>
      {overview.students.length ? <div className="table-scroll"><table><thead><tr><th>الاسم</th><th>مستوى البداية</th><th>الإكمال</th><th>الخطوة الجاية</th></tr></thead>
      <tbody>{overview.students.map(student => <tr key={student.id}><td>{student.name}</td><td>{student.start ? levelName[student.start] : 'بانتظار الاختبار'}</td>
        <td>{student.completed} / {student.total}</td><td>{student.next ?? (student.start ? 'أنهى الخطة' : 'تحديد المستوى')}</td></tr>)}</tbody></table></div> : <p>لما الطلاب يدخلوا بكود الدعوة هيظهروا هنا.</p>}
    </section>}
    {tab === 'projects' && <section className="panel block-stack"><h2>مشاريع للمراجعة</h2>
      {overview.projects.length ? overview.projects.map(item => <article className="leader-card block-stack" key={item.id}>
        <h3>{item.lesson} · {item.student}</h3><p className="shared-text" dir="auto">{item.project_text}</p>
        <ReviewForm project submit={(note, status) => update('/leader/projects', { id: item.id, note, status })} />
      </article>) : <p>مفيش مشاريع مستنية المراجعة.</p>}
    </section>}
    {tab === 'help' && <section className="panel block-stack"><h2>طلبات المساعدة</h2>
      {overview.help.length ? overview.help.map(item => <article className="leader-card block-stack" key={item.id}>
        <h3>{item.lesson} · {item.student}</h3><p className="shared-text" dir="auto">{item.note}</p>
        {item.resolved_at ? <Message positive>{item.reply}</Message> :
          <ReviewForm project={false} submit={reply => update('/leader/help', { id: item.id, reply })} />}
      </article>) : <p>مفيش طلبات مساعدة.</p>}
    </section>}
    {tab === 'invites' && <InvitePanel data={overview.invites} create={async (maxUses, days) => {
      const result = await request<{ code: string }>(client, '/leader/invites', { cohort, method: 'POST', body: { maxUses, days } });
      await refresh();
      return result;
    }} revoke={id => update('/leader/invites', { id })} />}
  </main>;
}
