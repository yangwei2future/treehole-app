import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { Button, Chip, StatePanel } from '..';

test('renders Quiet Hollow states and an accessible recovery action', async () => {
  const onRetry = jest.fn();
  const view = await render(
    <StatePanel state="error" actionLabel="重新连接" onAction={onRetry} />,
  );

  expect(view.getByText('没有连上服务')).toBeTruthy();
  fireEvent.press(view.getByRole('button', { name: '重新连接' }));
  expect(onRetry).toHaveBeenCalledTimes(1);
});

test('button and chip expose pending and selected semantics', async () => {
  const onPress = jest.fn();
  const view = await render(
    <>
      <Button title="投递" pending onPress={onPress} />
      <Chip label="关系" selected onPress={onPress} />
    </>,
  );

  const button = view.getByRole('button', { name: '投递' });
  expect(button.props.accessibilityState).toEqual(expect.objectContaining({ busy: true, disabled: true }));
  fireEvent.press(button);
  expect(onPress).not.toHaveBeenCalled();
  expect(view.getByRole('button', { name: '关系，已选中' }).props.accessibilityState.selected).toBe(true);
});
