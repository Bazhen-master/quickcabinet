import { describe, expect, it } from 'vitest';
import { applyGeneratedJoinery, getDefaultAutoJointRules } from '../auto-drilling';
import { buildSimpleCabinet } from '../cabinet-builder';
import { createEmptySideJoinery } from '../joinery';
import { findMixedDiameterTools, getPlyToolForProfile, PROFILE_26163 } from '../machine-profile';
import { createPanelPart, type Part } from '../part';

// В цехе 26163 шток эксцентрика Ø5 и шкант Ø8 на пласти сверлит один T6 — это нужно показать.
describe('профиль станка 26163', () => {
  it('правило инструмента пласти — как в эталоне', () => {
    expect(getPlyToolForProfile({ diameter: 35, depth: 12, through: false })).toBe('T8');
    expect(getPlyToolForProfile({ diameter: 15, depth: 12, through: false })).toBe('T7');
    expect(getPlyToolForProfile({ diameter: 3, depth: 2, through: false })).toBe('T3');
    expect(getPlyToolForProfile({ diameter: 3, depth: 2, through: true })).toBe('T6');
    expect(getPlyToolForProfile({ diameter: 8, depth: 12, through: false }, PROFILE_26163)).toBe('T6');
  });

  it('корпус на эксцентриках: T6 получает Ø5 и Ø8', () => {
    const parts = buildSimpleCabinet({
      width: 800, height: 720, depth: 560, thickness: 16, shelfCount: 0, partitionCount: 0,
      withBackPanel: false, withPlinth: false, frontMode: 'overlay', topMode: 'overlay',
    }).map((part): Part => (part.meta?.role === 'top' || part.meta?.role === 'bottom'
      ? { ...part, meta: { ...part.meta, joinery: { ...createEmptySideJoinery(), left: 'minifix-dowel', right: 'minifix-dowel' } } }
      : part));
    const warnings = findMixedDiameterTools(applyGeneratedJoinery(parts, getDefaultAutoJointRules()));
    const t6 = warnings.find((warning) => warning.tool === 'T6');
    expect(t6).toBeDefined();
    expect(t6!.diameters).toEqual(expect.arrayContaining([5, 8]));
    expect(t6!.diameters).toEqual([...t6!.diameters].sort((a, b) => a - b));
  });

  it('деталь без отверстий — без предупреждений', () => {
    expect(findMixedDiameterTools([createPanelPart({ width: 400, height: 16, thickness: 300 })])).toEqual([]);
  });
});
