import type { ApiErrorCode, ApiResponse } from '@/shared/contracts';

export class ApiClientError extends Error {
  public readonly code: ApiErrorCode | 'NETWORK_ERROR' | 'INVALID_RESPONSE';
  public readonly status: number;
  constructor(
    code: ApiErrorCode | 'NETWORK_ERROR' | 'INVALID_RESPONSE',
    status: number,
    message: string,
  ) {
    super(message);
    this.code = code;
    this.status = status;
    this.name = 'ApiClientError';
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '操作未完成，请稍后重试。';
}

export async function request<T>(
  base: string,
  path: string,
  options: {
    method?: 'GET' | 'POST';
    body?: unknown;
    signal?: AbortSignal;
    timeoutMs?: number;
    generationId?: string;
  } = {},
): Promise<T> {
  let response: Response;
  const timeout = AbortSignal.timeout(options.timeoutMs ?? 30000);
  try {
    response = await fetch(`${base}${path}`, {
      method: options.method ?? 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
      headers: {
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(options.generationId ? { 'x-generation-id': options.generationId } : {}),
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
  } catch (error) {
    if (options.signal?.aborted || (error instanceof Error && error.name === 'AbortError'))
      throw error;
    if (timeout.aborted) throw new ApiClientError('NETWORK_ERROR', 0, '请求等待超时，请稍后重试。');
    throw new ApiClientError(
      'NETWORK_ERROR',
      0,
      '连接中断，请检查网络。尚未确认本次操作是否完成。',
    );
  }
  let envelope: ApiResponse<T>;
  try {
    envelope = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new ApiClientError(
      'INVALID_RESPONSE',
      response.status,
      `接口暂不可用（HTTP ${response.status}），请检查业务服务是否已接入。`,
    );
  }
  if (!envelope || typeof envelope !== 'object' || !('data' in envelope) || !('error' in envelope))
    throw new ApiClientError('INVALID_RESPONSE', response.status, '接口响应格式不符合约定。');
  if (envelope.error)
    throw new ApiClientError(envelope.error.code, response.status, envelope.error.message);
  if (!response.ok || envelope.data === null)
    throw new ApiClientError('INVALID_RESPONSE', response.status, '接口没有返回可用的数据。');
  return envelope.data;
}

export function safeReturnPath(value: string | null | undefined, fallback = '/learn'): string {
  if (
    !value ||
    !/^\/(learn(?:\/|\?|$)|practice\/|results\/|teacher(?:\/|\?|$)|(?:history|progress|knowledge-map)(?:\?|$)|classrooms(?:\/|\?|$)|physics(?:\/(?:learn|practice|results|history|progress|study|knowledge-map|question-bank|geometry)(?:\/|\?|$)|\?|$))/.test(
      value,
    )
  )
    return fallback;
  if (value.includes('\\') || /[\r\n]/.test(value)) return fallback;
  return value;
}

export function loginDestination(
  returnTo: string | null,
  role: 'TEACHER' | 'STUDENT' | 'ADMIN' = 'STUDENT',
) {
  if (role === 'ADMIN') return '/admin';
  const teacher = role === 'TEACHER';
  const home = teacher ? '/teacher' : '/learn';
  const path = safeReturnPath(returnTo, home);
  const normalized = new URL(path, 'https://app.invalid').pathname;
  if (normalized.startsWith('//')) return home;
  return /^\/teacher(?:\/|$)/.test(normalized) === teacher ? path : home;
}
