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
    </>
  );
}

function createStorage(token = null) {
  let value = token;
  return {
    getRefreshToken: jest.fn(async () => value),
    setRefreshToken: jest.fn(async (next) => { value = next; }),
    removeRefreshToken: jest.fn(async () => { value = null; }),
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
      required_agreement_version: '3',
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
  expect(view.getByText('agreement-required')).toBeTruthy();

  await act(async () => fireEvent.press(view.getByText('accept')));
  await waitFor(() => expect(view.getByText('agreement-ready')).toBeTruthy());
  expect(client.acceptAgreement).toHaveBeenCalledWith('new-access', '3');

  await act(async () => fireEvent.press(view.getByText('logout')));
  await waitFor(() => expect(view.getByText('anonymous')).toBeTruthy());
  expect(storage.removeRefreshToken).toHaveBeenCalled();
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
