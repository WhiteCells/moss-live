import {defineTheme} from '@astryxdesign/core/theme';
import {neutralTheme} from '@astryxdesign/theme-neutral';

export const mossTheme = defineTheme({
  name: 'moss',
  extends: neutralTheme,
  tokens: {
    '--color-accent': ['#2458e6', '#7aa7ff'],
    '--color-accent-muted': ['#2458e626', '#7aa7ff33'],
    '--color-on-accent': ['#ffffff', '#0a1020'],
    '--color-text-accent': ['#1f4ed8', '#8ab4ff'],
    '--color-icon-accent': ['#2458e6', '#7aa7ff'],
  },
  components: {
    button: {
      base: {
        borderRadius: 'var(--radius-full)',
        fontWeight: 'var(--font-weight-semibold)',
      },
    },
    card: {
      base: {
        borderRadius: 'var(--radius-page)',
      },
    },
  },
});
