import data from './generated/curriculum.json';
import { ApiError, numberIn } from './http';

type Level = { id: string; title: string; description: string; lessonIds: string[] };
type Question = { id: string; text: string; options: string[]; correct: number; explanation?: string };
export type Lesson = {
  id: string;
  title: string;
  minutes: number;
  kind: string;
  level: string;
  markdown: string;
  source: string | null;
  quiz: Question[];
  chunks: { title: string; text: string }[];
};
export type Plan = {
  cohort_id: string;
  user_id: string;
  version: string;
  start_level: string;
  goal: string;
  weekly_hours: number;
  scores: Record<string, number>;
};
export type ProjectState = { lesson_id: string; status: string; review_note: string | null };

export const curriculumVersion = data.version;
export const levels: Level[] = data.levels;
export const lessons: Record<string, Lesson> = data.lessons;
export const license = data.license;

function publicQuestions(questions: Question[]) {
  return questions.map(({ id, text, options }) => ({ id, text, options }));
}

export function lessonView(lesson: Lesson) {
  const { id, title, minutes, kind, level, markdown, source } = lesson;
  return { id, title, minutes, kind, level, markdown, source, quiz: publicQuestions(lesson.quiz) };
}

export function placementView() {
  return { version: curriculumVersion, questions: publicQuestions(data.placementQuestions), levels };
}

function grade(questions: Question[], answers: unknown) {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
    throw new ApiError(400, 'missing_answers', 'جاوب على كل الأسئلة قبل الإرسال.');
  }
  const picks = answers as Record<string, unknown>;
  return questions.map(question => ({
    id: question.id,
    passed: numberIn(picks[question.id], 0, question.options.length - 1, 'كل الإجابات') === question.correct,
    explanation: question.explanation,
  }));
}

export function gradeQuiz(quiz: Question[], answers: unknown) {
  const results = grade(quiz, answers);
  const score = Math.round(100 * results.filter(result => result.passed).length / quiz.length);
  return { score, passed: score >= 70, results };
}

export function assessPlacement(body: Record<string, unknown>) {
  const goalIndex = levels.findIndex(level => level.id === body.goal);
  if (goalIndex < 0) throw new ApiError(400, 'invalid_goal', 'اختار هدف من مستويات التراك.');
  if (body.version !== curriculumVersion) {
    throw new ApiError(409, 'content_changed', 'الاختبار اتحدث. افتحه من جديد.');
  }
  const weeklyHours = numberIn(body.weeklyHours, 1, 20, 'وقت المذاكرة أسبوعيًا');
  const results = grade(data.placementQuestions, body.answers);
  const scores = { foundations: 0, llm: 0 };
  for (const question of data.placementQuestions) {
    if (results.find(result => result.id === question.id)?.passed) {
      scores[question.group as keyof typeof scores] += 1;
    }
  }
  let eligibleIndex = 0;
  if (scores.foundations >= 3) eligibleIndex = scores.llm >= 3 ? 2 : 1;
  return { goal: levels[goalIndex].id, startLevel: levels[Math.min(goalIndex, eligibleIndex)].id, weeklyHours, scores };
}

export function planLessons(plan: Plan) {
  if (plan.version !== curriculumVersion) {
    throw new ApiError(409, 'curriculum_changed', 'خطتك مرتبطة بنسخة منهج أقدم. تواصل مع ليدر التراك.');
  }
  const start = levels.findIndex(level => level.id === plan.start_level);
  const end = levels.findIndex(level => level.id === plan.goal);
  return levels.slice(start, end + 1).flatMap(level => level.lessonIds);
}

export function roadmap(plan: Plan, completed: Set<string>, projects: ProjectState[]) {
  const ids = planLessons(plan);
  const next = ids.find(id => !completed.has(id)) ?? null;
  const weeklyMinutes = plan.weekly_hours * 60;
  let scheduled = 0;
  const items = ids.map(id => {
    const { title, kind, level, minutes } = lessons[id];
    const project = projects.find(item => item.lesson_id === id);
    if (completed.has(id)) return { id, title, kind, level, minutes, week: null, weekEnd: null, status: 'completed', review: project?.review_note ?? null };
    const week = Math.floor(scheduled / weeklyMinutes) + 1;
    scheduled += minutes;
    const weekEnd = Math.ceil(scheduled / weeklyMinutes);
    const status = id !== next ? 'locked' : project?.status === 'pending' ? 'in_review' : project?.status === 'changes' ? 'changes' : 'available';
    return { id, title, kind, level, minutes, week, weekEnd, status, review: project?.review_note ?? null };
  });
  return { startLevel: plan.start_level, goal: plan.goal, weeklyHours: plan.weekly_hours, scores: plan.scores, next, levels, items };
}

export function checkLessonAccess(plan: Plan, completed: Set<string>, id: string) {
  const ids = planLessons(plan);
  const position = ids.indexOf(id);
  if (position < 0) throw new ApiError(404, 'lesson_missing', 'الدرس ده مش في خطتك.');
  if (!ids.slice(0, position).every(prerequisite => completed.has(prerequisite))) {
    throw new ApiError(409, 'lesson_locked', 'كمّل الدروس اللي قبله عشان تفتحه.');
  }
}
