import { ApiError } from './http';

interface RateLimiter {
  limit(input: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  ACCOUNT_SOURCE_LIMIT: RateLimiter;
  ACCOUNT_HANDLE_LIMIT: RateLimiter;
  SUPABASE_URL?: string;
  SUPABASE_PUBLIC_KEY?: string;
  SUPABASE_SERVER_KEY?: string;
  PUBLIC_COHORT_ID?: string;
  AI?: { run(model: string, input: Record<string, unknown>): Promise<unknown> };
  AI_MODEL?: string;
  AI_USER_DAILY_LIMIT?: string;
  AI_COHORT_DAILY_LIMIT?: string;
  AI_GLOBAL_DAILY_LIMIT?: string;
}

export interface User {
  id: string;
  email_confirmed_at?: string;
  user_metadata?: { full_name?: unknown; contact_phone?: unknown };
}
export interface Membership {
  cohort_id: string;
  user_id: string;
  display_name: string;
  role: 'student' | 'leader';
  cohorts?: { name: string };
}

export function config(env: Env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLIC_KEY) {
    throw new ApiError(503, 'setup_required', 'خدمة الحسابات لسه محتاجة إعداد.');
  }
  return { supabaseUrl: env.SUPABASE_URL.replace(/\/$/, ''), supabaseKey: env.SUPABASE_PUBLIC_KEY };
}

export class Database {
  private readonly url: string;
  private readonly publicKey: string;
  private readonly serverHeaders: Headers;

  constructor(env: Env) {
    const settings = config(env);
    this.url = settings.supabaseUrl;
    this.publicKey = settings.supabaseKey;
    if (!env.SUPABASE_SERVER_KEY) {
      throw new ApiError(503, 'setup_required', 'قاعدة البيانات لسه محتاجة إعداد.');
    }
    this.serverHeaders = new Headers({
      apikey: env.SUPABASE_SERVER_KEY,
      'Content-Type': 'application/json',
    });
    if (env.SUPABASE_SERVER_KEY.startsWith('eyJ')) {
      this.serverHeaders.set('Authorization', `Bearer ${env.SUPABASE_SERVER_KEY}`);
    }
  }

  async user(request: Request): Promise<User> {
    const token = request.headers.get('Authorization');
    if (!token || !/^Bearer \S+$/i.test(token) || token.length > 8192) {
      throw new ApiError(401, 'login_required', 'سجّل دخولك عشان تكمّل.');
    }
    const response = await fetch(`${this.url}/auth/v1/user`, {
      headers: { apikey: this.publicKey, Authorization: token },
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 401 || response.status === 403) {
      throw new ApiError(401, 'login_required', 'سجّل دخولك تاني عشان تكمّل.');
    }
    if (!response.ok) throw new ApiError(503, 'auth_unavailable', 'خدمة تسجيل الدخول مش متاحة مؤقتًا.');
    return response.json();
  }

  async createAccount(email: string, password: string): Promise<User> {
    const response = await this.admin('users', 'POST', { email, password, email_confirm: true });
    if (response.status === 422 || response.status === 409) {
      throw new ApiError(409, 'account_exists', 'اسم المستخدم مش متاح أو كلمة السر اترفضت. راجع البيانات.');
    }
    if (!response.ok) throw new ApiError(503, 'auth_unavailable', 'إنشاء الحساب مش متاح مؤقتًا. جرّب تاني.');
    return response.json();
  }

  async changePassword(id: string, password: string) {
    const response = await this.admin(`users/${id}`, 'PUT', { password });
    if (!response.ok) throw new ApiError(503, 'auth_unavailable', 'تغيير كلمة السر مش متاح مؤقتًا.');
  }

  async removeUnregisteredAccount(id: string) {
    const response = await this.admin(`users/${id}`, 'DELETE');
    if (!response.ok) console.error('unused_account_cleanup_failed', response.status);
  }

  private admin(path: string, method: string, body?: object) {
    return fetch(`${this.url}/auth/v1/admin/${path}`, {
      method, headers: this.serverHeaders, body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(8000),
    });
  }

  async select<T>(table: string, params: Record<string, string>): Promise<T[]> {
    return this.query(table, params);
  }

  async insert<T>(table: string, body: object, onConflict?: string): Promise<T[]> {
    return this.query(table, onConflict ? { on_conflict: onConflict } : {}, {
      method: 'POST', body: JSON.stringify(body),
      headers: { Prefer: onConflict ? 'resolution=ignore-duplicates,return=representation' : 'return=representation' },
    });
  }

  async update<T>(table: string, params: Record<string, string>, body: object): Promise<T[]> {
    return this.query(table, params, {
      method: 'PATCH', body: JSON.stringify(body), headers: { Prefer: 'return=representation' },
    });
  }

  async rpc<T>(name: string, body: object): Promise<T> {
    return this.query(`rpc/${name}`, {}, { method: 'POST', body: JSON.stringify(body) });
  }

  private async query<T>(path: string, params: Record<string, string>, options: RequestInit = {}): Promise<T> {
    const headers = new Headers(this.serverHeaders);
    new Headers(options.headers).forEach((value, key) => headers.set(key, value));
    const response = await fetch(`${this.url}/rest/v1/${path}?${new URLSearchParams(params)}`, {
      ...options, headers, signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      // Names and status aid diagnosis without disclosing tokens, queries or learner content.
      console.error('database_request_failed', path, response.status);
      throw new ApiError(503, 'data_unavailable', 'البيانات مش متاحة مؤقتًا. جرّب تاني.');
    }
    if (response.status === 204) return undefined as T;
    return response.json();
  }
}
