import * as Crypto from 'expo-crypto';

const configuredBaseUrl = process.env.EXPO_PUBLIC_API_URL;

export class SessionApiError extends Error {
  constructor(message, { status = 0, code = 'NETWORK_ERROR', fieldErrors = null } = {}) {
    super(message);
    this.name = 'SessionApiError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

function apiUrl(path) {
  const base = configuredBaseUrl || 'http://localhost:3001/api';
  return `${base.replace(/\/$/, '')}${path}`;
}

export async function defaultSessionTransport({ method = 'GET', path, body, token, headers, signal }) {
  let response;
  try {
    response = await fetch(apiUrl(path), {
      method,
      signal,
      headers: {
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new SessionApiError('没有连上服务。内容还在，稍后再试。');
  }

  let envelope = null;
  try {
    envelope = await response.json();
  } catch (error) {
    throw new SessionApiError('服务暂时无法回应，请稍后再试。', {
      status: response.status,
      code: 'INVALID_RESPONSE',
    });
  }

  if (!response.ok || envelope?.code !== 0) {
    throw new SessionApiError(envelope?.message || '服务暂时无法回应，请稍后再试。', {
      status: response.status,
      code: envelope?.code || 'REQUEST_FAILED',
      fieldErrors: envelope?.field_errors || null,
    });
  }
  return envelope.data;
}

export function createSessionClient({ transport = defaultSessionTransport, createKey = Crypto.randomUUID } = {}) {
  return {
    requestLoginCode({ phone }, options = {}) {
      return transport({ method:'POST', path:'/auth/code', body:{ phone }, signal:options.signal });
    },
    login({ phone, code }, options = {}) {
      return transport({
        method: 'POST',
        path: '/auth/login',
        body: { phone, code },
        headers: { 'Idempotency-Key': options.idempotencyKey || createKey() },
        signal: options.signal,
      });
    },
    getSession(token, options = {}) {
      return transport({ method: 'GET', path: '/session', token, signal: options.signal });
    },
    acceptAgreement(token, version, options = {}) {
      return transport({
        method: 'POST',
        path: '/agreements',
        token,
        body: { version },
        headers: { 'Idempotency-Key': options.idempotencyKey || createKey() },
        signal: options.signal,
      });
    },
  };
}

export const sessionClient = createSessionClient();
