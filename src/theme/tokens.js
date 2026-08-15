import { Platform } from 'react-native';

export const colors = Object.freeze({
  canvas: '#F7F6FA',
  surface: '#FFFFFF',
  surfaceSoft: '#F0EDF7',
  ink: '#25222B',
  inkMuted: '#665F6D',
  inkDisabled: '#AAA4B1',
  primary: '#6554D9',
  primaryPressed: '#5545BF',
  primarySoft: '#EAE6FF',
  support: '#C77D55',
  supportText: '#7A3F24',
  supportSoft: '#FFF0E7',
  success: '#276C56',
  successSoft: '#E4F3ED',
  warning: '#9A6429',
  warningSoft: '#FFF3DF',
  danger: '#A63C3C',
  dangerSoft: '#FBE8E8',
  border: '#E5E1EA',
  focus: '#4030B6',
  white: '#FFFFFF',
});

export const spacing = Object.freeze({
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 40,
  screenGutter: 20,
  contentMax: 680,
});

export const radii = Object.freeze({
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 9999,
});

export const typography = Object.freeze({
  display: { fontSize: 36, fontWeight: '700', lineHeight: 43 },
  title: { fontSize: 24, fontWeight: '700', lineHeight: 31 },
  heading: { fontSize: 18, fontWeight: '600', lineHeight: 25 },
  body: { fontSize: 16, fontWeight: '400', lineHeight: 24 },
  label: { fontSize: 14, fontWeight: '600', lineHeight: 20 },
  meta: { fontSize: 12, fontWeight: '400', lineHeight: 17 },
});

export const touchTarget = Platform.select({ ios: 44, default: 48 });

export const shadows = Object.freeze({
  floating: Platform.select({
    web: { boxShadow: '0 8px 28px rgba(37, 34, 43, 0.10)' },
    default: {
      shadowColor: '#25222B',
      shadowOpacity: 0.1,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 8 },
      elevation: 3,
    },
  }),
});

