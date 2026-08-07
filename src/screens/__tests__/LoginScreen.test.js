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
    TextField: ({ label, action, ...props }) => <>{action}<TextInput accessibilityLabel={label} {...props} /></>,
  };
});

describe('LoginScreen', () => {
  afterEach(async () => { await cleanup(); });

  it('keeps invalid input and shows field guidance without calling login', async () => {
    const login = jest.fn();
    const requestLoginCode = jest.fn();
    useSession.mockReturnValue({ login, requestLoginCode });
    const view = await render(<LoginScreen />);
    await act(async () => { fireEvent.changeText(view.getByLabelText('手机号'), '123'); });
    await act(async () => { fireEvent.press(view.getByRole('button', { name: '登录 / 注册' })); });
    await waitFor(() => expect(view.getByText('请输入 11 位手机号。')).toBeTruthy());
    expect(login).not.toHaveBeenCalled();
  });

  it('requests and submits a random development code once', async () => {
    const login = jest.fn().mockResolvedValue({});
    const requestLoginCode = jest.fn().mockResolvedValue({ debugCode:'654321', expiresIn:300 });
    useSession.mockReturnValue({ login, requestLoginCode });
    const view = await render(<LoginScreen />);
    await act(async () => { fireEvent.press(view.getByRole('button', { name: '获取验证码' })); });
    await waitFor(() => expect(view.getByText('本次验证码：654321，5 分钟内有效且只能使用一次。')).toBeTruthy());
    await act(async () => { fireEvent.press(view.getByRole('button', { name: '登录 / 注册' })); });
    await waitFor(() => expect(login).toHaveBeenCalledWith({ phone: '13800000001', code: '654321' }));
    expect(login).toHaveBeenCalledTimes(1);
  });

  it('ignores duplicate native presses while a code request is in flight', async () => {
    let resolveRequest;
    const requestLoginCode = jest.fn(() => new Promise((resolve) => { resolveRequest = resolve; }));
    useSession.mockReturnValue({ login: jest.fn(), requestLoginCode });
    const view = await render(<LoginScreen />);
    const button = view.getByRole('button', { name: '获取验证码' });

    await act(async () => {
      fireEvent.press(button);
      fireEvent.press(button);
    });
    expect(requestLoginCode).toHaveBeenCalledTimes(1);

    await act(async () => { resolveRequest({ debugCode:'123456', expiresIn:300 }); });
    await waitFor(() => expect(view.getByText('本次验证码：123456，5 分钟内有效且只能使用一次。')).toBeTruthy());
  });
});
