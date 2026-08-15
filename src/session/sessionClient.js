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
    requestLoginCode({ phone, installationId }, options = {}) {
      return transport({ method:'POST', path:'/auth/otp/request', body:{ phone, installation_id:installationId }, signal:options.signal });
    },
    verifyOtp({ phone, code, installationId }, options = {}) {
      return transport({
        method: 'POST',
        path: '/auth/otp/verify',
        body: { phone, code, installation_id:installationId },
        signal: options.signal,
      });
    },
    completeRegistration(input, options = {}) {
      return transport({
        method: 'POST',
        path: '/auth/register/complete',
        body: {
          registration_ticket: input.registrationTicket,
          installation_id: input.installationId,
          age_18: input.age18,
          user_agreement_version: input.userAgreementVersion,
          privacy_policy_version: input.privacyPolicyVersion,
          community_guidelines_version: input.communityGuidelinesVersion,
        },
        headers: { 'Idempotency-Key': options.idempotencyKey || createKey() },
        signal: options.signal,
      });
    },
    refresh(refreshToken, options = {}) {
      return transport({
        method: 'POST',
        path: '/auth/refresh',
        body: { refresh_token: refreshToken, refresh_request_id: options.refreshRequestId || createKey() },
        signal: options.signal,
      });
    },
    logout(token, options = {}) {
      return transport({ method: 'POST', path: '/auth/logout', token, signal: options.signal });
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
