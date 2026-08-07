import ApiError from './ApiError';

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3001/api';
const API_ORIGIN = API_URL.replace(/\/api\/?$/, '');
let sessionBridge = {
  getToken: () => null,
  refreshAccessToken: null,
  onUnauthorized: () => {},
  onAgreementRequired: () => {},
};
let refreshFlight = null;

export function configureHttp(next = {}) {
  sessionBridge = { ...sessionBridge, ...next };
}

function camelizeKey(key) {
  return key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
}

export function normalizeDto(value, parentKey = '') {
  if (Array.isArray(value)) return value.map(normalizeDto);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => {
    const normalizedKey=camelizeKey(key);
    const normalizedValue=typeof item==='string'&&item.startsWith('/uploads/')&&['avatar','authorAvatar','mediaUrl'].includes(normalizedKey)?`${API_ORIGIN}${item}`:normalizeDto(item,normalizedKey);
    return [normalizedKey,normalizedValue];
  }));
}

function safeMessage(status, supplied) {
  if (supplied && typeof supplied === 'string' && supplied.length <= 160) return supplied;
  if (status === 401) return '登录状态已失效，请重新登录。';
  if (status === 404) return '这项内容暂时不可用。';
  if (status === 409) return '状态刚刚发生变化，请刷新后再试。';
  if (status === 422) return '有些内容需要调整，请检查后再试。';
  if (status === 429) return '操作有些频繁，请稍后再试。';
  return '没有连上服务。内容还在，稍后再试。';
}

async function parseResponse(response) {
  const type = response.headers?.get?.('content-type') || '';
  if (!type.includes('application/json')) {
    throw new ApiError({ status: response.status, code: 'INVALID_RESPONSE', retryable: response.status >= 500 });
  }
  try {
    return await response.json();
  } catch (_error) {
    throw new ApiError({ status: response.status, code: 'INVALID_RESPONSE', retryable: response.status >= 500 });
  }
}

async function refreshOnce() {
  if (!sessionBridge.refreshAccessToken) return null;
  if (!refreshFlight) {
    refreshFlight = Promise.resolve(sessionBridge.refreshAccessToken()).finally(() => {
      refreshFlight = null;
    });
  }
  return refreshFlight;
}

export async function request(path, { method = 'GET', body, signal, headers = {}, skipAuthRefresh = false } = {}, attempt = 0) {
  const token = await sessionBridge.getToken?.();
  const requestHeaders = { Accept: 'application/json', ...headers };
  if (body !== undefined) requestHeaders['Content-Type'] = 'application/json';
  if (token) requestHeaders.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: requestHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError({ retryable: true });
  }

  const envelope = await parseResponse(response);
  if (response.status === 401 && token && !skipAuthRefresh && attempt === 0) {
    try {
      const refreshedToken = await refreshOnce();
      if (refreshedToken) return request(path, { method, body, signal, headers, skipAuthRefresh }, 1);
    } catch (_error) {
      // The session owner clears persisted credentials below.
    }
    await sessionBridge.onUnauthorized?.();
  } else if (response.status === 401 && !skipAuthRefresh) {
    await sessionBridge.onUnauthorized?.();
  }
  if (response.status === 428 && envelope?.code === 'AGREEMENT_REQUIRED') {
    try { await sessionBridge.onAgreementRequired?.(); } catch (_error) { /* preserve the original typed API error */ }
  }
  if (!response.ok || envelope?.code !== 0) {
    throw new ApiError({
      status: response.status,
      code: typeof envelope?.code === 'string' ? envelope.code : 'REQUEST_FAILED',
      message: safeMessage(response.status, envelope?.message),
      fieldErrors: normalizeDto(envelope?.field_errors || {}),
      retryable: response.status >= 500 || response.status === 429 || response.status === 0,
    });
  }
  return normalizeDto(envelope.data);
}

export function queryString(params = {}) {
  const pairs = Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '');
  return pairs.length ? `?${pairs.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`).join('&')}` : '';
}
