import React from 'react';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import PendingDeletionScreen from '../PendingDeletionScreen';
import AccountDeletionScreen from '../AccountDeletionScreen';
import { useSession } from '../../session/SessionContext';

jest.mock('../../session/SessionContext', () => ({ useSession:jest.fn() }));
jest.mock('../../components', () => {
  const React = require('react');
  const { Pressable, Text, TextInput, View } = require('react-native');
  return {
    AppHeader:({ title, subtitle }) => <View><Text>{title}</Text><Text>{subtitle}</Text></View>,
    AppText:({ children }) => <Text>{children}</Text>,
    Button:({ title, onPress, disabled }) => <Pressable accessibilityRole="button" accessibilityLabel={title} disabled={disabled} onPress={onPress}><Text>{title}</Text></Pressable>,
    Card:({ children }) => <View>{children}</View>,
    Notice:({ children }) => <Text>{children}</Text>,
    Screen:({ children }) => <View>{children}</View>,
    TextField:({ label, action, ...props }) => <>{action}<TextInput accessibilityLabel={label} {...props} /></>,
  };
});

afterEach(async () => { await cleanup(); });

test('deletion requires explicit impact acknowledgement before submitting OTP', async () => {
  const requestDeletion = jest.fn();
  useSession.mockReturnValue({ requestDeletionCode:jest.fn(), requestDeletion });
  const view = await render(<AccountDeletionScreen navigation={{ goBack:jest.fn() }} />);
  await act(async () => fireEvent.changeText(view.getByLabelText('验证码'), '123456'));
  await act(async () => fireEvent.press(view.getByRole('button', { name:'申请注销账号' })));
  expect(requestDeletion).not.toHaveBeenCalled();
  expect(view.getByText('请先确认你了解注销后的影响。')).toBeTruthy();
  await act(async () => fireEvent.press(view.getByRole('button', { name:'我已了解注销影响' })));
  await act(async () => fireEvent.press(view.getByRole('button', { name:'申请注销账号' })));
  await waitFor(() => expect(requestDeletion).toHaveBeenCalledWith('123456'));
});

test('recovery binds the original phone and OTP', async () => {
  const cancelDeletion = jest.fn().mockResolvedValue({});
  useSession.mockReturnValue({ deletionRecoverable:true, deletionDueAt:'2026-08-14T00:00:00.000Z', requestRecoveryCode:jest.fn(), cancelDeletion });
  const view = await render(<PendingDeletionScreen />);
  await act(async () => fireEvent.changeText(view.getByLabelText('原手机号'), '13800000001'));
  await act(async () => fireEvent.changeText(view.getByLabelText('恢复验证码'), '654321'));
  await act(async () => fireEvent.press(view.getByRole('button', { name:'恢复我的账号' })));
  await waitFor(() => expect(cancelDeletion).toHaveBeenCalledWith('13800000001', '654321'));
});
