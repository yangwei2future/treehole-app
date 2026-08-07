import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { configureHttp, pushApi, sessionApi } from '../services/api';
import { createIdempotencyKey } from '../services/idempotency';
import { disconnectRealtime, setRealtimeSessionHandlers } from '../services/realtime';
import { getInstallationId } from './installation';
import { sessionStorage } from './storage';

const SessionContext = createContext(null);
const AGREEMENT_CACHE_KEY = 'quiet-hollow.agreement-version';
const PUSH_TOKEN_KEY = 'quiet-hollow.expo-push-token';
const REQUIRED_AGREEMENT_VERSION = process.env.EXPO_PUBLIC_AGREEMENT_VERSION || '2026-08-04';
const USER_SCOPED_PREFIXES = ['quiet-hollow.compose.', 'quiet-hollow.invitation.', '@quiet-hollow/draft/'];

const defaultClient = {
  requestLoginCode: async ({ phone, installationId }) => sessionApi.requestLoginCode(phone, installationId),
  verifyOtp: async ({ phone, code, installationId }) => sessionApi.verifyOtp(phone, code, installationId),
  completeRegistration: async (input, options) => sessionApi.completeRegistration({
    registration_ticket: input.registrationTicket,
    installation_id: input.installationId,
    age_18: input.age18,
    user_agreement_version: input.userAgreementVersion,
    privacy_policy_version: input.privacyPolicyVersion,
    community_guidelines_version: input.communityGuidelinesVersion,
  }, options),
  refresh: async (refreshToken, options) => sessionApi.refresh(refreshToken, options.refreshRequestId, options),
  logout: async () => sessionApi.logout(),
  getSession: async (_token, { signal } = {}) => sessionApi.getSession(signal),
  refreshCity: async (_token, { signal } = {}) => sessionApi.refreshCity(signal),
  acceptAgreement: async (_token, version, options) => sessionApi.acceptAgreement(version, options),
};

function normalizeSession(payload, fallbackToken = null) {
  const value = payload?.data && payload.code === 0 ? payload.data : payload;
  return {
    token: value?.accessToken || value?.access_token || value?.token || fallbackToken,
    refreshToken: value?.refreshToken || value?.refresh_token || null,
    user: value?.user || null,
    requiredAgreementVersion: value?.requiredAgreementVersion ?? value?.required_agreement_version ?? null,
    acceptedAgreementVersion: value?.acceptedAgreementVersion ?? value?.accepted_agreement_version ?? null,
  };
}

function hasPendingAgreement(required, accepted) {
  if (required == null) return false;
  if (accepted == null) return true;
  return String(required) !== String(accepted);
}

function waitForFlight(flight, signal) {
  if (!signal) return flight;
  if (signal.aborted) return Promise.reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
  return new Promise((resolve, reject) => {
    const abort = () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    signal.addEventListener('abort', abort, { once: true });
    flight.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

async function clearUserScopedCache(asyncStorage, userId) {
  const keys = await asyncStorage.getAllKeys();
  const userMarker = userId == null ? null : `.${String(userId)}.`;
  const slashUserMarker = userId == null ? null : `/${String(userId)}`;
  const removable = keys.filter((key) => {
    if (key === AGREEMENT_CACHE_KEY) return true;
    if (!USER_SCOPED_PREFIXES.some((prefix) => key.startsWith(prefix))) return false;
    if (!userMarker) return true;
    if (key.startsWith('@quiet-hollow/draft/')) return key.includes(slashUserMarker);
    return key.includes(userMarker);
  });
  if (removable.length) await asyncStorage.multiRemove(removable);
}

const anonymousState = (notice = null) => ({
  status: 'anonymous', token: null, user: null, registrationTicket: null,
  requiredAgreementVersion: null, acceptedAgreementVersion: null, error: null, notice,
});

export function SessionProvider({ children, client = defaultClient, storage = sessionStorage, asyncStorage = AsyncStorage }) {
  const [state, setState] = useState({ ...anonymousState(), status: 'restoring' });
  const stateRef = useRef(state);
  const refreshFlightRef = useRef(null);
  const registrationRequestIdRef = useRef(null);
  stateRef.current = state;

  const becomeAnonymous = useCallback(async (notice = null) => {
    disconnectRealtime();
    const userId = stateRef.current.user?.id;
    try { await Promise.all([storage.removeRefreshToken(), clearUserScopedCache(asyncStorage, userId)]); }
    finally { setState(anonymousState(notice)); }
  }, [asyncStorage, storage]);

  const applySession = useCallback(async (payload) => {
    const session = normalizeSession(payload);
    if (!session.token || !session.refreshToken || !session.user) throw new Error('INVALID_SESSION_RESPONSE');
    await storage.setRefreshToken(session.refreshToken);
    setState({ status: 'authenticated', registrationTicket: null, error: null, notice: null, ...session });
    return session;
  }, [storage]);

  const refreshAccessToken = useCallback(async (refreshToken, signal) => {
    if (!refreshFlightRef.current) {
      // A shared refresh must not inherit one caller's AbortSignal. Otherwise an
      // unmounted screen can cancel refresh for every concurrent request.
      refreshFlightRef.current = (async () => {
        const persisted = refreshToken || await storage.getRefreshToken();
        if (!persisted) throw new Error('REFRESH_TOKEN_MISSING');
        const payload = await client.refresh(persisted, { refreshRequestId: createIdempotencyKey('refresh') });
        const session = await applySession(payload);
        return session.token;
      })().catch(async (error) => {
        const notice = error?.code === 'SESSION_REVOKED' ? '账号已在另一台设备登录，请重新登录。' : null;
        await becomeAnonymous(notice);
        throw error;
      }).finally(() => { refreshFlightRef.current = null; });
    }
    return waitForFlight(refreshFlightRef.current, signal);
  }, [applySession, becomeAnonymous, client, storage]);

  useEffect(() => {
    configureHttp({
      getToken: () => stateRef.current.token,
      refreshAccessToken: () => refreshAccessToken(),
      onUnauthorized: () => becomeAnonymous('登录状态已失效，请重新登录。'),
      onAgreementRequired: async () => {
        const token = stateRef.current.token;
        if (!token) return;
        const session = normalizeSession(await client.getSession(token), token);
        if (session.user) setState((current) => ({ ...current, ...session, status: 'authenticated' }));
      },
    });
    setRealtimeSessionHandlers({
      getAccessToken: () => stateRef.current.token,
      refreshAccessToken: () => refreshAccessToken(),
      onSessionRevoked: () => becomeAnonymous('账号已在另一台设备登录，请重新登录。'),
    });
    return () => {
      configureHttp({ getToken: () => null, refreshAccessToken: null, onUnauthorized: () => {}, onAgreementRequired: () => {} });
      setRealtimeSessionHandlers({});
    };
  }, [becomeAnonymous, client, refreshAccessToken]);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const refreshToken = await storage.getRefreshToken();
        if (!refreshToken) return setState(anonymousState());
        await refreshAccessToken(refreshToken, controller.signal);
      } catch (error) {
        if (error?.name !== 'AbortError') await becomeAnonymous();
      }
    })();
    return () => controller.abort();
  }, [becomeAnonymous, refreshAccessToken, storage]);

  const requestLoginCode = useCallback(async (phone) => client.requestLoginCode({ phone, installationId: await getInstallationId(asyncStorage) }), [asyncStorage, client]);

  const login = useCallback(async (credentialsOrPhone, maybeCode) => {
    const credentials = typeof credentialsOrPhone === 'object' ? credentialsOrPhone : { phone: credentialsOrPhone, code: maybeCode };
    const installationId = await getInstallationId(asyncStorage);
    const result = await client.verifyOtp({ ...credentials, installationId });
    if (result?.next === 'registration') {
      if (!result.registrationTicket && !result.registration_ticket) throw new Error('INVALID_REGISTRATION_RESPONSE');
      registrationRequestIdRef.current = createIdempotencyKey('register');
      setState({ ...anonymousState(), status: 'registration', registrationTicket: result.registrationTicket || result.registration_ticket, requiredAgreementVersion: REQUIRED_AGREEMENT_VERSION });
      return result;
    }
    return applySession(result);
  }, [applySession, asyncStorage, client]);

  const completeRegistration = useCallback(async ({ age18, accepted }) => {
    if (!age18 || !accepted || !stateRef.current.registrationTicket) throw new Error('REGISTRATION_CONFIRMATION_REQUIRED');
    const installationId = await getInstallationId(asyncStorage);
    const result = await client.completeRegistration({
      registrationTicket: stateRef.current.registrationTicket,
      installationId,
      age18: true,
      userAgreementVersion: REQUIRED_AGREEMENT_VERSION,
      privacyPolicyVersion: REQUIRED_AGREEMENT_VERSION,
      communityGuidelinesVersion: REQUIRED_AGREEMENT_VERSION,
    }, { idempotencyKey: registrationRequestIdRef.current || createIdempotencyKey('register') });
    registrationRequestIdRef.current = null;
    return applySession(result);
  }, [applySession, asyncStorage, client]);

  const refreshSession = useCallback(async (_candidateToken, signal) => {
    await refreshAccessToken(null, signal);
    return stateRef.current;
  }, [refreshAccessToken]);

  const refreshCity = useCallback(async (signal) => {
    const token = stateRef.current.token;
    if (!token || typeof client.refreshCity !== 'function') return null;
    try {
      const result = await client.refreshCity(token, { signal });
      if (result?.user) setState((current) => ({ ...current, user: result.user }));
      return result;
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      return null;
    }
  }, [client]);

  useEffect(() => {
    if (state.status !== 'authenticated') return undefined;
    const controller = new AbortController();
    refreshCity(controller.signal);
    let previousState = AppState.currentState;
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && previousState !== 'active') refreshCity();
      previousState = nextState;
    });
    return () => { controller.abort(); subscription.remove(); };
  }, [refreshCity, state.status]);

  const acceptAgreement = useCallback(async (version = stateRef.current.requiredAgreementVersion) => {
    const { token } = stateRef.current;
    if (!token || version == null) throw new Error('AGREEMENT_VERSION_UNAVAILABLE');
    const result = normalizeSession(await client.acceptAgreement(token, version), token);
    const acceptedAgreementVersion = result.acceptedAgreementVersion ?? version;
    setState((current) => ({ ...current, acceptedAgreementVersion, requiredAgreementVersion: result.requiredAgreementVersion ?? current.requiredAgreementVersion, user: result.user || current.user }));
    await asyncStorage.setItem(AGREEMENT_CACHE_KEY, String(acceptedAgreementVersion));
    return result;
  }, [asyncStorage, client]);

  const logout = useCallback(async () => {
    disconnectRealtime();
    const userId = stateRef.current.user?.id;
    try {
      const pushToken = await asyncStorage.getItem?.(PUSH_TOKEN_KEY);
      if (pushToken) {
        try { await pushApi.unregister(pushToken); } catch (_error) { /* stale token is harmless */ }
        await asyncStorage.removeItem?.(PUSH_TOKEN_KEY);
      }
      if (stateRef.current.token && typeof client.logout === 'function') {
        try { await client.logout(stateRef.current.token); } catch (_error) { /* local logout must still complete */ }
      }
      await Promise.all([storage.removeRefreshToken(), clearUserScopedCache(asyncStorage, userId)]);
    } finally {
      if (typeof window !== 'undefined' && window.history?.replaceState) window.history.replaceState({}, '', '/login');
      setState(anonymousState());
    }
  }, [asyncStorage, client, storage]);

  const updateUser = useCallback((nextUser) => setState((current) => ({ ...current, user: typeof nextUser === 'function' ? nextUser(current.user) : nextUser })), []);
  const value = useMemo(() => ({
    ...state,
    isAuthenticated: state.status === 'authenticated',
    needsAgreement: state.status === 'authenticated' && hasPendingAgreement(state.requiredAgreementVersion, state.acceptedAgreementVersion),
    login, requestLoginCode, completeRegistration, logout, acceptAgreement, refreshSession, refreshCity, updateUser,
  }), [acceptAgreement, completeRegistration, login, logout, refreshCity, refreshSession, requestLoginCode, state, updateUser]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}

export { AGREEMENT_CACHE_KEY, clearUserScopedCache, normalizeSession };
