import { flushSync } from 'react-dom';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { createRoot } from 'react-dom/client';
import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react';
import { normalizeContactPhone, validContactPhone } from '../../shared/student-registration';
import { errorText, request, type Membership } from './api';
import { Icon, LoadError, Loading, Message, inviteFromLocation, navClick, useLoad, type Navigate } from './common';
import './styles.css';

const Student = lazy(() => import('./student').then(module => ({ default: module.Student })));
const Leader = lazy(() => import('./leader').then(module => ({ default: module.Leader })));

const localPreview = import.meta.env.VITE_LOCAL_PREVIEW === '1' &&
  ['127.0.0.1', 'localhost'].includes(location.hostname);

type DemoRole = 'host' | 'student';

function Auth({ client, recovery = false, onRecovered, demo = false }: {
  client: SupabaseClient;
  recovery?: boolean;
  onRecovered?: () => void;
  demo?: boolean;
}) {
  type Mode = 'login' | 'register' | 'reset' | 'legacy';
  const [mode, setMode] = useState<Mode>(() =>
    new URLSearchParams(location.search).get('view') === 'signup' || inviteFromLocation() ? 'register' : 'login');
  const [email, setEmail] = useState('');
  const [handle, setHandle] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  function changeMode(next: Mode) {
    setMode(next);
    setError('');
    setNotice('');
    setPassword('');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (recovery) {
        const { error: authError } = await client.auth.updateUser({ password });
        if (authError) throw authError;
        onRecovered?.();
      } else if (mode === 'register') {
        if (name.trim().length < 2 || !validContactPhone(phone)) {
          setError('اكتب اسمك ورقم تليفون صحيح.');
          return;
        }
        const { data, error: authError } = await client.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: location.origin + '/',
            data: { full_name: name.trim(), contact_phone: normalizeContactPhone(phone) },
          },
        });
        if (authError) throw authError;
        if (!data.session) {
          changeMode('login');
          setNotice('راجع بريدك واضغط على رابط تأكيد الحساب، وبعدها سجّل الدخول.');
        }
      } else if (mode === 'reset') {
        const { error: authError } = await client.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: location.origin + '/',
        });
        if (authError) throw authError;
        setNotice('لو البريد مسجّل، هيجيلك رابط لتغيير كلمة السر.');
      } else {
        const account = mode === 'legacy' ? `${handle.toLowerCase()}@accounts.aitrack.invalid` : email.trim();
        const { error: authError } = await client.auth.signInWithPassword({ email: account, password });
        if (authError) throw authError;
      }
    } catch (failure) {
      const code = (failure as { code?: string }).code;
      setError(code === 'email_not_confirmed' ? 'أكّد بريدك الأول من الرسالة اللي وصلتك.'
        : code === 'invalid_credentials' ? 'راجع بيانات الدخول وكلمة السر.'
        : code === 'over_email_send_rate_limit' ? 'استنى شوية قبل ما تطلب رسالة تانية.'
        : code === 'weak_password' ? 'اختار كلمة سر أقوى.'
        : mode === 'register' ? 'ما قدرناش نعمل الحساب. راجع البيانات أو جرّب بعد شوية.'
        : 'ما قدرناش نكمّل الطلب. جرّب تاني.');
    } finally { setBusy(false); }
  }

  async function signInDemo(role: DemoRole) {
    if (import.meta.env.MODE !== 'demo' || !demo) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const session = await request<Pick<Session, 'access_token' | 'refresh_token'>>(null, '/demo/session', {
        method: 'POST', body: { role },
      });
      history.replaceState(null, '', '/');
      const { error: authError } = await client.auth.setSession(session);
      if (authError) throw authError;
    } catch {
      setError('الدخول التجريبي مش متاح دلوقتي. جرّب تاني.');
    } finally { setBusy(false); }
  }

  const heading = recovery ? 'كلمة سر جديدة' : {
    login: 'تسجيل الدخول', register: 'إنشاء حساب', reset: 'استرجاع كلمة السر', legacy: 'الدخول باسم المستخدم',
  }[mode];
  return <main className="welcome">
    <section className="welcome-intro">
      <div className="brand"><Icon name="logo" size={40} /><span>تراك <b>AI</b></span></div>
      <h1>اتعلّم هندسة الذكاء الاصطناعي على حسب مستواك.</h1>
      <p>خطة مذاكرة، تمارين ومشاريع، ومساعد يفهم الدرس اللي واقف عنده.</p>
      <div className="welcome-topics"><span>Python وML</span><span>تطبيقات LLM</span><span>هندسة Agents</span></div>
    </section>
    <form className="panel auth-panel block-stack" onSubmit={submit}>
      <h2>{heading}</h2>
      {!recovery && mode === 'register' && <label className="field">الاسم<input autoComplete="name" required minLength={2} maxLength={70} value={name} onChange={event => setName(event.target.value)} /></label>}
      {!recovery && (mode === 'legacy'
        ? <label className="field">اسم المستخدم<input dir="ltr" autoComplete="username" autoCapitalize="none" spellCheck={false} pattern="[a-z][a-z0-9_]{2,29}" required value={handle} onChange={event => setHandle(event.target.value.toLowerCase())} /></label>
        : <label className="field">البريد الإلكتروني<input dir="ltr" type="email" autoComplete={mode === 'login' ? 'username' : 'email'} required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} /></label>)}
      {(recovery || mode !== 'reset') && <label className="field">كلمة السر<input dir="ltr" type="password" minLength={recovery || mode === 'register' ? 10 : 1} maxLength={72}
        autoComplete={recovery || mode === 'register' ? 'new-password' : 'current-password'} required value={password} onChange={event => setPassword(event.target.value)} /></label>}
      {!recovery && mode === 'register' && <label className="field">رقم التليفون<input dir="ltr" type="tel" autoComplete="tel" required maxLength={30} value={phone} onChange={event => setPhone(event.target.value)} /></label>}
      <Message>{error}</Message>
      <Message positive>{notice}</Message>
      <button className="primary" disabled={busy}>{busy ? 'جاري التنفيذ…' : recovery ? 'احفظ كلمة السر' : mode === 'reset' ? 'ابعت رابط الاسترجاع' : mode === 'legacy' ? 'تسجيل الدخول' : heading}</button>
      {localPreview && !recovery && mode === 'login' &&
        <button type="button" className="secondary" disabled={busy} onClick={event => {
          flushSync(() => {
            setEmail('zeadtest@gmail.com');
            setPassword('12345');
          });
          event.currentTarget.form?.requestSubmit();
        }}>zead</button>}
      {import.meta.env.MODE === 'demo' && demo && !recovery && (mode === 'login' || mode === 'register') &&
        <div className="demo-actions" role="group" aria-label="الدخول التجريبي">
          <button type="button" className="secondary compact" disabled={busy} onClick={() => signInDemo('host')}>هوست</button>
          <button type="button" className="secondary compact" disabled={busy} onClick={() => signInDemo('student')}>ستيودنت</button>
        </div>}
      {!recovery && <div className="auth-links">
        <button type="button" className="link-button" onClick={() => changeMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'اعمل حساب' : 'ارجع لتسجيل الدخول'}</button>
        {mode === 'login' && <button type="button" className="link-button" onClick={() => changeMode('reset')}>نسيت كلمة السر؟</button>}
        {mode === 'login' && <button type="button" className="link-button" onClick={() => changeMode('legacy')}>الدخول باسم المستخدم</button>}
      </div>}
      <details className="field-hint account-privacy">
        <summary>بيانات حسابك والمذاكرة</summary>
        <p>بنحفظ حسابك وخطتك ونتائجك. ليدر دفعتك يقدر يشوف تقدّمك والمشاريع وطلبات المساعدة اللي بتبعتها له. سؤال المساعد بيتبعت لخدمة الذكاء الاصطناعي، والموقع ما بيحفظش نسخة من الشات.</p>
      </details>
    </form>
  </main>;
}

function Join({ client, done }: { client: SupabaseClient; done: (id: string) => void }) {
  const [code, setCode] = useState(() => inviteFromLocation());
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await request<{ cohort: string }>(client, '/cohorts/join', { method: 'POST', body: { name, code } });
      done(result.cohort);
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }
  return <main className="page narrow"><form className="panel block-stack" onSubmit={submit}>
    <Icon name="people" /><h1>انضم لدفعتك</h1>
    <p>استخدم رمز الدعوة اللي أخدته من ليدر التراك.</p>
    <label className="field">اسم العرض<input required minLength={2} maxLength={70} value={name} onChange={event => setName(event.target.value)} /></label>
    <label className="field">رمز الدعوة<input dir="ltr" required minLength={24} maxLength={24} autoComplete="off" value={code} onChange={event => setCode(event.target.value.trim())} /></label>
    <Message>{error}</Message><button className="primary" disabled={busy}>{busy ? 'جاري الانضمام…' : 'انضم للدفعة'}</button>
  </form></main>;
}

function SignedIn({ client, user }: { client: SupabaseClient; user: Session['user'] }) {
  const studentSignup = typeof user.user_metadata?.full_name === 'string' && validContactPhone(user.user_metadata?.contact_phone);
  const [path, setPath] = useState(location.pathname);
  const [selected, setSelected] = useState(() => localStorage.getItem('ai-track-cohort') ?? '');
  const [showJoin, setShowJoin] = useState(() => !studentSignup && Boolean(inviteFromLocation()));
  const [exitError, setExitError] = useState('');
  const membershipList = useLoad(async (signal) => {
    const current = await request<{ memberships: Membership[] }>(client, '/me', { signal });
    if (current.memberships.length || !studentSignup) return current;
    await request(client, '/cohorts/enroll', { method: 'POST', signal });
    return request<{ memberships: Membership[] }>(client, '/me', { signal });
  }, user.id);
  useEffect(() => {
    const back = () => setPath(location.pathname);
    addEventListener('popstate', back);
    return () => removeEventListener('popstate', back);
  }, []);
  const navigate: Navigate = (destination) => {
    history.pushState(null, '', destination);
    setPath(location.pathname);
    scrollTo(0, 0);
    requestAnimationFrame(() => document.getElementById('page-content')?.focus({ preventScroll: true }));
  };
  function choose(id: string) {
    localStorage.setItem('ai-track-cohort', id);
    setSelected(id);
  }
  const memberships = membershipList.data?.memberships;
  const membership = memberships?.find(item => item.cohort_id === selected) ?? memberships?.[0];
  return <>
    <header className="app-header"><div className="header-inner">
      <a className="brand" href="/" onClick={event => { setShowJoin(false); navClick(event, navigate); }}><Icon name="logo" size={34} /><span>تراك <b>AI</b></span></a>
      <div className="header-controls">
        {memberships && memberships.length > 1 && <select aria-label="الدفعة النشطة" value={membership?.cohort_id} onChange={event => { choose(event.target.value); setShowJoin(false); navigate('/'); }}>
          {memberships.map(item => <option key={item.cohort_id} value={item.cohort_id}>{item.cohorts.name}</option>)}
        </select>}
        {membership && !studentSignup && <button className="link-button quiet" onClick={() => setShowJoin(!showJoin)}>{showJoin ? 'ارجع للدفعة' : 'انضم لدفعة'}</button>}
        <button className="secondary compact" onClick={async () => {
          const { error } = await client.auth.signOut({ scope: 'local' });
          if (error) setExitError('ما قدرناش نسجل خروج دلوقتي.');
        }}>خروج</button>
      </div>
    </div></header>
    <div id="page-content" tabIndex={-1}><Suspense fallback={<main className="page"><Loading /></main>}>
      {exitError && <div className="page"><Message>{exitError}</Message></div>}
      {membershipList.error ? <main className="page"><LoadError error={membershipList.error} reload={membershipList.reload} /></main>
        : !memberships ? <main className="page"><Loading /></main>
        : showJoin || !membership ? <Join client={client} done={id => { choose(id); setShowJoin(false); navigate('/'); membershipList.reload(); }} />
        : membership.role === 'leader' ? <Leader key={membership.cohort_id} client={client} member={membership} />
        : <Student key={membership.cohort_id} client={client} member={membership} path={path} navigate={navigate} />}
    </Suspense></div>
  </>;
}

function WithAuth({ client, demo }: { client: SupabaseClient; demo: boolean }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [recovery, setRecovery] = useState(false);
  useEffect(() => {
    const { data } = client.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      setSession(next);
    });
    return () => data.subscription.unsubscribe();
  }, [client]);
  if (session === undefined) return <main className="page narrow"><Loading text="جاري التحقق من الحساب…" /></main>;
  if (recovery) return <Auth client={client} recovery onRecovered={() => setRecovery(false)} />;
  if (!session) return <Auth client={client} demo={demo} />;
  return <SignedIn key={session.user.id} client={client} user={session.user} />;
}

function App() {
  const config = useLoad(async (signal) => {
    const settings = await request<{ supabaseUrl: string; supabaseKey: string; demoAvailable?: boolean }>(null, '/config', { signal });
    return {
      client: createClient(settings.supabaseUrl, settings.supabaseKey),
      demo: import.meta.env.MODE === 'demo' && settings.demoAvailable === true,
    };
  }, 'config');
  if (config.error) return <main className="page narrow"><h1>تراك AI</h1><LoadError error={config.error} reload={config.reload} /></main>;
  if (!config.data) return <main className="page narrow"><Loading /></main>;
  return <WithAuth client={config.data.client} demo={config.data.demo} />;
}

createRoot(document.getElementById('root')!).render(<App />);
