import { describe, expect, it } from 'vitest';
import { applyGeneratedJoinery, getDefaultAutoJointRules } from '../auto-drilling';
import { buildSimpleCabinet } from '../cabinet-builder';
import { isDrillOperation } from '../drill';
import { createEmptySideJoinery } from '../joinery';
import { getPlyFaces } from '../nc-export';
import { getSheetThickness, type Part } from '../part';

// Отверстие под конфирмат в пласти должно проходить плиту насквозь на любой толщине:
// глухое Ø8×16 на плите 18 мм оставляло 2 мм материала.
const JOINED_ROLES = new Set(['top', 'bottom', 'shelf']);

function build(thickness: number): Part[] {
  const parts = buildSimpleCabinet({
    thickness,
    width: 800,
    height: 720,
    depth: 560,
    shelfCount: 1,
    partitionCount: 0,
    withBackPanel: false,
    withPlinth: false,
    frontMode: 'overlay',
    topMode: 'overlay',
  }).map((part): Part => (JOINED_ROLES.has(part.meta?.role ?? '')
    ? { ...part, meta: { ...part.meta, joinery: { ...createEmptySideJoinery(), left: 'confirmat', right: 'confirmat' } } }
    : part));
  return applyGeneratedJoinery(parts, getDefaultAutoJointRules());
}

describe('конфирмат в пласти — сквозной', () => {
  for (const thickness of [16, 18]) {
    it(`на плите ${thickness} мм`, () => {
      const holes = build(thickness).flatMap((part) => part.operations
        .filter(isDrillOperation)
        .filter((op) => op.feature === 'confirmat' && getPlyFaces(part).has(op.face))
        .map((op) => ({ part, op })));
      expect(holes.length).toBeGreaterThan(0);
      for (const { part, op } of holes) {
        expect(op.through || op.depth >= getSheetThickness(part), `${part.name} ${op.face} ${op.depth}`).toBe(true);
      }
    });
  }
});
