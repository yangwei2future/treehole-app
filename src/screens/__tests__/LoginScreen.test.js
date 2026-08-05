import React from 'react';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import LoginScreen from '../LoginScreen';
import { useSession } from '../../session/SessionContext';

jest.mock('../../session/SessionContext', () => ({ useSession: jest.fn() }));
jest.mock('../../components', () => {
  const React = require('react');
  const { Pressable, Text, TextInput, View } = require('react-native');
  return {
    AppHeader: ({ title, subtitle }) => <View><Text>{title}</Text><Text>{subtitle}</Text></View>,
    AppText: ({ children }) => <Text>{children}</Text>,
    Button: ({ title, onPress, disabled }) => <Pressable accessibilityRole="button" accessibilityLabel={title} disabled={disabled} onPress={onPress}><Text>{title}</Text></Pressable>,
    Card: ({ children }) => <View>{children}</View>,
    Notice: ({ children }) => <Text>{children}</Text>,
    Screen: ({ children }) => <View>{children}</View>,
    TextField: ({ label, ...props }) => <TextInput accessibilityLabel={label} {...props} />,
  };
});

describe('LoginScreen', () => {
  afterEach(async () => { await cleanup(); });

  it('keeps invalid input and shows field guidance without calling login', async () => {
    const login = jest.fn();
    useSession.mockReturnValue({ login });
    const view = await render(<LoginScreen />);
    await act(async () => { fireEvent.changeText(view.getByLabelText('演示手机号'), '123'); });
    await act(async () => { fireEvent.press(view.getByRole('button', { name: '进入演示' })); });
    await waitFor(() => expect(view.getByText('请输入 11 位演示手机号。')).toBeTruthy());
    expect(login).not.toHaveBeenCalled();
  });

  it('submits valid demo credentials once', async () => {
    const login = jest.fn().mockResolvedValue({});
    useSession.mockReturnValue({ login });
    const view = await render(<LoginScreen />);
    await act(async () => { fireEvent.press(view.getByRole('button', { name: '进入演示' })); });
    await waitFor(() => expect(login).toHaveBeenCalledWith({ phone: '13800000001', code: '246810' }));
    expect(login).toHaveBeenCalledTimes(1);
  });
});
