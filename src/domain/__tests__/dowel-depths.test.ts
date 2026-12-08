import { describe, expect, it } from 'vitest';
import { applyGeneratedJoinery, getDefaultAutoJointRules } from '../auto-drilling';
import { buildCabinetPreset, type CabinetPresetId } from '../cabinet-presets';
import { isDrillOperation, type DrillOperation } from '../drill';
import { getFacePointWorld } from '../face-coords';
import { getPlyFaces } from '../nc-export';
import { getSheetThickness, type Part } from '../part';

// Шкант Ø8×30: в торец 22, в пласть 12 (не глубже толщины − 4), пара в сумме ≥ 32.
const PRESETS: CabinetPresetId[] = ['wardrobe-2', 'wardrobe-3', 'dresser', 'nightstand', 'tv-stand'];

type Dowel = { part: Part; op: DrillOperation; ply: boolean; world: ReturnType<typeof getFacePointWorld> };

function dowels(parts: Part[]): Dowel[] {
  return parts.flatMap((part) => part.operations
    .filter(isDrillOperation)
    .filter((op) => op.feature === 'dowel')
    .map((op) => ({ part, op, ply: getPlyFaces(part).has(op.face), world: getFacePointWorld(part, op.face, op) })));
}

const distance = (a: Dowel['world'], b: Dowel['world']) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe('глубины под шкант', () => {
  for (const id of PRESETS) {
    it(id, () => {
      const parts = applyGeneratedJoinery(buildCabinetPreset(id, id, { x: 0, y: 0, z: 0 }), getDefaultAutoJointRules());
      const all = dowels(parts);
      const edge = all.filter((dowel) => !dowel.ply);
      const ply = all.filter((dowel) => dowel.ply);
      expect(edge.length).toBeGreaterThan(0);

      for (const dowel of ply) {
        expect(dowel.op.depth, `${dowel.part.name} ${dowel.op.face}`).toBeLessThanOrEqual(getSheetThickness(dowel.part) - 4);
      }
      for (const dowel of edge) {
        const mate = ply.find((other) => other.part.id !== dowel.part.id && distance(other.world, dowel.world) < 1);
        const label = `${dowel.part.name} ${dowel.op.face} (${dowel.op.x}, ${dowel.op.y})`;
        expect(mate, `нет пары: ${label}`).toBeDefined();
        expect(dowel.op.depth + mate!.op.depth, label).toBeGreaterThanOrEqual(32);
      }
    });
  }
});
