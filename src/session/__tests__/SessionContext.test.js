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
    </>
  );
}

function createStorage(token = null) {
  let value = token;
  return {
    getToken: jest.fn(async () => value),
    setToken: jest.fn(async (next) => { value = next; }),
    removeToken: jest.fn(async () => { value = null; }),
  };
}

const asyncStorage = {
  getAllKeys: jest.fn().mockResolvedValue([]),
  multiRemove: jest.fn().mockResolvedValue(undefined),
  setItem: jest.fn().mockResolvedValue(undefined),
};

test('restores a stored token and uses server agreement versions as authority', async () => {
  const storage = createStorage('stored-token');
  const client = {
    getSession: jest.fn().mockResolvedValue({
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
  expect(client.getSession).toHaveBeenCalledWith('stored-token', expect.objectContaining({ signal: expect.anything() }));
});

test('login persists only the token, then agreement and logout update authority', async () => {
  const storage = createStorage();
  const client = {
    getSession: jest.fn(),
    login: jest.fn().mockResolvedValue({
      token: 'new-token',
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
  expect(storage.setToken).toHaveBeenCalledWith('new-token');
  expect(view.getByText('agreement-required')).toBeTruthy();

  await act(async () => fireEvent.press(view.getByText('accept')));
  await waitFor(() => expect(view.getByText('agreement-ready')).toBeTruthy());
  expect(client.acceptAgreement).toHaveBeenCalledWith('new-token', '3');

  await act(async () => fireEvent.press(view.getByText('logout')));
  await waitFor(() => expect(view.getByText('anonymous')).toBeTruthy());
  expect(storage.removeToken).toHaveBeenCalled();
});

test('invalid or expired bootstrap token is cleared without showing protected data', async () => {
  const storage = createStorage('expired-token');
  const client = {
    getSession: jest.fn().mockRejectedValue(Object.assign(new Error('expired'), { status: 401 })),
    login: jest.fn(),
    acceptAgreement: jest.fn(),
  };
  const view = await render(
    <SessionProvider client={client} storage={storage} asyncStorage={asyncStorage}>
      <SessionProbe />
    </SessionProvider>,
  );

  await waitFor(() => expect(view.getByText('anonymous')).toBeTruthy());
  expect(storage.removeToken).toHaveBeenCalled();
  expect(view.getByText('no-user')).toBeTruthy();
});
