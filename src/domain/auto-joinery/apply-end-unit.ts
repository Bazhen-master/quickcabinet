// Шаг автоприсадки торцевого стеллажа: треугольные детали на конфирматах к боковине и к задней стойке, стойка — к боковине.
import type { Part, PartFace, Vec3 } from '../part';
import { createDrillOperation, getFaceAxis, type DrillOperation } from '../drill';
import { projectWorldPointToFace } from '../face-coords';
import { type AutoJointRuleDraft, CONFIRMAT_HEAD_DEPTH, CONFIRMAT_HEAD_DIAMETER, CONFIRMAT_THREAD_DEPTH, CONFIRMAT_THREAD_DIAMETER, appendOps, withGeneratedSource } from './core';

/** The screw must stay inside the triangle: plate size across the thread at a hole, mm (thread plus wall to the slope). */
const HOLE_MIN_CROSS_SIZE = CONFIRMAT_THREAD_DEPTH + 20;
const MIN_HOLE_SPACING = 32;

/**
 * Hole positions along a triangle leg, mm from its right-angle end: one at `nearOffset`, one as far towards the sharp end as the plate
 * stays `HOLE_MIN_CROSS_SIZE` across (the other leg shrinks linearly to nothing).
 */
export function getTriangleLegHoleOffsets(leg: number, otherLeg: number, nearOffset: number, farOffset: number) {
  const lastFit = Math.floor(leg * (1 - HOLE_MIN_CROSS_SIZE / Math.max(1, otherLeg)));
  const near = nearOffset;
  const far = Math.min(leg - farOffset, lastFit);
  if (lastFit < near) return [];
  return far >= near + MIN_HOLE_SPACING ? [near, far] : [near];
}

function confirmat(part: Part, face: PartFace, point: Vec3, head: boolean, source: string): DrillOperation {
  const local = projectWorldPointToFace(part, face, point);
  return createDrillOperation({
    source,
    face,
    axis: getFaceAxis(face),
    x: local.x,
    y: local.y,
    diameter: head ? CONFIRMAT_HEAD_DIAMETER : CONFIRMAT_THREAD_DIAMETER,
    depth: head ? Math.min(CONFIRMAT_HEAD_DEPTH, part.width, part.thickness) : CONFIRMAT_THREAD_DEPTH,
    through: false,
    templateName: 'End unit confirmat',
    feature: 'confirmat',
  });
}

export function applyEndUnitJoinery(groupParts: Part[], rules: AutoJointRuleDraft, updates: Map<string, DrillOperation[]>) {
  const side = groupParts.find((part) => part.meta?.role === 'end-unit-side' && part.meta.endUnit);
  const post = groupParts.find((part) => part.meta?.role === 'end-unit-post');
  if (!side || !post) return;
  // +1: the plates run to the left (-X) of the side panel.
  const toCabinet = side.meta!.endUnit!.side === 'left' ? 1 : -1;
  const sideFace: PartFace = toCabinet === 1 ? 'left' : 'right';
  const plateEndFace: PartFace = toCabinet === 1 ? 'right' : 'left';
  const sideInnerX = side.position.x - (toCabinet * side.width) / 2;
  const postFrontZ = post.position.z + post.thickness / 2;

  groupParts.filter((part) => part.meta?.role === 'end-shelf').forEach((plate) => {
    const plateDepth = plate.thickness;
    const plateSpan = plate.width;
    // Into the side panel: along the plate depth from the back (the right-angle end), holes at plate mid-thickness.
    const sideSource = withGeneratedSource(plate, 'end-unit-side', 'confirmat');
    getTriangleLegHoleOffsets(plateDepth, plateSpan, rules.backOffset, rules.frontOffset).forEach((offset) => {
      const point = { x: sideInnerX, y: plate.position.y, z: postFrontZ + offset };
      appendOps(updates, plate.id, [confirmat(plate, plateEndFace, point, false, sideSource)]);
      appendOps(updates, side.id, [confirmat(side, sideFace, point, true, sideSource)]);
    });
    // Into the back post: along the plate span from the side panel.
    const postSource = withGeneratedSource(plate, 'end-unit-post', 'confirmat');
    getTriangleLegHoleOffsets(plateSpan, plateDepth, rules.frontOffset, rules.backOffset).forEach((offset) => {
      const point = { x: sideInnerX - toCabinet * offset, y: plate.position.y, z: postFrontZ };
      appendOps(updates, plate.id, [confirmat(plate, 'back', point, false, postSource)]);
      appendOps(updates, post.id, [confirmat(post, 'front', point, true, postSource)]);
    });
  });

  // The post's end against the side panel, at a third and two thirds of its height, near the wall.
  const postSourceKey = withGeneratedSource(post, 'end-unit-side', 'confirmat');
  const postEndFace: PartFace = toCabinet === 1 ? 'right' : 'left';
  [1 / 3, 2 / 3].forEach((fraction) => {
    const point = { x: sideInnerX, y: post.position.y - post.height / 2 + post.height * fraction, z: post.position.z };
    appendOps(updates, post.id, [confirmat(post, postEndFace, point, false, postSourceKey)]);
    appendOps(updates, side.id, [confirmat(side, sideFace, point, true, postSourceKey)]);
  });
}
