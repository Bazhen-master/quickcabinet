import { describe, expect, it } from 'vitest';
import { applyGeneratedJoinery, getDefaultAutoJointRules } from '../auto-drilling';
import { getTriangleLegHoleOffsets } from '../auto-joinery/apply-end-unit';
import { buildSimpleCabinet } from '../cabinet-builder';
import { isDrillOperation } from '../drill';
import { getDrillConflictIds } from '../drill-spacing';
import { buildEndUnit, getEndUnitState, rebuildEndUnit, type EndUnitSpec } from '../end-unit';
import { getFacePointWorld } from '../face-coords';
import { boundsIntersect, getBounds } from '../geometry';
import { buildPeredelkaPrograms } from '../peredelka-nc';
import type { Part } from '../part';

const rules = getDefaultAutoJointRules();
const SPEC: EndUnitSpec = { side: 'left', width: 350, height: 2000, depth: 560, thickness: 16, shelfCount: 3, plinthHeight: 80 };

function createUnit(spec: Partial<EndUnitSpec> = {}) {
  return applyGeneratedJoinery(buildEndUnit({ ...SPEC, ...spec, name: 'Unit', anchor: { x: -500, y: 0, z: 0 } }), rules);
}

const byRole = (parts: Part[], role: string) => parts.filter((part) => part.meta?.role === role);

describe('end unit (triangular stellage)', () => {
  it('stands as its own module: side panel at the anchor, back post along the wall, triangles in the inner back corner', () => {
    for (const side of ['left', 'right'] as const) {
      const parts = createUnit({ side });
      const [sidePanel] = byRole(parts, 'end-unit-side');
      const [post] = byRole(parts, 'end-unit-post');
      const plates = byRole(parts, 'end-shelf');
      expect(plates).toHaveLength(SPEC.shelfCount + 2);
      // The side panel's face towards the cabinet is the anchor; the unit grows away from the cabinet.
      const faceTowardCabinet = side === 'left' ? sidePanel!.position.x + sidePanel!.width / 2 : sidePanel!.position.x - sidePanel!.width / 2;
      expect(faceTowardCabinet).toBeCloseTo(-500, 3);
      const all = getBounds(parts);
      expect(all.maxX - all.minX).toBeCloseTo(SPEC.width, 3);
      expect(all.maxY - all.minY).toBeCloseTo(SPEC.height, 3);
      expect(all.maxZ - all.minZ).toBeCloseTo(SPEC.depth, 3);
      expect(post!.position.z - post!.thickness / 2).toBeCloseTo(-SPEC.depth / 2, 3);
      const sorted = [...plates].sort((a, b) => a.position.y - b.position.y);
      expect(sorted[0]!.position.y - sorted[0]!.height / 2).toBeCloseTo(SPEC.plinthHeight, 3);
      // Top flush with the unit's height, like a cabinet top.
      expect(sorted[sorted.length - 1]!.position.y + sorted[sorted.length - 1]!.height / 2).toBeCloseTo(SPEC.height, 3);
      for (const plate of plates) expect(plate.triangle?.rightAngle).toBe(side === 'left' ? 'back-right' : 'back-left');
      // No panel cuts into another.
      for (const plate of plates) {
        expect(boundsIntersect(getBounds([plate]), getBounds([sidePanel!])), plate.name).toBe(false);
        expect(boundsIntersect(getBounds([plate]), getBounds([post!])), plate.name).toBe(false);
      }
      expect(boundsIntersect(getBounds([post!]), getBounds([sidePanel!]))).toBe(false);
    }
  });

  it('confirmats pair up with the side panel and the post, stay inside the triangle and do not collide', () => {
    for (const side of ['left', 'right'] as const) {
      const parts = createUnit({ side });
      const hosts = [...byRole(parts, 'end-unit-side'), ...byRole(parts, 'end-unit-post')];
      for (const plate of byRole(parts, 'end-shelf')) {
        const ops = plate.operations.filter(isDrillOperation);
        expect(ops.length, plate.name).toBeGreaterThanOrEqual(3);
        for (const op of ops) {
          const world = getFacePointWorld(plate, op.face, op);
          // Across the thread the plate is at least thread + 20 wide: measure the other leg at this point.
          const fromSide = side === 'left' ? plate.position.x + plate.width / 2 - world.x : world.x - (plate.position.x - plate.width / 2);
          const fromBack = world.z - (plate.position.z - plate.thickness / 2);
          const depthHere = plate.thickness * (1 - fromSide / plate.width);
          const spanHere = plate.width * (1 - fromBack / plate.thickness);
          expect(op.face === 'back' ? depthHere : spanHere, `${plate.name} ${op.face}`).toBeGreaterThanOrEqual(70 - 0.5);
          const mate = hosts.flatMap((host) => host.operations.filter(isDrillOperation).map((hostOp) => getFacePointWorld(host, hostOp.face, hostOp)))
            .find((point) => Math.abs(point.x - world.x) < 0.5 && Math.abs(point.y - world.y) < 0.5 && Math.abs(point.z - world.z) < 0.5);
          expect(mate, `${plate.name} ${op.face}`).toBeDefined();
        }
      }
      expect(byRole(parts, 'end-unit-post')[0]!.operations.filter(isDrillOperation).length).toBeGreaterThan(0);
      expect(parts.filter((part) => getDrillConflictIds(part).length > 0).map((part) => part.name)).toEqual([]);
    }
  });

  it('the far hole moves towards the right angle as the other leg gets short', () => {
    expect(getTriangleLegHoleOffsets(544, 334, 64, 64)).toEqual([64, 429]);
    expect(getTriangleLegHoleOffsets(334, 544, 64, 64)).toEqual([64, 270]);
    expect(getTriangleLegHoleOffsets(544, 150, 64, 64)).toEqual([64, 290]);
  });

  it('rebuilds from a changed spec keeping part ids and manual holes, and keeps its joinery next to a cabinet', () => {
    const unit = createUnit();
    const groupId = unit[0]!.meta!.groupId!;
    const post = byRole(unit, 'end-unit-post')[0]!;
    const manual = { ...post, operations: [...post.operations, { id: 'manual-1', type: 'drill' as const, source: 'manual', face: 'front' as const, axis: { x: 0, y: 0, z: -1 }, x: 100, y: 100, diameter: 5, depth: 10, through: false }] };
    const withManual = unit.map((part) => (part.id === post.id ? manual : part));
    const rebuilt = applyGeneratedJoinery(rebuildEndUnit(withManual, groupId, { shelfCount: 1, width: 400 })!, rules);
    expect(byRole(rebuilt, 'end-shelf')).toHaveLength(3);
    const rebuiltPost = byRole(rebuilt, 'end-unit-post')[0]!;
    expect(rebuiltPost.id).toBe(post.id);
    expect(rebuiltPost.operations.some((op) => op.id === 'manual-1')).toBe(true);
    expect(getEndUnitState(rebuilt, groupId)).toMatchObject({ width: 400, shelfCount: 1, anchor: { x: -500 } });

    const cabinet = buildSimpleCabinet({ width: 1000, height: 2000, depth: 560, thickness: 16, shelfCount: 2, position: { x: 0, y: 0, z: 0 } });
    const project = applyGeneratedJoinery([...cabinet, ...rebuilt], rules);
    const again = byRole(project, 'end-shelf');
    expect(again.every((plate) => plate.operations.length > 0)).toBe(true);
  });

  it('«переделка» cuts the triangle', () => {
    const plate = byRole(createUnit(), 'end-shelf')[0]!;
    expect(buildPeredelkaPrograms(plate).front.contour).toHaveLength(3);
  });
});
