import { officialTransport } from './officialTransport';
import { z, type ZodType } from 'zod';
import { isDesktop, isTauri } from './runtime';

export type ApiErrorCode =
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'SERVER_ERROR'
  | 'API_ERROR';

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;

  constructor(code: ApiErrorCode, message: string, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

let tauriFetchPromise: Promise<FetchLike> | null = null;

/** 获取当前平台对应的底层 fetch 实现（Tauri 走 plugin-http 规避 WebView 跨源限制） */
export async function getPlatformFetch(): Promise<FetchLike> {
  if (isTauri()) {
    if (!tauriFetchPromise) {
      tauriFetchPromise = import('@tauri-apps/plugin-http').then(mod => {
        const native = mod.fetch as unknown as FetchLike;
        return isDesktop() ? officialTransport(native, window.fetch.bind(window), DEFAULT_SERVER_URL) : native;
      });
    }
    try {
      return await tauriFetchPromise;
    } catch {
      return window.fetch.bind(window);
    }
  }
  return window.fetch.bind(window);
}

export const DEFAULT_SERVER_URL = 'https://sjd-action.top';

// 仅迁移旧官方地址，保留自建服务器与开发环境配置。
export function normalizeServerUrl(url: string): string {
  const value = url.trim().replace(/\/+$/, '');
  return /^https?:\/\/8\.137\.193\.142(?::(?:443|80))?$/i.test(value) ? DEFAULT_SERVER_URL : value;
}

function resolveDefaultBaseUrl(): string {
  const envUrl = ((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE_URL || '').trim();
  if (envUrl) return normalizeServerUrl(envUrl);
  // 浏览器访问已部署的服务端网页入口时，默认同源发起请求（排除 Vite 本地开发端口）
  if (
    !isTauri() &&
    typeof window !== 'undefined' &&
    /^https?:$/i.test(window.location?.protocol || '') &&
    window.location.origin &&
    !['1420', '5173'].includes(window.location.port)
  ) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return DEFAULT_SERVER_URL;
}

let baseUrl = resolveDefaultBaseUrl();
let authToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setApiBaseUrl(url: string): void {
  baseUrl = normalizeServerUrl(url);
}

export function getApiBaseUrl(): string {
  return baseUrl;
}

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function onUnauthorized(handler: () => void): void {
  unauthorizedHandler = handler;
}

function mapStatusToCode(status: number): ApiErrorCode {
  if (status === 401) return 'UNAUTHORIZED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'CONFLICT';
  if (status === 429) return 'RATE_LIMITED';
  if (status >= 500) return 'SERVER_ERROR';
  return 'API_ERROR';
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export interface RequestOptions<T> {
  method?: 'GET' | 'POST';
  body?: unknown;
  schema: ZodType<T, z.ZodTypeDef, unknown>;
  headers?: Record<string, string>;
  timeoutMs?: number;
  retries?: number;
  skipUnauthorizedHook?: boolean;
  anonymous?: boolean;
}

const errorBodySchema = z.object({ error: z.string().optional() }).passthrough();

/** 统一请求入口：自动注入 Bearer + X-SJD-Request，执行指数退避重试与 Zod 响应校验 */
export async function apiRequest<T>(path: string, options: RequestOptions<T>): Promise<T> {
  const method = options.method ?? (options.body !== undefined ? 'POST' : 'GET');
  const maxRetries = options.retries ?? (method === 'GET' ? 2 : 0);
  const timeoutMs = options.timeoutMs ?? 12000;
  const fullUrl = path.startsWith('http://') || path.startsWith('https://') ? path : `${baseUrl}${path}`;
  const fetcher = await getPlatformFetch();

  const token = !options.anonymous && new URL(fullUrl).origin === new URL(baseUrl).origin ? authToken : null;
  let attempt = 0;
  while (true) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers: Record<string, string> = {
        'Accept': 'application/json',
        'X-SJD-Request': '1',
        ...(options.headers ?? {}),
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      if (options.body !== undefined) {
        headers['Content-Type'] = 'application/json';
      }

      const response = await fetcher(fullUrl, {
        method,
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        credentials: options.anonymous || isDesktop() ? 'omit' : undefined,
        cache: 'no-store',
        signal: controller.signal,
      });

      const rawText = await response.text();
      let parsedJson: unknown = {};
      if (rawText) {
        try {
          parsedJson = JSON.parse(rawText);
        } catch {
          if (response.ok) {
            throw new ApiError('VALIDATION_ERROR', '服务器响应异常，请稍后重试。', response.status);
          }
        }
      }

      if (!response.ok) {
        const errParsed = errorBodySchema.safeParse(parsedJson);
        const message = errParsed.success && errParsed.data.error
          ? errParsed.data.error
          : `请求失败（HTTP ${response.status}）。`;
        if (response.status === 401 && token === authToken && !options.skipUnauthorizedHook && unauthorizedHandler) {
          unauthorizedHandler();
        }
        const apiErr = new ApiError(mapStatusToCode(response.status), message, response.status);
        if (response.status >= 500 && attempt < maxRetries) {
          attempt += 1;
          await sleep(300 * 3 ** (attempt - 1));
          continue;
        }
        throw apiErr;
      }

      const checked = options.schema.safeParse(parsedJson);
      if (!checked.success) {
        throw new ApiError('VALIDATION_ERROR', '数据格式不匹配，请更新客户端或稍后重试。', response.status);
      }
      return checked.data;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      const isAbort = error instanceof DOMException && error.name === 'AbortError';
      if (attempt < maxRetries) {
        attempt += 1;
        await sleep(300 * 3 ** (attempt - 1));
        continue;
      }
      if (isAbort) {
        throw new ApiError('TIMEOUT', '连接服务器超时，请稍后重试。');
      }
      const msg = error instanceof Error ? error.message : '网络连接失败';
      throw new ApiError('NETWORK_ERROR', `无法连接服务器：${msg}`);
    } finally {
      clearTimeout(timer);
    }
  }
}
