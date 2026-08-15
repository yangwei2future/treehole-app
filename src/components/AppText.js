import React from 'react';
import { Text } from 'react-native';
import { colors, typography } from '../theme';

export default function AppText({ variant = 'body', color = 'ink', style, children, ...props }) {
  return (
    <Text
      allowFontScaling
      style={[typography[variant] || typography.body, { color: colors[color] || color }, style]}
      {...props}
    >
      {children}
    </Text>
  );
}

