import type { CrochetPattern } from "./pattern";

export const HISTORY_LIMIT = 30;

export type PatternHistory = {
  past: CrochetPattern[];
  future: CrochetPattern[];
};

export function createPatternHistory(): PatternHistory {
  return { past: [], future: [] };
}

export function recordPatternChange(
  history: PatternHistory,
  current: CrochetPattern | null,
  next: CrochetPattern,
): PatternHistory {
  if (!current || current === next) return history;
  return {
    past: [...history.past.slice(-(HISTORY_LIMIT - 1)), current],
    future: [],
  };
}

export function undoPatternChange(history: PatternHistory, current: CrochetPattern | null) {
  const previous = history.past.at(-1);
  if (!previous || !current) return null;
  return {
    pattern: previous,
    history: {
      past: history.past.slice(0, -1),
      future: [...history.future.slice(-(HISTORY_LIMIT - 1)), current],
    },
  };
}

export function redoPatternChange(history: PatternHistory, current: CrochetPattern | null) {
  const next = history.future.at(-1);
  if (!next || !current) return null;
  return {
    pattern: next,
    history: {
      past: [...history.past.slice(-(HISTORY_LIMIT - 1)), current],
      future: history.future.slice(0, -1),
    },
  };
}
