import { describe, expect, it } from 'vitest';
import { applyGeneratedJoinery, getDefaultAutoJointRules } from '../auto-drilling';
import { buildCabinetPreset } from '../cabinet-presets';
import { buildCuttingList, buildSheetPlan } from '../cutting-list';
import { buildNcProgram } from '../nc-export';

// Part.thickness — размер по Z, а не толщина плиты: у стоящей боковины это глубина шкафа.
// Раскрой и текстовая выгрузка должны брать наименьший размер детали.
const parts = applyGeneratedJoinery(buildCabinetPreset('wardrobe-2', 'w', { x: 0, y: 0, z: 0 }), getDefaultAutoJointRules());

describe('толщина плиты в раскрое и текстовом экспорте', () => {
  it('в раскрое только 16 и 3 мм', () => {
    const rows = buildCuttingList(parts, 'ru');
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect([16, 3]).toContain(row.thickness);
  });

  it('в плане листов не больше двух групп', () => {
    const groups = buildSheetPlan(buildCuttingList(parts, 'ru'));
    expect(groups.length).toBeLessThanOrEqual(2);
    for (const group of groups) expect([16, 3]).toContain(group.thickness);
  });

  it('в текстовом экспорте T= только 16 и 3', () => {
    const tLines = buildNcProgram(parts).split('\n').map((line) => line.trim()).filter((line) => line.startsWith('T='));
    expect(tLines.length).toBeGreaterThan(0);
    for (const line of tLines) expect(['T=16.000', 'T=3.000']).toContain(line);
  });

  it('текстовый экспорт не выдаёт себя за программу станка', () => {
    expect(buildNcProgram(parts)).not.toContain('Woodmaster');
  });
});
