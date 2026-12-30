import { askMentor, chatReady, dailyLimit } from './ai';
import {
  assessPlacement, checkLessonAccess, curriculumVersion, gradeQuiz, lessons, lessonView, license, placementView,
  planLessons, roadmap, type Plan, type ProjectState,
} from './curriculum';
import { config, Database, type Env, type Membership } from './db';
import { validContactPhone } from '../../shared/student-registration';
import { ApiError, json, numberIn, readBody, requiredText, uuid } from './http';

const scope = (id: string) => ({ cohort_id: `eq.${id}` });
const person = (cohort: string, user: string) => ({ ...scope(cohort), user_id: `eq.${user}` });

type Attempt = ProjectState & {
  id: string; user_id: string; project_text: string; created_at: string; score: number | null;
};
type Help = { id: string; user_id: string; lesson_id: string; note: string; created_at: string; resolved_at: string | null; reply: string | null };
type Invite = { id: string; uses: number; max_uses: number; expires_at: string; revoked_at: string | null; created_at: string };

async function digest(text: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

function recoveryCode(value: unknown) {
  const code = requiredText(value, 32, 32, 'رمز الاسترجاع').toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(code)) throw new ApiError(400, 'invalid_code', 'رمز الاسترجاع غير صالح.');
  return code;
}

function limited() {
  const response = json({ error: { code: 'account_limit', message: 'محاولات كتير. استنى دقيقة وجرّب تاني.' } }, 429);
  response.headers.set('Retry-After', '60');
  return response;
}

async function accountRoute(db: Database, path: string, request: Request, env: Env) {
  const source = await digest(request.headers.get('CF-Connecting-IP') || 'local');
  if (!(await env.ACCOUNT_SOURCE_LIMIT.limit({ key: source })).success) return limited();
  const body = await readBody(request);
  const handle = requiredText(body.handle, 3, 30, 'اسم المستخدم').toLowerCase();
  if (!/^[a-z][a-z0-9_]{2,29}$/.test(handle)) {
    throw new ApiError(400, 'invalid_handle', 'ابدأ اسم المستخدم بحرف إنجليزي واستخدم حروف إنجليزية أو أرقام أو _.');
  }
  const key = await digest(path + '/' + handle);
  if (!(await env.ACCOUNT_HANDLE_LIMIT.limit({ key })).success) return limited();
  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length < 10 || new TextEncoder().encode(password).length > 72) {
    throw new ApiError(400, 'invalid_password', 'اكتب كلمة سر من 10 حروف على الأقل وبحد أقصى 72 بايت.');
  }
  if (path === '/api/accounts/register') {
    const name = requiredText(body.name, 2, 70, 'اسم العرض');
    const code = requiredText(body.invite, 24, 24, 'رمز الدعوة').toLowerCase();
    const codeHash = await digest(code);
    const recoveryHash = await digest(recoveryCode(body.recoveryCode));
    const [invite] = await db.select<Invite>('invites', {
      code_hash: `eq.${codeHash}`, revoked_at: 'is.null', expires_at: `gt.${new Date().toISOString()}`, limit: '1',
    });
    if (!invite || invite.uses >= invite.max_uses) throw new ApiError(404, 'invite_unavailable', 'الدعوة غير صالحة أو انتهت.');

    const user = await db.createAccount(`${handle}@accounts.aitrack.invalid`, password);
    try {
      await db.insert('account_recovery', { user_id: user.id, handle, code_hash: recoveryHash });
      const cohort = await db.rpc<string | null>('track_join', {
        p_user_id: user.id, p_code_hash: codeHash, p_display_name: name,
      });
      if (!cohort) throw new ApiError(409, 'invite_unavailable', 'الدعوة خلصت قبل تسجيل العضوية. اطلب دعوة جديدة.');
      return json({ cohort }, 201);
    } catch (error) {
      // A lost RPC response may follow a successful commit. Preserve any membership.
      try {
        const memberships = await db.select('memberships', {
          user_id: `eq.${user.id}`, select: 'cohort_id', limit: '1',
        });
        if (!memberships.length) await db.removeUnregisteredAccount(user.id);
      } catch {
        console.error('registration_cleanup_pending');
      }
      throw error;
    }
  }

  const oldCode = recoveryCode(body.recoveryCode);
  const newCode = recoveryCode(body.newRecoveryCode);
  if (newCode === oldCode) throw new ApiError(400, 'reused_code', 'استخدم رمز استرجاع جديد.');
  const [account] = await db.update<{ user_id: string }>('account_recovery', {
    handle: `eq.${handle}`, code_hash: `eq.${await digest(oldCode)}`, select: 'user_id',
  }, { code_hash: await digest(newCode) });
  if (!account) throw new ApiError(400, 'recovery_denied', 'اسم المستخدم أو رمز الاسترجاع غير صحيح.');
  try {
    await db.changePassword(account.user_id, password);
  } catch (error) {
    // Only undo our own rotation. A later recovery must keep its new code.
    await db.update('account_recovery', {
      user_id: `eq.${account.user_id}`, code_hash: `eq.${await digest(newCode)}`, select: 'user_id',
    }, { code_hash: await digest(oldCode) }).catch(() => console.error('recovery_rollback_failed'));
    throw error;
  }
  return json({ ok: true });
}

function missing() {
  return new ApiError(404, 'not_found', 'الصفحة أو الطلب مش موجود.');
}

async function requirePlan(db: Database, member: Membership) {
  const [plan] = await db.select<Plan>('study_plans', { ...person(member.cohort_id, member.user_id), limit: '1' });
  if (!plan) throw new ApiError(409, 'placement_required', 'ابدأ باختبار تحديد المستوى.');
  return plan;
}

async function completedLessons(db: Database, member: Membership) {
  const rows = await db.select<{ lesson_id: string }>('lesson_progress', {
    ...person(member.cohort_id, member.user_id), select: 'lesson_id',
  });
  return new Set(rows.map(row => row.lesson_id));
}

async function currentRoadmap(db: Database, plan: Plan, member: Membership) {
  const [completed, attempts] = await Promise.all([
    completedLessons(db, member),
    db.select<ProjectState>('lesson_attempts', {
      ...person(member.cohort_id, member.user_id), kind: 'eq.project', order: 'created_at.desc,id.desc',
      select: 'lesson_id,status,review_note',
    }),
  ]);
  return roadmap(plan, completed, attempts);
}

async function studentLesson(db: Database, member: Membership, lessonId: string) {
  if (!Object.hasOwn(lessons, lessonId)) throw missing();
  const [plan, completed] = await Promise.all([requirePlan(db, member), completedLessons(db, member)]);
  checkLessonAccess(plan, completed, lessonId);
  return { plan, lesson: lessons[lessonId] };
}

async function cohortProgress(db: Database, cohortId: string) {
  type Completion = { user_id: string; lesson_id: string };
  const rows: Completion[] = [];
  // PostgREST can cap responses below the requested page size.
  for (;;) {
    const page = await db.select<Completion>('lesson_progress', {
      cohort_id: `eq.${cohortId}`, select: 'user_id,lesson_id', order: 'user_id,lesson_id',
      offset: String(rows.length), limit: '1000',
    });
    if (!page.length) return rows;
    rows.push(...page);
  }
}

async function leaderRoute(db: Database, member: Membership, path: string, method: string, request: Request) {
  if (member.role !== 'leader') throw new ApiError(403, 'leader_required', 'الصفحة مخصصة لليدر.');
  const cohort = member.cohort_id;
  const where = scope(cohort);
  if (path === '/api/leader' && method === 'GET') {
    const [members, plans, progress, help, projects, invites] = await Promise.all([
      db.select<Membership>('memberships', { ...where, role: 'eq.student', select: 'user_id,display_name', order: 'display_name' }),
      db.select<Plan>('study_plans', { ...where }),
      cohortProgress(db, member.cohort_id),
      db.select<Help>('help_requests', { ...where, order: 'created_at.desc', limit: '100' }),
      db.select<Attempt>('lesson_attempts', { ...where, kind: 'eq.project', status: 'eq.pending', order: 'created_at.asc', limit: '100' }),
      db.select<Invite>('invites', { ...where, select: 'id,uses,max_uses,expires_at,revoked_at,created_at', order: 'created_at.desc', limit: '50' }),
    ]);
    const names = new Map(members.map(item => [item.user_id, item.display_name]));
    const planByUser = new Map(plans.map(plan => [plan.user_id, plan]));
    const completedByUser = new Map<string, Set<string>>();
    for (const item of progress) {
      const list = completedByUser.get(item.user_id) ?? new Set<string>();
      list.add(item.lesson_id);
      completedByUser.set(item.user_id, list);
    }
    return json({
      students: members.map(student => {
        const plan = planByUser.get(student.user_id);
        const ids = plan?.version === curriculumVersion ? planLessons(plan) : [];
        const completed = completedByUser.get(student.user_id) ?? new Set<string>();
        return {
          id: student.user_id, name: student.display_name, start: plan?.start_level ?? null,
          total: ids.length, completed: ids.filter(id => completed.has(id)).length,
          next: lessons[ids.find(id => !completed.has(id)) ?? '']?.title ?? null,
        };
      }),
      help: help.map(item => ({ ...item, student: names.get(item.user_id), lesson: lessons[item.lesson_id]?.title })),
      projects: projects.map(item => ({ ...item, student: names.get(item.user_id), lesson: lessons[item.lesson_id]?.title })),
      invites,
    });
  }
  if (path === '/api/leader/invites' && method === 'POST') {
    const body = await readBody(request);
    const maxUses = numberIn(body.maxUses, 1, 100, 'عدد استخدامات الدعوة');
    const days = numberIn(body.days, 1, 30, 'صلاحية الدعوة بالأيام');
    const code = crypto.randomUUID().replaceAll('-', '').slice(0, 24);
    const [invite] = await db.insert<Invite>('invites', {
      cohort_id: cohort, code_hash: await digest(code), max_uses: maxUses,
      expires_at: new Date(Date.now() + days * 86_400_000).toISOString(),
    });
    return json({ id: invite.id, code, expiresAt: invite.expires_at }, 201);
  }
  if (path === '/api/leader/invites' && method === 'PATCH') {
    const body = await readBody(request);
    const [invite] = await db.update<Invite>('invites', { ...where, id: `eq.${uuid(body.id)}`, revoked_at: 'is.null' }, {
      revoked_at: new Date().toISOString(),
    });
    if (!invite) throw missing();
    return json({ ok: true });
  }
  if (path === '/api/leader/help' && method === 'PATCH') {
    const body = await readBody(request);
    const reply = requiredText(body.reply, 3, 800, 'الرد');
    const [help] = await db.update<Help>('help_requests', { ...where, id: `eq.${uuid(body.id)}`, resolved_at: 'is.null' }, {
      reply, resolved_at: new Date().toISOString(),
    });
    if (!help) throw missing();
    return json({ ok: true });
  }
  if (path === '/api/leader/projects' && method === 'PATCH') {
    const body = await readBody(request);
    if (body.status !== 'passed' && body.status !== 'changes') throw new ApiError(400, 'invalid_status', 'اختار قبول أو طلب تعديل.');
    const note = requiredText(body.note, body.status === 'changes' ? 5 : 0, 800, 'ملاحظات المراجعة');
    const reviewed = await db.rpc<boolean>('track_review_project', {
      p_id: uuid(body.id), p_cohort: cohort, p_status: body.status, p_note: note || null,
    });
    if (!reviewed) throw new ApiError(409, 'review_closed', 'المشروع ده اتراجع بالفعل أو غير متاح.');
    return json({ ok: true });
  }
  throw missing();
}

function chatHistory(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.slice(-4).flatMap(item => {
    if (!item || (item.role !== 'user' && item.role !== 'assistant') || typeof item.content !== 'string') return [];
    return [{ role: String(item.role), content: item.content.slice(0, 750) }];
  });
}

async function route(request: Request, env: Env) {
  const path = new URL(request.url).pathname;
  const method = request.method;
  if (method === 'GET') {
    if (path === '/api/health') return json({ ok: true, version: curriculumVersion });
    if (path === '/api/config') return json(config(env));
    if (path === '/api/license') return json({ license });
  }
  if (!path.startsWith('/api/')) throw missing();
  const db = new Database(env);
  if (method === 'POST' && (path === '/api/accounts/register' || path === '/api/accounts/recover')) {
    return accountRoute(db, path, request, env);
  }
  const user = await db.user(request);
  if (!user.email_confirmed_at) throw new ApiError(403, 'account_inactive', 'الحساب لسه محتاج تفعيل.');
  if (path === '/api/me' && method === 'GET') {
    const memberships = await db.select<Membership>('memberships', {
      user_id: `eq.${user.id}`, select: 'cohort_id,display_name,role,cohorts(name)', order: 'joined_at',
    });
    return json({ memberships });
  }
  if (path === '/api/cohorts/enroll' && method === 'POST') {
    if (!env.PUBLIC_COHORT_ID) throw new ApiError(503, 'enrollment_unavailable', 'دفعة التسجيل لسه محتاجة إعداد.');
    const cohort = uuid(env.PUBLIC_COHORT_ID);
    const name = requiredText(user.user_metadata?.full_name, 2, 70, 'الاسم');
    const phone = user.user_metadata?.contact_phone;
    if (!validContactPhone(phone)) throw new ApiError(400, 'invalid_phone', 'رقم التليفون غير صالح.');
    await db.insert('memberships', {
      cohort_id: cohort, user_id: user.id, display_name: name, role: 'student',
    }, 'cohort_id,user_id');
    return json({ cohort });
  }
  if (path === '/api/cohorts/join' && method === 'POST') {
    const body = await readBody(request);
    const name = requiredText(body.name, 2, 70, 'اسم العرض');
    const code = requiredText(body.code, 24, 24, 'رمز الدعوة').toLowerCase();
    const cohort = await db.rpc<string | null>('track_join', {
      p_user_id: user.id, p_code_hash: await digest(code), p_display_name: name,
    });
    if (!cohort) throw new ApiError(404, 'invite_unavailable', 'الدعوة غير صالحة أو انتهت.');
    return json({ cohort });
  }

  const cohort = uuid(request.headers.get('X-Cohort-Id'));
  const identity = person(cohort, user.id);
  const [member] = await db.select<Membership>('memberships', { ...identity, limit: '1' });
  if (!member) throw new ApiError(403, 'cohort_access', 'مفيش عضوية متاحة ليك في الدفعة دي.');
  if (path === '/api/leader' || path.startsWith('/api/leader/')) return leaderRoute(db, member, path, method, request);
  if (member.role !== 'student') throw new ApiError(403, 'student_required', 'الصفحة دي خاصة بحساب الطالب.');

  if (path === '/api/placement' && method === 'GET') return json(placementView());
  if (path === '/api/placement' && method === 'POST') {
    const assessment = assessPlacement(await readBody(request));
    await db.insert('study_plans', {
      cohort_id: cohort, user_id: user.id, version: curriculumVersion, start_level: assessment.startLevel,
      goal: assessment.goal, weekly_hours: assessment.weeklyHours, scores: assessment.scores,
    }, 'cohort_id,user_id');
    return json(await currentRoadmap(db, await requirePlan(db, member), member), 201);
  }
  if (path === '/api/roadmap' && method === 'GET') {
    return json(await currentRoadmap(db, await requirePlan(db, member), member));
  }
  if (path === '/api/roadmap' && method === 'PATCH') {
    const body = await readBody(request);
    const existing = await requirePlan(db, member);
    planLessons(existing);
    const weeklyHours = numberIn(body.weeklyHours, 1, 20, 'وقت المذاكرة أسبوعيًا');
    const [plan] = await db.update<Plan>('study_plans', identity, { weekly_hours: weeklyHours });
    return json(await currentRoadmap(db, plan, member));
  }

  const lessonMatch = /^\/api\/lessons\/([a-z0-9-]+)(\/complete)?$/.exec(path);
  if (lessonMatch && !lessonMatch[2] && method === 'GET') {
    const { lesson } = await studentLesson(db, member, lessonMatch[1]);
    return json(lessonView(lesson));
  }
  if (lessonMatch?.[2] && method === 'POST') {
    const { lesson } = await studentLesson(db, member, lessonMatch[1]);
    const body = await readBody(request);
    const attemptId = uuid(body.attemptId);
    const projectText = lesson.kind === 'project' ? requiredText(body.projectText, 40, 2500, 'ملخص المشروع') : null;
    const result = lesson.quiz.length ? gradeQuiz(lesson.quiz, body.answers) : null;
    const kind = projectText ? 'project' : result ? 'quiz' : 'reading';
    const status = projectText ? 'pending' : result && !result.passed ? 'failed' : 'passed';
    const saved = await db.rpc<{ status: string; score?: number | null } | null>('track_record_attempt', {
      p_id: attemptId, p_cohort: cohort, p_user: user.id, p_lesson: lesson.id,
      p_kind: kind, p_status: status, p_score: result?.score ?? null, p_project: projectText,
    });
    if (!saved || saved.status === 'duplicate') throw new ApiError(409, 'attempt_conflict', 'المحاولة دي مرتبطة بطلب تاني.');
    return json({ ...saved, feedback: saved.status === status && saved.score === result?.score ? result?.results ?? [] : [] });
  }
  if (path === '/api/help' && method === 'GET') {
    return json(await db.select<Help>('help_requests', { ...identity, order: 'created_at.desc', limit: '100' }));
  }
  if (path === '/api/help' && method === 'POST') {
    const body = await readBody(request);
    const { lesson } = await studentLesson(db, member, requiredText(body.lessonId, 1, 60, 'الدرس'));
    const note = requiredText(body.note, 5, 800, 'رسالة المساعدة');
    await db.insert('help_requests', { cohort_id: cohort, user_id: user.id, lesson_id: lesson.id, note });
    return json({ ok: true }, 201);
  }
  if (path === '/api/chat' && method === 'POST') {
    if (!chatReady(env)) throw new ApiError(503, 'chat_unavailable', 'المساعد مش متاح حاليًا. تقدر تكمّل الدرس.');
    const body = await readBody(request);
    const prompt = requiredText(body.question, 3, 1800, 'السؤال');
    const mode = body.mode;
    if (mode !== 'explain' && mode !== 'hint' && mode !== 'code') throw new ApiError(400, 'invalid_mode', 'اختار طريقة المساعدة.');
    const { plan, lesson } = await studentLesson(db, member, requiredText(body.lessonId, 1, 60, 'الدرس'));
    const allowed = await db.rpc<boolean>('track_reserve_ai', {
      p_cohort: cohort, p_user: user.id,
      p_global_limit: dailyLimit(env.AI_GLOBAL_DAILY_LIMIT, 60),
      p_cohort_limit: dailyLimit(env.AI_COHORT_DAILY_LIMIT, 50),
      p_user_limit: dailyLimit(env.AI_USER_DAILY_LIMIT, 5),
    });
    if (!allowed) {
      const error = json({ error: { code: 'chat_quota', message: 'حصة الشات اليومية خلصت. تقدر تكمّل الدرس أو تبعت طلب مساعدة.' } }, 429);
      const now = Date.now();
      error.headers.set('Retry-After', String(Math.ceil((86_400_000 - now % 86_400_000) / 1000)));
      return error;
    }
    try {
      const ids = planLessons(plan);
      const before = ids.indexOf(lesson.id);
      const related = ids.slice(Math.max(0, before - 2), before).map(id => lessons[id]);
      return json(await askMentor(env, lesson, plan.start_level, mode, prompt, chatHistory(body.history), related));
    } catch {
      console.error('model_request_failed');
      throw new ApiError(503, 'chat_unavailable', 'المساعد مش متاح دلوقتي. تقدر تكمّل الدرس أو تبعت طلب مساعدة.');
    }
  }
  throw missing();
}

export default {
  async fetch(request: Request, env: Env) {
    try {
      return await route(request, env);
    } catch (error) {
      if (error instanceof ApiError) return json({ error: { code: error.code, message: error.message } }, error.status);
      console.error('unhandled_request_error', error instanceof Error ? error.name : 'unknown');
      return json({ error: { code: 'unavailable', message: 'في مشكلة مؤقتة. جرّب تاني.' } }, 503);
    }
  },
};
