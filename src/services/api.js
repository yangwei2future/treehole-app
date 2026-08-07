import { request, queryString } from './http';
import { createIdempotencyKey, withIdempotency } from './idempotency';

const command = (path, body, prefix, options = {}) => {
  const key = options.idempotencyKey || createIdempotencyKey(prefix);
  return request(path, { method: options.method || 'POST', body, signal: options.signal, skipAuthRefresh:options.skipAuthRefresh, headers: { ...withIdempotency(key), ...options.headers } });
};

export const sessionApi = {
  bootstrap: (signal) => request('/session', { signal }),
  getSession: (signal) => request('/session', { signal }),
  refreshCity: (signal) => request('/session/city', { method:'POST', signal }),
  requestLoginCode: (phone, installationId, options = {}) => request('/auth/otp/request', { method:'POST', body:{ phone, installation_id:installationId }, signal:options.signal, skipAuthRefresh:true }),
  verifyOtp: (phone, code, installationId, options = {}) => request('/auth/otp/verify', { method:'POST', body:{ phone, code, installation_id:installationId }, signal:options.signal, skipAuthRefresh:true }),
  completeRegistration: (input, options = {}) => command('/auth/register/complete', input, 'register', { ...options, headers:{ ...options.headers }, skipAuthRefresh:true }),
  refresh: (refreshToken, refreshRequestId, options = {}) => request('/auth/refresh', { method:'POST', body:{ refresh_token:refreshToken, refresh_request_id:refreshRequestId }, signal:options.signal, skipAuthRefresh:true }),
  logout: (options = {}) => request('/auth/logout', { method:'POST', signal:options.signal }),
  acceptAgreement: (version, options = {}) => command('/agreements', { version }, 'agreement', options),
};

export const postsApi = {
  list: (params = {}, signal) => request(`/posts${queryString(params)}`, { signal }),
  get: (postId, signal) => request(`/posts/${encodeURIComponent(postId)}`, { signal }),
  open: (postId, options = {}) => command(`/posts/${encodeURIComponent(postId)}/open`, {}, 'post-open', options),
  startConversation: (postId, text, options = {}) => command(`/posts/${encodeURIComponent(postId)}/conversation`, { text }, 'conversation-start', options),
  create: (input, options = {}) => command('/posts', input, 'post', options),
};

export const accountApi = {
  requestCurrentPhoneCode: (installationId, options = {}) => request('/account/phone-change/current/request', { method:'POST', body:{ installation_id:installationId }, signal:options.signal }),
  verifyCurrentPhoneCode: (code, installationId, options = {}) => request('/account/phone-change/current/verify', { method:'POST', body:{ code, installation_id:installationId }, signal:options.signal }),
  requestNewPhoneCode: (changeTicket, newPhone, installationId, options = {}) => request('/account/phone-change/new/request', { method:'POST', body:{ change_ticket:changeTicket, new_phone:newPhone, installation_id:installationId }, signal:options.signal }),
  completePhoneChange: (changeTicket, newPhone, newCode, installationId, options = {}) => command('/account/phone-change/complete', { change_ticket:changeTicket, new_phone:newPhone, new_code:newCode, installation_id:installationId }, 'phone-change', options),
  requestDeletionCode: (installationId, options = {}) => request('/account/deletion/otp/request', { method:'POST', body:{ installation_id:installationId }, signal:options.signal }),
  requestDeletion: (code, installationId, options = {}) => command('/account/deletion/request', { code, installation_id:installationId }, 'account-deletion', options),
  getDeletionStatus: (recoveryTicket, installationId, options = {}) => request(`/account/status${queryString({ installation_id:installationId })}`, { signal:options.signal, headers:{ Authorization:`Bearer ${recoveryTicket}` }, skipAuthRefresh:true }),
  requestRecoveryCode: (recoveryTicket, phone, installationId, options = {}) => request('/account/deletion/recovery/otp/request', { method:'POST', body:{ recovery_ticket:recoveryTicket, phone, installation_id:installationId }, headers:{ Authorization:`Bearer ${recoveryTicket}` }, signal:options.signal, skipAuthRefresh:true }),
  cancelDeletion: (recoveryTicket, phone, code, installationId, options = {}) => command('/account/deletion/cancel', { recovery_ticket:recoveryTicket, phone, code, installation_id:installationId }, 'deletion-cancel', { ...options, headers:{ ...options.headers, Authorization:`Bearer ${recoveryTicket}` }, skipAuthRefresh:true }),
};

export const invitationsApi = {
  list: (params = {}, signal) => request(`/invitations${queryString(params)}`, { signal }),
  create: (postId, responseText, options = {}) => command(`/posts/${encodeURIComponent(postId)}/invitations`, { first_message: responseText }, 'invitation', options),
  transition: (invitationId, action, options = {}) => command(`/invitations/${encodeURIComponent(invitationId)}/${action}`, {}, `invitation-${action}`, options),
};

export const conversationsApi = {
  list: (params = {}, signal) => request(`/conversations${queryString(params)}`, { signal }),
  unread: (signal) => request('/conversations/unread', { signal }),
  messages: (conversationId, params = {}, signal) => request(`/conversations/${encodeURIComponent(conversationId)}/messages${queryString(params)}`, { signal }),
  markRead: (conversationId, signal) => request(`/conversations/${encodeURIComponent(conversationId)}/read`, { method:'PUT', signal }),
  send: (conversationId, text, options = {}) => command(`/conversations/${encodeURIComponent(conversationId)}/messages`, { text }, 'message', options),
  sendImage: (conversationId, image, options = {}) => command(`/conversations/${encodeURIComponent(conversationId)}/images`, { image }, 'message-image', options),
  remove: (conversationId, options = {}) => command(`/conversations/${encodeURIComponent(conversationId)}`, undefined, 'conversation-delete', { ...options, method:'DELETE' }),
};

export const pushApi = {
  register: (input, signal) => request('/push-token', { method:'PUT', body:input, signal }),
  unregister: (token, signal) => request('/push-token', { method:'DELETE', body:{ token }, signal }),
};

export const profileApi = {
  get: (signal) => request('/profile', { signal }),
  update: (input, version, signal) => request('/profile', { method: 'PUT', body: input, signal, headers: { 'If-Match': String(version) } }),
  updateAvatar: (avatar, signal) => request('/profile/avatar', { method:'PUT', body:{ avatar }, signal }),
};

export const coinsApi = {
  summary: (signal) => request('/coins/summary', { signal }),
  refresh: (options = {}) => command('/coins/refresh', {}, 'coin-refresh', options),
  ledger: (params = {}, signal) => request(`/coins/ledger${queryString(params)}`, { signal }),
};

export const safetyApi = {
  blocks: (signal) => request('/blocks', { signal }),
  block: (targetUserId, options = {}) => command('/blocks', { blocked_user_id: targetUserId }, 'block', options),
  blockTarget: (targetType, targetId, options = {}) => command('/blocks', { target_type: targetType, target_id: targetId }, 'block', options),
  unblock: (targetUserId, options = {}) => request(`/blocks/${encodeURIComponent(targetUserId)}`, { method: 'DELETE', signal: options.signal, headers: withIdempotency(options.idempotencyKey || createIdempotencyKey('unblock')) }),
  report: (input, options = {}) => command('/reports', input, 'report', options),
};

export { configureHttp } from './http';
export { createIdempotencyKey } from './idempotency';
export { default as ApiError } from './ApiError';

// Compatibility names for existing callers while routes migrate to feature hooks.
export const auth = { login: sessionApi.verifyOtp, requestLoginCode:sessionApi.requestLoginCode };
export const posts = postsApi;
export const conversations = conversationsApi;
export const coins = coinsApi;
export const reports = { submit: (targetType, targetId, reason) => safetyApi.report({ target_type: targetType, target_id: targetId, reason }) };
