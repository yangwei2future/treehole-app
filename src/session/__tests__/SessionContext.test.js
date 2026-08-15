import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

import { SessionProvider, useSession } from '../SessionContext';

function SessionProbe() {
  const session = useSession();
  return (
    <>
      <Text>{session.status}</Text>
      <Text>{session.user?.nickname || 'no-user'}</Text>
      <Text>{session.needsAgreement ? 'agreement-required' : 'agreement-ready'}</Text>
      <Text onPress={() => session.login({ phone: '13800000001', code: '123456' })}>login</Text>
      <Text onPress={() => session.acceptAgreement()}>accept</Text>
      <Text onPress={() => session.logout()}>logout</Text>
      <Text onPress={() => session.completeRegistration({ age18: true, accepted: true })}>register</Text>
      <Text onPress={() => session.requestDeletion('654321')}>delete</Text>
      <Text onPress={() => session.cancelDeletion('13800000001', '123456')}>recover</Text>
    </>
  );
}

function createStorage(token = null, initialRecovery = null) {
  let value = token;
  let recoveryValue = initialRecovery;
  return {
    getRefreshToken: jest.fn(async () => value),
    setRefreshToken: jest.fn(async (next) => { value = next; }),
    removeRefreshToken: jest.fn(async () => { value = null; }),
    getRecoveryToken: jest.fn(async () => recoveryValue),
    setRecoveryToken: jest.fn(async (next) => { recoveryValue = next; }),
    removeRecoveryToken: jest.fn(async () => { recoveryValue = null; }),
  };
}

const asyncStorage = {
  getItem: jest.fn().mockResolvedValue('installation-test-1'),
  getAllKeys: jest.fn().mockResolvedValue([]),
  multiRemove: jest.fn().mockResolvedValue(undefined),
  setItem: jest.fn().mockResolvedValue(undefined),
};

test('restores from refresh token and keeps access token in memory', async () => {
  const storage = createStorage('stored-token');
  const client = {
    refresh: jest.fn().mockResolvedValue({
      access_token: 'fresh-access', refresh_token: 'rotated-refresh',
      user: { id: '1', nickname: '小林' },
      required_agreement_version: '2',
      accepted_agreement_version: '1',
    }),
    login: jest.fn(),
    acceptAgreement: jest.fn(),
  };
  const view = await render(
    <SessionProvider client={client} storage={storage} asyncStorage={asyncStorage}>
      <SessionProbe />
    </SessionProvider>,
  );

  await waitFor(() => expect(view.getByText('小林')).toBeTruthy());
  expect(view.getByText('agreement-required')).toBeTruthy();
  expect(client.refresh).toHaveBeenCalledWith('stored-token', expect.not.objectContaining({ signal: expect.anything() }));
  expect(storage.setRefreshToken).toHaveBeenCalledWith('rotated-refresh');
});

test('login persists only the refresh token, then agreement and logout update authority', async () => {
  const storage = createStorage();
  const client = {
    getSession: jest.fn(),
    verifyOtp: jest.fn().mockResolvedValue({
      next: 'authenticated', access_token: 'new-access', refresh_token: 'new-refresh',
      user: { id: '2', nickname: '阿禾' },
      required_agreement_version: '3\r',
      accepted_agreement_version: null,
    }),
    acceptAgreement: jest.fn().mockResolvedValue({ accepted_agreement_version: '3' }),
  };
  const view = await render(
    <SessionProvider client={client} storage={storage} asyncStorage={asyncStorage}>
      <SessionProbe />
    </SessionProvider>,
  );
  await waitFor(() => expect(view.getByText('anonymous')).toBeTruthy());

  await act(async () => fireEvent.press(view.getByText('login')));
  await waitFor(() => expect(view.getByText('阿禾')).toBeTruthy());
  expect(storage.setRefreshToken).toHaveBeenCalledWith('new-refresh');
  expect(storage.removeRecoveryToken).toHaveBeenCalled();
  expect(view.getByText('agreement-required')).toBeTruthy();

  await act(async () => fireEvent.press(view.getByText('accept')));
  await waitFor(() => expect(view.getByText('agreement-ready')).toBeTruthy());
  expect(client.acceptAgreement).toHaveBeenCalledWith('new-access', '3');

  await act(async () => fireEvent.press(view.getByText('logout')));
  await waitFor(() => expect(view.getByText('anonymous')).toBeTruthy());
  expect(storage.removeRefreshToken).toHaveBeenCalled();
  expect(storage.removeRecoveryToken).toHaveBeenCalled();
});

test('invalid or expired bootstrap token is cleared without showing protected data', async () => {
  const storage = createStorage('expired-token');
  const client = {
    refresh: jest.fn().mockRejectedValue(Object.assign(new Error('expired'), { status: 401 })),
    login: jest.fn(),
    acceptAgreement: jest.fn(),
  };
  const view = await render(
    <SessionProvider client={client} storage={storage} asyncStorage={asyncStorage}>
      <SessionProbe />
    </SessionProvider>,
  );

  await waitFor(() => expect(view.getByText('anonymous')).toBeTruthy());
  expect(storage.removeRefreshToken).toHaveBeenCalled();
  expect(view.getByText('no-user')).toBeTruthy();
});

test('enters restricted deletion state and restores the same account with OTP', async () => {
  const storage = createStorage();
  const client = {
    verifyOtp: jest.fn().mockResolvedValue({
      access_token:'access', refresh_token:'refresh', user:{ id:'9', nickname:'微雨' },
    }),
    requestDeletion: jest.fn().mockResolvedValue({ status:'pending_deletion', recovery_ticket:'recover-1', deletion_due_at:'2026-08-14T00:00:00.000Z' }),
    cancelDeletion: jest.fn().mockResolvedValue({
      access_token:'new-access', refresh_token:'new-refresh', user:{ id:'9', nickname:'微雨' },
    }),
  };
  const view = await render(<SessionProvider client={client} storage={storage} asyncStorage={asyncStorage}><SessionProbe /></SessionProvider>);
  await waitFor(() => expect(view.getByText('anonymous')).toBeTruthy());
  await act(async () => fireEvent.press(view.getByText('login')));
  await waitFor(() => expect(view.getByText('微雨')).toBeTruthy());
  await act(async () => fireEvent.press(view.getByText('delete')));
  await waitFor(() => expect(view.getByText('pending_deletion')).toBeTruthy());
  expect(storage.setRecoveryToken).toHaveBeenCalledWith('recover-1');
  expect(storage.removeRefreshToken).toHaveBeenCalled();

  await act(async () => fireEvent.press(view.getByText('recover')));
  await waitFor(() => expect(view.getByText('authenticated')).toBeTruthy());
  expect(client.cancelDeletion).toHaveBeenCalledWith('recover-1', '13800000001', '123456', expect.any(String), expect.objectContaining({ idempotencyKey:expect.stringContaining('deletion-cancel:') }));
  expect(storage.removeRecoveryToken).toHaveBeenCalled();
  expect(storage.setRefreshToken).toHaveBeenCalledWith('new-refresh');
});

test('restores only the restricted deletion screen when a recovery ticket exists', async () => {
  const storage = createStorage('stale-refresh', 'recover-stored');
  const client = {
    getDeletionStatus: jest.fn().mockResolvedValue({ status:'pending_deletion', deletion_deadline:'2026-08-14T00:00:00.000Z', recoverable:true }),
    refresh: jest.fn(),
  };
  const view = await render(<SessionProvider client={client} storage={storage} asyncStorage={asyncStorage}><SessionProbe /></SessionProvider>);
  await waitFor(() => expect(view.getByText('pending_deletion')).toBeTruthy());
  expect(client.getDeletionStatus).toHaveBeenCalledWith('recover-stored', 'installation-test-1', expect.objectContaining({ signal:expect.anything() }));
  expect(client.refresh).not.toHaveBeenCalled();
  expect(view.getByText('no-user')).toBeTruthy();
});

test('keeps recovery authority on transient status failures and never falls back to refresh', async () => {
  const storage = createStorage('stale-refresh', 'recover-stored');
  const client = {
    getDeletionStatus: jest.fn().mockRejectedValue(Object.assign(new Error('unavailable'), { status:503, code:'SERVICE_UNAVAILABLE' })),
    refresh: jest.fn(),
  };
  const view = await render(<SessionProvider client={client} storage={storage} asyncStorage={asyncStorage}><SessionProbe /></SessionProvider>);
  await waitFor(() => expect(view.getByText('pending_deletion')).toBeTruthy());
  expect(storage.removeRecoveryToken).not.toHaveBeenCalled();
  expect(client.refresh).not.toHaveBeenCalled();
  expect(view.getByText('no-user')).toBeTruthy();
});

test('clears an explicitly invalid recovery ticket before continuing anonymous restore', async () => {
  const storage = createStorage(null, 'invalid-recovery');
  const client = {
    getDeletionStatus: jest.fn().mockRejectedValue(Object.assign(new Error('invalid'), { status:401, code:'RECOVERY_TICKET_INVALID' })),
  };
  const view = await render(<SessionProvider client={client} storage={storage} asyncStorage={asyncStorage}><SessionProbe /></SessionProvider>);
  await waitFor(() => expect(view.getByText('anonymous')).toBeTruthy());
  expect(storage.removeRecoveryToken).toHaveBeenCalled();
});

test('keeps registration ticket in memory and creates a session only after consent', async () => {
  const storage = createStorage();
  const client = {
    verifyOtp: jest.fn().mockResolvedValue({ next: 'registration', registration_ticket: 'ticket-123' }),
    completeRegistration: jest.fn().mockResolvedValue({
      access_token: 'registered-access', refresh_token: 'registered-refresh',
      user: { id: '3', nickname: '晚风' }, required_agreement_version: '2026-08-04',
      accepted_agreement_version: '2026-08-04',
    }),
  };
  const view = await render(
    <SessionProvider client={client} storage={storage} asyncStorage={asyncStorage}>
      <SessionProbe />
    </SessionProvider>,
  );
  await waitFor(() => expect(view.getByText('anonymous')).toBeTruthy());
  await act(async () => fireEvent.press(view.getByText('login')));
  await waitFor(() => expect(view.getByText('registration')).toBeTruthy());
  expect(storage.setRefreshToken).not.toHaveBeenCalled();

  await act(async () => fireEvent.press(view.getByText('register')));
  await waitFor(() => expect(view.getByText('晚风')).toBeTruthy());
  expect(client.completeRegistration).toHaveBeenCalledWith(expect.objectContaining({
    registrationTicket: 'ticket-123', age18: true,
    userAgreementVersion: '2026-08-04', privacyPolicyVersion: '2026-08-04',
    communityGuidelinesVersion: '2026-08-04',
  }), expect.objectContaining({ idempotencyKey: expect.stringContaining('register:') }));
  expect(storage.setRefreshToken).toHaveBeenCalledWith('registered-refresh');
});
