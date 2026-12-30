import { BracketTone } from '../../core';

export const BRACKET_TONE_BADGE_CLASSES: Record<BracketTone, string> = {
  cyan: 'bg-cyan-100 dark:bg-cyan-950/80 text-cyan-800 dark:text-cyan-300 border border-cyan-300/40 dark:border-cyan-700/60',
  slate:
    'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300/40 dark:border-slate-600/60',
  teal: 'bg-teal-100 dark:bg-teal-950/80 text-teal-800 dark:text-teal-300 border border-teal-300/40 dark:border-teal-700/60',
  amber:
    'bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border border-amber-300/40 dark:border-amber-700/60',
  orange:
    'bg-orange-100 dark:bg-orange-950/80 text-orange-800 dark:text-orange-300 border border-orange-300/40 dark:border-orange-700/60',
  purple:
    'bg-purple-100 dark:bg-purple-950/80 text-purple-800 dark:text-purple-300 border border-purple-300/40 dark:border-purple-700/60',
};

export const BRACKET_TONE_TEXT_CLASSES: Record<BracketTone, string> = {
  cyan: 'text-cyan-700 dark:text-cyan-400',
  slate: 'text-slate-600 dark:text-slate-400',
  teal: 'text-teal-700 dark:text-teal-400',
  amber: 'text-amber-700 dark:text-amber-400',
  orange: 'text-orange-700 dark:text-orange-400',
  purple: 'text-purple-700 dark:text-purple-400',
};
