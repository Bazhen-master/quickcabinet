// Торцевой стеллаж — отдельный модуль рядом со шкафом: боковина у шкафа, задняя стойка вдоль стены,
// треугольные дно, полки и крыша между ними (прямой угол во внутреннем заднем углу). Цоколь — дно поднято, планки нет.
import { createId } from '../shared/ids';
import { type Part, createPanelPart } from './part';
import { NAME_SEP } from './cabinet/constants';
import { mergeExistingAndBuiltOperations } from './cabinet/common';

/** Which side of the neighbouring cabinet the stellage stands on; its own side panel faces that cabinet. */
export type EndUnitSide = 'left' | 'right';

export type EndUnitSpec = {
  side: EndUnitSide;
  /** Along the wall, side panel included, mm. */
  width: number;
  height: number;
  depth: number;
  thickness: number;
  /** Shelves between the bottom and the top. */
  shelfCount: number;
  /** Bottom raised above the floor, mm; 0 — the bottom stands on the floor. */
  plinthHeight: number;
};

export type EndUnitState = EndUnitSpec & {
  groupId: string;
  name: string;
  /** X of the side panel's face toward the cabinet, Y of the floor, Z of the unit's centre. */
  anchor: { x: number; y: number; z: number };
};

export const END_UNIT_MIN_WIDTH = 150;
export const END_UNIT_MAX_WIDTH = 800;

export function normalizeEndUnitSpec(spec: EndUnitSpec): EndUnitSpec {
  const thickness = Math.max(10, Math.round(spec.thickness));
  return {
    side: spec.side,
    width: Math.max(END_UNIT_MIN_WIDTH, Math.min(END_UNIT_MAX_WIDTH, Math.round(spec.width))),
    height: Math.max(300, Math.min(2800, Math.round(spec.height))),
    depth: Math.max(150, Math.min(1200, Math.round(spec.depth))),
    thickness,
    shelfCount: Math.max(0, Math.min(12, Math.round(spec.shelfCount))),
    plinthHeight: Math.max(0, Math.min(200, Math.round(spec.plinthHeight))),
  };
}

/** Parts of the stellage, without joinery (applyGeneratedJoinery adds it). */
export function buildEndUnit(input: EndUnitSpec & { name: string; anchor: EndUnitState['anchor']; groupId?: string }): Part[] {
  const spec = normalizeEndUnitSpec(input);
  const { width, height, depth, thickness: t } = spec;
  const groupId = input.groupId ?? createId('end-unit');
  // +1: the stellage grows to the left of the cabinet, its side panel on its right.
  const toCabinet = spec.side === 'left' ? 1 : -1;
  const { anchor } = input;
  const back = anchor.z - depth / 2;
  const sideInnerX = anchor.x - toCabinet * t;
  const span = width - t;
  const spanCenterX = sideInnerX - (toCabinet * span) / 2;
  const name = `${input.name}${NAME_SEP}`;

  const sidePanel = createPanelPart({
    name: `${name}End unit side`,
    width: t,
    height,
    thickness: depth,
    position: { x: anchor.x - (toCabinet * t) / 2, y: anchor.y + height / 2, z: anchor.z },
    meta: { groupId, role: 'end-unit-side', sourceId: 'end-unit:side', endUnit: spec },
  });
  const post = createPanelPart({
    name: `${name}End unit back post`,
    width: span,
    height,
    thickness: t,
    position: { x: spanCenterX, y: anchor.y + height / 2, z: back + t / 2 },
    meta: { groupId, role: 'end-unit-post', sourceId: 'end-unit:post' },
  });
  const bottomY = anchor.y + spec.plinthHeight + t / 2;
  const topY = anchor.y + height - t / 2;
  const step = (topY - bottomY) / (spec.shelfCount + 1);
  const levels = [
    { key: 'bottom', label: 'bottom', y: bottomY },
    ...Array.from({ length: spec.shelfCount }, (_, index) => ({ key: `shelf-${index + 1}`, label: `shelf ${index + 1}`, y: bottomY + step * (index + 1) })),
    { key: 'top', label: 'top', y: topY },
  ];
  const plates = levels.map((level) => createPanelPart({
    name: `${name}End unit ${level.label}`,
    width: span,
    height: t,
    thickness: depth - t,
    position: { x: spanCenterX, y: level.y, z: back + t + (depth - t) / 2 },
    // Right angle in the inner back corner, between the side panel and the post.
    triangle: { rightAngle: toCabinet === 1 ? 'back-right' : 'back-left' },
    meta: { groupId, role: 'end-shelf', sourceId: `end-unit:${level.key}` },
  }));
  return [sidePanel, post, ...plates];
}

export function isEndUnitGroup(parts: Part[]) {
  return parts.some((part) => part.meta?.role === 'end-unit-side' && part.meta.endUnit);
}

export function getEndUnitState(parts: Part[], groupId: string): EndUnitState | null {
  const side = parts.find((part) => part.meta?.groupId === groupId && part.meta?.role === 'end-unit-side' && part.meta.endUnit);
  const spec = side?.meta?.endUnit;
  if (!side || !spec) return null;
  const toCabinet = spec.side === 'left' ? 1 : -1;
  return {
    ...spec,
    groupId,
    name: side.name.split(NAME_SEP)[0] ?? 'End unit',
    anchor: { x: side.position.x + (toCabinet * side.width) / 2, y: side.position.y - side.height / 2, z: side.position.z },
  };
}

/** Rebuilds the stellage from a changed spec: parts keep their ids and manual holes (matched by source id). */
export function rebuildEndUnit(parts: Part[], groupId: string, patch: Partial<EndUnitSpec>): Part[] | null {
  const state = getEndUnitState(parts, groupId);
  if (!state) return null;
  const existing = parts.filter((part) => part.meta?.groupId === groupId);
  const built = buildEndUnit({ ...state, ...patch, name: state.name, anchor: state.anchor, groupId });
  return built.map((part) => {
    const previous = existing.find((item) => item.meta?.sourceId === part.meta?.sourceId);
    return previous ? { ...part, id: previous.id, name: previous.name.startsWith(state.name) ? part.name : previous.name, operations: mergeExistingAndBuiltOperations(previous.operations, part.operations) } : part;
  });
}
