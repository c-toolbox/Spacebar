import { createTheme } from '@mantine/core';

/**
 * The app recreates a dark, full-viewport sound control, so it is dark-only.
 * `primaryColor` drives Mantine components; custom controls (volume slider,
 * progress bar) pick the same accent up via CSS variables.
 */
export const theme = createTheme({
  primaryColor: 'blue'
});
