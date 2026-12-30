import type { SupabaseClient } from '@supabase/supabase-js';

export class ApiError extends Error {
  constructor(message: string, readonly code: string) { super(message); }
}

export type Membership = { cohort_id: string; display_name: string; role: 'student' | 'leader'; cohorts: { name: string } };
export type Question = { id: string; text: string; options: string[] };
export type Level = { id: string; title: string; description: string };
export type Placement = { version: string; levels: Level[]; questions: Question[] };
export type Item = {
  id: string; title: string; kind: string; level: string; minutes: number; week: number | null; weekEnd: number | null;
  status: 'available' | 'locked' | 'completed' | 'in_review' | 'changes'; review: string | null;
};
export type Roadmap = {
  startLevel: string; goal: string; weeklyHours: number; scores: Record<string, number>;
  next: string | null; items: Item[]; levels: Level[];
};
export type Lesson = {
  id: string; title: string; level: string; minutes: number; kind: string; markdown: string;
  source: string | null; quiz: Question[];
};
export type Help = { id: string; lesson_id: string; note: string; reply: string | null; student?: string; lesson?: string; resolved_at: string | null };
export type LeaderOverview = {
  students: { id: string; name: string; start: string | null; total: number; completed: number; next: string | null }[];
  help: Help[];
  projects: { id: string; student: string; lesson: string; project_text: string }[];
  invites: { id: string; uses: number; max_uses: number; expires_at: string; revoked_at: string | null }[];
};

export async function request<T>(
  client: SupabaseClient | null, path: string,
  options: { cohort?: string; method?: string; body?: object; signal?: AbortSignal } = {},
): Promise<T> {
  const headers = new Headers();
  if (client) {
    const { data } = await client.auth.getSession();
    if (data.session) headers.set('Authorization', `Bearer ${data.session.access_token}`);
  }
  if (options.cohort) headers.set('X-Cohort-Id', options.cohort);
  if (options.body) headers.set('Content-Type', 'application/json');
  const response = await fetch(`/api${path}`, {
    method: options.method ?? 'GET', signal: options.signal, headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await response.json();
  if (!response.ok) throw new ApiError(data.error?.message ?? 'حصل خطأ. جرّب تاني.', data.error?.code ?? 'unknown');
  return data;
}

export function errorText(error: unknown) {
  if (error instanceof ApiError) return error.message;
  return 'حصلت مشكلة في الاتصال. جرّب تاني.';
}

export const levelName: Record<string, string> = { foundations: 'الأساسيات', llm: 'تطبيقات LLM', agents: 'هندسة الـAgents' };
