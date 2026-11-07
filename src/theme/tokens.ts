// Shared CocoonTrack design tokens. Do not place private credentials here.
export const colors = {
  primary: '#21372A',
  primarySoft: '#EAF0EA',
  secondary: '#55745D',
  background: '#F6F8F6',
  surface: '#FFFFFF',
  text: '#202720',
  muted: '#6D7A70',
  border: '#E1E6E1',
  faint: '#F0F4F0',
  warning: '#AD754A',
  danger: '#B54F4F',
} as const;

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export const radius = { small: 10, medium: 16, large: 22 } as const;
