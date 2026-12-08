// Профиль станка: какие инструменты получают отверстия на пласти. Пока один профиль — цех,
// с которого снят эталон 26163; экспорт «Переделки» читает правила отсюда.
import { isDrillOperation, type DrillOperation } from './drill';
import { getPlyFaces, type Part } from './part';

export type PlyToolRule = { tool: string; spindle: number; feed: number };
export type MachineProfile = {
  id: string;
  /** Название для интерфейса. */
  label: string;
  /** Инструмент пласти по диаметру, мм. */
  plyToolByDiameter: Record<number, string>;
  /** Инструмент для меток (глухое отверстие не глубже markMaxDepth). */
  markTool: string;
  markMaxDepth: number;
  /** Инструмент для всех остальных диаметров. */
  defaultPlyTool: string;
};

/** Профиль цеха, с которого снят эталон 26163. Значения менять нельзя: на них стоят тесты сверки. */
export const PROFILE_26163: MachineProfile = {
  id: 'basis-26163',
  label: 'Цех 26163 (Базис)',
  plyToolByDiameter: { 35: 'T8', 15: 'T7' },
  markTool: 'T3',
  markMaxDepth: 2,
  defaultPlyTool: 'T6',
};

/** Инструмент для отверстия на пласти: по диаметру, затем метка по глубине, иначе общий. */
export function getPlyToolForProfile(op: Pick<DrillOperation, 'diameter' | 'depth' | 'through'>, profile: MachineProfile = PROFILE_26163): string {
  const byDiameter = profile.plyToolByDiameter[Math.round(op.diameter)];
  if (byDiameter) return byDiameter;
  return !op.through && op.depth <= profile.markMaxDepth ? profile.markTool : profile.defaultPlyTool;
}

export type ToolWarning = { tool: string; diameters: number[] };

/** Инструменты пласти, которым в проекте достались отверстия разных диаметров. */
export function findMixedDiameterTools(parts: Part[], profile: MachineProfile = PROFILE_26163): ToolWarning[] {
  const diametersByTool = new Map<string, Set<number>>();
  for (const part of parts) {
    if (part.meta?.hidden) continue;
    const plyFaces = getPlyFaces(part);
    for (const op of part.operations) {
      if (!isDrillOperation(op) || !plyFaces.has(op.face)) continue;
      const tool = getPlyToolForProfile(op, profile);
      if (tool === profile.markTool) continue;
      if (!diametersByTool.has(tool)) diametersByTool.set(tool, new Set());
      diametersByTool.get(tool)!.add(op.diameter);
    }
  }
  return [...diametersByTool.entries()]
    .filter(([, diameters]) => diameters.size > 1)
    .map(([tool, diameters]) => ({ tool, diameters: [...diameters].sort((a, b) => a - b) }));
}
