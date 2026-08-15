import React from 'react';
import { AppText, Screen, StatePanel } from '../components';

export default function LaunchScreen() {
  return (
    <Screen contentContainerStyle={{ flex: 1, justifyContent: 'center' }}>
      <AppText variant="title" accessibilityRole="header">Quiet Hollow</AppText>
      <StatePanel state="loading" title="正在准备安静的空间" message="只需片刻。" />
    </Screen>
  );
}
