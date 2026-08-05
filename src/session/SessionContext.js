import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { configureHttp, sessionApi } from '../services/api';
import { sessionStorage } from './storage';
import { disconnectRealtime } from '../services/realtime';

const SessionContext = createContext(null);
const AGREEMENT_CACHE_KEY = 'quiet-hollow.agreement-version';
const USER_SCOPED_PREFIXES = [
  'quiet-hollow.compose.',
  'quiet-hollow.invitation.',
  '@quiet-hollow/draft/',
];

const defaultClient = {
  login: ({ phone, code }) => sessionApi.login(phone, code),
  getSession: (_token, { signal } = {}) => sessionApi.getSession(signal),
  acceptAgreement: (_token, version, options) => sessionApi.acceptAgreement(version, options),
};

function normalizeSession(payload, fallbackToken = null) {
  const value = payload?.data && payload.code === 0 ? payload.data : payload;
  return {
    token: value?.token || fallbackToken,
    user: value?.user || null,
    requiredAgreementVersion:
      value?.requiredAgreementVersion ?? value?.required_agreement_version ?? null,
    acceptedAgreementVersion:
      value?.acceptedAgreementVersion ?? value?.accepted_agreement_version ?? null,
  };
}

function hasPendingAgreement(required, accepted) {
  if (required == null) return false;
  if (accepted == null) return true;
  return String(required) !== String(accepted);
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

export function SessionProvider({
  children,
  client = defaultClient,
  storage = sessionStorage,
  asyncStorage = AsyncStorage,
}) {
  const [state, setState] = useState({
    status: 'restoring',
    token: null,
    user: null,
    requiredAgreementVersion: null,
    acceptedAgreementVersion: null,
    error: null,
  });
  const stateRef = useRef(state);
  stateRef.current = state;

  const becomeAnonymous = useCallback(async () => {
    disconnectRealtime();
    try {
      await storage.removeToken();
    } finally {
      setState({
        status: 'anonymous',
        token: null,
        user: null,
        requiredAgreementVersion: null,
        acceptedAgreementVersion: null,
        error: null,
      });
    }
  }, [storage]);

  useEffect(() => {
    configureHttp({
      getToken: () => stateRef.current.token || storage.getToken(),
      onUnauthorized: becomeAnonymous,
      onAgreementRequired: async () => {
        const token = stateRef.current.token;
        if (!token) return;
        const session = normalizeSession(await client.getSession(token), token);
        if (session.user) setState({ status: 'authenticated', error: null, ...session });
      },
    });
    return () => configureHttp({ getToken: () => null, onUnauthorized: () => {}, onAgreementRequired: () => {} });
  }, [becomeAnonymous, client, storage]);

  const refreshSession = useCallback(async (candidateToken = stateRef.current.token, signal) => {
    if (!candidateToken) {
      await becomeAnonymous();
      return null;
    }
    try {
      const session = normalizeSession(await client.getSession(candidateToken, { signal }), candidateToken);
      if (!session.user) throw new Error('INVALID_SESSION_RESPONSE');
      setState({ status: 'authenticated', error: null, ...session });
      return session;
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      await becomeAnonymous();
      return null;
    }
  }, [becomeAnonymous, client]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    (async () => {
      try {
        const token = await storage.getToken();
        if (!active) return;
        if (!token) {
          await becomeAnonymous();
          return;
        }
        await refreshSession(token, controller.signal);
      } catch (error) {
        if (active && error?.name !== 'AbortError') await becomeAnonymous();
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [becomeAnonymous, refreshSession, storage]);

  const login = useCallback(async (credentialsOrPhone, maybeCode) => {
    const credentials = typeof credentialsOrPhone === 'object'
      ? credentialsOrPhone
      : { phone: credentialsOrPhone, code: maybeCode };
    const session = normalizeSession(await client.login(credentials));
    if (!session.token || !session.user) throw new Error('INVALID_LOGIN_RESPONSE');
    await storage.setToken(session.token);
    setState({ status: 'authenticated', error: null, ...session });
    return session;
  }, [client, storage]);

  const acceptAgreement = useCallback(async (version = stateRef.current.requiredAgreementVersion) => {
    const { token } = stateRef.current;
    if (!token || version == null) throw new Error('AGREEMENT_VERSION_UNAVAILABLE');
    const result = normalizeSession(await client.acceptAgreement(token, version), token);
    const acceptedAgreementVersion =
      result.acceptedAgreementVersion ?? version;
    setState((current) => ({
      ...current,
      acceptedAgreementVersion,
      requiredAgreementVersion: result.requiredAgreementVersion ?? current.requiredAgreementVersion,
      user: result.user || current.user,
      error: null,
    }));
    await asyncStorage.setItem(AGREEMENT_CACHE_KEY, String(acceptedAgreementVersion));
    return result;
  }, [asyncStorage, client]);

  const logout = useCallback(async () => {
    disconnectRealtime();
    const userId = stateRef.current.user?.id;
    try {
      await Promise.all([
        storage.removeToken(),
        clearUserScopedCache(asyncStorage, userId),
      ]);
    } finally {
      if (typeof window !== 'undefined' && window.history?.replaceState) {
        window.history.replaceState({}, '', '/login');
      }
      setState({
        status: 'anonymous',
        token: null,
        user: null,
        requiredAgreementVersion: null,
        acceptedAgreementVersion: null,
        error: null,
      });
    }
  }, [asyncStorage, storage]);

  const updateUser = useCallback((nextUser) => {
    setState((current) => ({
      ...current,
      user: typeof nextUser === 'function' ? nextUser(current.user) : nextUser,
    }));
  }, []);

  const value = useMemo(() => ({
    ...state,
    isAuthenticated: state.status === 'authenticated',
    needsAgreement: state.status === 'authenticated' && hasPendingAgreement(
      state.requiredAgreementVersion,
      state.acceptedAgreementVersion,
    ),
    login,
    logout,
    acceptAgreement,
    refreshSession,
    updateUser,
  }), [acceptAgreement, login, logout, refreshSession, state, updateUser]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}

export { AGREEMENT_CACHE_KEY, clearUserScopedCache, normalizeSession };
