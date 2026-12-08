import { describe, expect, it } from 'vitest';
import { getDefaultAutoJointRules } from '../auto-drilling';
import {
  buildSimpleCabinet,
  getCabinetModuleState,
  getCabinetOpenings,
  rebuildCabinetGroup,
  setFrontOnOpening,
  toOpeningRef,
} from '../cabinet-builder';
import { isDrillOperation } from '../drill';
import { getFacePointWorld } from '../face-coords';
import type { Part } from '../part';

// Чашки петель Ø35 на низком фасаде не должны накладываться: между центрами не меньше 64
// (или одна петля, если две не помещаются). Обычные фасады остаются как были.
const rules = getDefaultAutoJointRules();

function doorParts(height: number): { door: Part; parts: Part[] } {
  const base = buildSimpleCabinet({ width: 420, height, depth: 319, thickness: 16, shelfCount: 0, partitionCount: 0, withFronts: false, withPlinth: false });
  const groupId = base[0]!.meta!.groupId!;
  const [opening] = getCabinetOpenings(base, groupId);
  const layout = setFrontOnOpening(base, groupId, toOpeningRef(opening!, opening!), { kind: 'door', hinge: 'right' })!;
  const { groupId: _, ...draft } = getCabinetModuleState(base, groupId)!;
  const parts = rebuildCabinetGroup(base, groupId, { ...draft, layout }, rules);
  const door = parts.find((part) => part.meta?.role === 'front-left' || part.meta?.role === 'front-right')!;
  return { door, parts };
}

/** Центры чашек вдоль высоты двери, от верхнего торца. */
function cupCenters(door: Part) {
  return door.operations
    .filter(isDrillOperation)
    .filter((op) => op.feature === 'hinge-cup' && op.diameter === 35)
    .map((op) => op.y)
    .sort((a, b) => a - b);
}

describe('петли на низких фасадах', () => {
  it('дверь 192 мм: две чашки не ближе 64 или одна', () => {
    const { door } = doorParts(194);
    expect(door.height).toBe(192);
    const centers = cupCenters(door);
    expect(centers.length).toBeGreaterThanOrEqual(1);
    expect(centers.length).toBeLessThanOrEqual(2);
    if (centers.length === 2) expect(centers[1]! - centers[0]!).toBeGreaterThanOrEqual(64);
  });

  it('дверь 192 мм: метки планки стоят парами вокруг каждой чашки', () => {
    const { door, parts } = doorParts(194);
    const cupsWorldY = door.operations
      .filter(isDrillOperation)
      .filter((op) => op.feature === 'hinge-cup')
      .map((op) => getFacePointWorld(door, op.face, op).y)
      .sort((a, b) => a - b);
    const marksWorldY = parts.flatMap((part) => part.operations
      .filter(isDrillOperation)
      .filter((op) => op.feature === 'hinge-plate')
      .map((op) => getFacePointWorld(part, op.face, op).y))
      .sort((a, b) => a - b);
    expect(marksWorldY).toHaveLength(cupsWorldY.length * 2);
    cupsWorldY.forEach((cupY, index) => {
      expect(marksWorldY[index * 2]!).toBeCloseTo(cupY - 16);
      expect(marksWorldY[index * 2 + 1]!).toBeCloseTo(cupY + 16);
    });
  });

  it('дверь 700 мм: чашки там же, где до правки', () => {
    const { door } = doorParts(702);
    expect(door.height).toBe(700);
    // Записано до правки (2026-12-09): 80 от верха, 82 от низа вровень с дном.
    expect(cupCenters(door)).toEqual([80, 618]);
  });
});
