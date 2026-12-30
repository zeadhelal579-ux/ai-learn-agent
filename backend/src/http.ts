export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

export async function readBody(request: Request): Promise<Record<string, unknown>> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') ?? '')) {
    throw new ApiError(415, 'content_type', 'الطلب لازم يكون JSON.');
  }
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, 'invalid_body', 'محتوى الطلب فارغ.');
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    if (size > 16_384) {
      await reader.cancel();
      throw new ApiError(413, 'too_large', 'محتوى الطلب أطول من المسموح.');
    }
    text += decoder.decode(chunk.value, { stream: true });
  }
  try {
    const data: unknown = JSON.parse(text + decoder.decode());
    if (data && typeof data === 'object' && !Array.isArray(data)) return data as Record<string, unknown>;
  } catch {
    // Invalid JSON uses the same response as a non-object.
  }
  throw new ApiError(400, 'invalid_body', 'محتوى الطلب غير صالح.');
}

export function requiredText(value: unknown, min: number, max: number, label: string) {
  const result = typeof value === 'string' ? value.trim() : '';
  if (result.length < min || result.length > max) {
    throw new ApiError(400, 'invalid_input', `راجع ${label}. الطول المطلوب من ${min} إلى ${max} حرف.`);
  }
  return result;
}

export function numberIn(value: unknown, min: number, max: number, label: string) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new ApiError(400, 'invalid_input', `راجع ${label}. اختار قيمة من ${min} إلى ${max}.`);
  }
  return value;
}

export function uuid(value: unknown) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)) {
    throw new ApiError(400, 'invalid_id', 'المعرّف غير صالح.');
  }
  return value.toLowerCase();
}
