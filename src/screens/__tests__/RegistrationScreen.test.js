import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import RegistrationScreen from '../RegistrationScreen';
import { useSession } from '../../session/SessionContext';

jest.mock('../../session/SessionContext', () => ({ useSession: jest.fn() }));
jest.mock('../../components', () => {
  const React = require('react');
  const { Pressable, Text, View } = require('react-native');
  return {
    AppHeader: ({ title, subtitle }) => <View><Text>{title}</Text><Text>{subtitle}</Text></View>,
    AppText: ({ children }) => <Text>{children}</Text>,
    Button: ({ title, onPress, disabled }) => <Pressable accessibilityRole="button" accessibilityLabel={title} disabled={disabled} onPress={onPress}><Text>{title}</Text></Pressable>,
    Card: ({ children }) => <View>{children}</View>,
    Notice: ({ children }) => <Text>{children}</Text>,
    Screen: ({ children }) => <View>{children}</View>,
  };
});

test('requires both registration confirmations before completing', async () => {
  const completeRegistration = jest.fn().mockResolvedValue({});
  useSession.mockReturnValue({ completeRegistration, logout: jest.fn() });
  const view = await render(<RegistrationScreen />);
  const submit = view.getByRole('button', { name: '确认注册' });
  expect(submit.props.accessibilityState?.disabled ?? submit.props.disabled).toBeTruthy();
  await act(async () => fireEvent.press(view.getByText('我确认自己已满 18 周岁')));
  await act(async () => fireEvent.press(view.getByText('我已阅读并同意用户协议、隐私政策和社区规范')));
  await act(async () => fireEvent.press(submit));
  await waitFor(() => expect(completeRegistration).toHaveBeenCalledWith({ age18: true, accepted: true }));
});
