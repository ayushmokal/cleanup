import type { Level } from './heat';

export const color = {
  blue: '#1212E0',
  ink: '#1B1D4D',
  inkSoft: '#555984',
  white: '#FFFFFF',
  haze: '#EEF0FC',
  danger: '#B81F0E',
};

export const LEVELS: Record<Level, { label: string; fill: string; edge: string }> = {
  reported: { label: 'Reported', fill: '#FFD63D', edge: '#E0A800' },
  warm: { label: 'Heating up', fill: '#FF9330', edge: '#DB6A00' },
  hot: { label: 'Hot', fill: '#F0402B', edge: '#B81F0E' },
  clean: { label: 'Cleaned', fill: '#3CC877', edge: '#1C9651' },
};
