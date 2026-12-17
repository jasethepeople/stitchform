import { describe, expect, test } from "bun:test";
import { createPatternHistory, HISTORY_LIMIT, recordPatternChange, redoPatternChange, undoPatternChange } from "./pattern-history";
import type { CrochetPattern } from "./pattern";

function makePattern(value: number): CrochetPattern {
  return {
    width: 1,
    height: 1,
    grid: [[value]],
    palette: [{ label: "A", hex: "#000000", stitches: 1 }],
    symbols: [[null]],
    crochetStitch: "single",
  };
}

describe("pattern edit history", () => {
  test("undoes and redoes an edit without losing the current state", () => {
    const original = makePattern(0);
    const changed = makePattern(1);
    const history = recordPatternChange(createPatternHistory(), original, changed);
    const undone = undoPatternChange(history, changed);
    expect(undone?.pattern).toBe(original);
    expect(undone?.history.future).toEqual([changed]);
    const redone = redoPatternChange(undone!.history, original);
    expect(redone?.pattern).toBe(changed);
    expect(redone?.history.past).toEqual([original]);
  });

  test("a new edit clears redo and unchanged edits do not enter history", () => {
    const original = makePattern(0);
    const changed = makePattern(1);
    const undone = undoPatternChange(recordPatternChange(createPatternHistory(), original, changed), changed)!;
    const unchanged = recordPatternChange(undone.history, original, original);
    expect(unchanged).toBe(undone.history);
    const next = makePattern(2);
    expect(recordPatternChange(undone.history, original, next).future).toEqual([]);
  });

  test("keeps a bounded undo and redo history", () => {
    let history = createPatternHistory();
    let current = makePattern(0);
    for (let value = 1; value <= HISTORY_LIMIT + 5; value += 1) {
      const next = makePattern(value);
      history = recordPatternChange(history, current, next);
      current = next;
    }
    expect(history.past).toHaveLength(HISTORY_LIMIT);
    const undone = undoPatternChange(history, current);
    expect(undone?.history.future).toHaveLength(1);
  });
});
