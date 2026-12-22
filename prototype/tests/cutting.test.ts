import { describe, expect, it } from 'vitest';
import {
  countSawPasses,
  createCuttingPlan,
  placePart,
  summarizeCuttingPlan,
  undoLastPlacement,
  usableSheetSize,
  type CutPart,
  type CuttingPlan,
  type PlacementRequest,
} from '../src/core/cutting';
import { PROTOTYPE_SHEET, cabinetParts } from '../src/data';

function placed(plan: CuttingPlan, request: PlacementRequest): CuttingPlan {
  const result = placePart(plan, request);
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
  return result.plan;
}

function oneCabinetPlan(): CuttingPlan {
  let plan = createCuttingPlan(cabinetParts(1), PROTOTYPE_SHEET);
  plan = placed(plan, { partId: 'facade', instance: 0, rotated: false });
  plan = placed(plan, { partId: 'side', instance: 0, rotated: false, stripIndex: 0 });
  plan = placed(plan, { partId: 'side', instance: 1, rotated: false, stripIndex: 0 });
  plan = placed(plan, { partId: 'bottom', instance: 0, rotated: false, stripIndex: 0 });
  plan = placed(plan, { partId: 'shelf', instance: 0, rotated: false });
  plan = placed(plan, { partId: 'rail', instance: 0, rotated: false, stripIndex: 1 });
  plan = placed(plan, { partId: 'rail', instance: 1, rotated: false, stripIndex: 1 });
  return plan;
}

function twoCabinetPlan(): CuttingPlan {
  let plan = createCuttingPlan(cabinetParts(2), PROTOTYPE_SHEET);
  plan = placed(plan, { partId: 'facade', instance: 0, rotated: false });
  plan = placed(plan, { partId: 'facade', instance: 1, rotated: false, stripIndex: 0 });
  plan = placed(plan, { partId: 'side', instance: 0, rotated: false, stripIndex: 0 });
  plan = placed(plan, { partId: 'bottom', instance: 0, rotated: false, stripIndex: 0 });

  plan = placed(plan, { partId: 'side', instance: 1, rotated: false });
  plan = placed(plan, { partId: 'side', instance: 2, rotated: false, stripIndex: 1 });
  plan = placed(plan, { partId: 'side', instance: 3, rotated: false, stripIndex: 1 });
  plan = placed(plan, { partId: 'bottom', instance: 1, rotated: false, stripIndex: 1 });

  plan = placed(plan, { partId: 'shelf', instance: 0, rotated: false });
  plan = placed(plan, { partId: 'shelf', instance: 1, rotated: false, stripIndex: 2 });
  plan = placed(plan, { partId: 'rail', instance: 0, rotated: false, stripIndex: 2 });
  plan = placed(plan, { partId: 'rail', instance: 1, rotated: false, stripIndex: 2 });

  plan = placed(plan, { partId: 'rail', instance: 2, rotated: false });
  plan = placed(plan, { partId: 'rail', instance: 3, rotated: false, stripIndex: 3 });
  return plan;
}

describe('cutting core', () => {
  it('calculates the usable sheet after trimming all four edges', () => {
    expect(usableSheetSize(PROTOTYPE_SHEET)).toEqual({ width: 2780, height: 2050 });
  });

  it('starts strips top-to-bottom and places parts left-to-right with kerf', () => {
    let plan = createCuttingPlan(cabinetParts(1), PROTOTYPE_SHEET);
    plan = placed(plan, { partId: 'facade', instance: 0, rotated: false });
    plan = placed(plan, { partId: 'side', instance: 0, rotated: false, stripIndex: 0 });
    plan = placed(plan, { partId: 'shelf', instance: 0, rotated: false });

    expect(plan.strips[0]?.height).toBe(594);
    expect(plan.strips[0]?.placements[1]).toMatchObject({ x: 718, y: 0 });
    expect(plan.strips[1]).toMatchObject({ y: 598, height: 540 });
  });

  it('does not mutate the previous plan', () => {
    const original = createCuttingPlan(cabinetParts(1), PROTOTYPE_SHEET);
    const next = placed(original, { partId: 'side', instance: 0, rotated: false });
    expect(original.strips).toHaveLength(0);
    expect(next.strips).toHaveLength(1);
    expect(next.placementOrder).toEqual([{ partId: 'side', instance: 0 }]);
  });

  it('rejects a duplicate instance', () => {
    let plan = createCuttingPlan(cabinetParts(1), PROTOTYPE_SHEET);
    plan = placed(plan, { partId: 'side', instance: 0, rotated: false });
    const result = placePart(plan, {
      partId: 'side',
      instance: 0,
      rotated: false,
      stripIndex: 0,
    });
    expect(result).toMatchObject({ ok: false, code: 'ALREADY_PLACED' });
  });

  it('rejects a part that is wider than the strip', () => {
    let plan = createCuttingPlan(cabinetParts(1), PROTOTYPE_SHEET);
    plan = placed(plan, { partId: 'rail', instance: 0, rotated: false });
    const result = placePart(plan, {
      partId: 'side',
      instance: 0,
      rotated: false,
      stripIndex: 0,
    });
    expect(result).toMatchObject({ ok: false, code: 'PART_TOO_TALL' });
  });

  it('enforces rotation restrictions', () => {
    const plan = createCuttingPlan(
      [{ id: 'grain_part', width: 800, height: 300, quantity: 1, canRotate: false }],
      PROTOTYPE_SHEET,
    );
    const result = placePart(plan, { partId: 'grain_part', instance: 0, rotated: true });
    expect(result).toMatchObject({ ok: false, code: 'ROTATION_FORBIDDEN' });
  });

  it('completes the one-cabinet challenge with an excellent useful remainder', () => {
    const summary = summarizeCuttingPlan(oneCabinetPlan());
    expect(summary.complete).toBe(true);
    expect(summary.remaining).toEqual([]);
    expect(summary.utilizationPercent).toBeCloseTo(34.54, 1);
    expect(summary.largestUsefulOffcut).toMatchObject({
      source: 'sheet_tail',
      width: 2780,
      height: 908,
      areaMm2: 2_524_240,
    });
  });

  it('counts strip cuts, crosscuts and width trims', () => {
    const plan = oneCabinetPlan();
    expect(countSawPasses(plan)).toBe(14);
  });

  it('fits the two-cabinet challenge on one clean sheet', () => {
    const summary = summarizeCuttingPlan(twoCabinetPlan());
    expect(summary.complete).toBe(true);
    expect(summary.remaining).toEqual([]);
    expect(summary.utilizationPercent).toBeCloseTo(69.08, 1);
    expect(summary.largestUsefulOffcut).toMatchObject({
      source: 'sheet_tail',
      width: 2780,
      height: 240,
      areaMm2: 667_200,
    });
    expect(summary.sawPasses).toBe(22);
  });

  it('undoes the latest placement and removes an empty latest strip', () => {
    const plan = oneCabinetPlan();
    const once = undoLastPlacement(plan);
    const twice = undoLastPlacement(once);
    const thrice = undoLastPlacement(twice);
    expect(once.strips[1]?.placements).toHaveLength(2);
    expect(twice.strips[1]?.placements).toHaveLength(1);
    expect(thrice.strips).toHaveLength(1);
    expect(summarizeCuttingPlan(thrice).complete).toBe(false);
  });

  it('undoes the latest action even when it targeted an earlier strip', () => {
    const parts: readonly CutPart[] = [
      { id: 'panel', width: 100, height: 100, quantity: 3, canRotate: true },
    ];
    let plan = createCuttingPlan(parts, PROTOTYPE_SHEET);
    plan = placed(plan, { partId: 'panel', instance: 0, rotated: false });
    plan = placed(plan, { partId: 'panel', instance: 1, rotated: false });
    plan = placed(plan, {
      partId: 'panel',
      instance: 2,
      rotated: false,
      stripIndex: 0,
    });

    const undone = undoLastPlacement(plan);
    expect(undone.strips).toHaveLength(2);
    expect(undone.strips[0]?.placements.map((item) => item.instance)).toEqual([0]);
    expect(undone.strips[1]?.placements.map((item) => item.instance)).toEqual([1]);
    expect(undone.placementOrder).toEqual([
      { partId: 'panel', instance: 0 },
      { partId: 'panel', instance: 1 },
    ]);
  });

  it('accepts exact fits and does not count cuts at sheet edges', () => {
    const exactParts: readonly CutPart[] = [
      { id: 'wide', width: 1388, height: 1023, quantity: 4, canRotate: false },
    ];
    let plan = createCuttingPlan(exactParts, PROTOTYPE_SHEET);
    plan = placed(plan, { partId: 'wide', instance: 0, rotated: false });
    plan = placed(plan, { partId: 'wide', instance: 1, rotated: false, stripIndex: 0 });
    plan = placed(plan, { partId: 'wide', instance: 2, rotated: false });
    plan = placed(plan, { partId: 'wide', instance: 3, rotated: false, stripIndex: 1 });

    expect(summarizeCuttingPlan(plan)).toMatchObject({
      complete: true,
      largestUsefulOffcut: null,
      sawPasses: 3,
    });
    expect(plan.strips[1]).toMatchObject({ y: 1027, height: 1023 });
    expect(plan.strips[0]?.placements[1]).toMatchObject({ x: 1392, width: 1388 });
  });

  it('rejects a new strip when the sheet height would be exceeded', () => {
    const tallParts: readonly CutPart[] = [
      { id: 'panel', width: 100, height: 1024, quantity: 2, canRotate: true },
    ];
    let plan = createCuttingPlan(tallParts, PROTOTYPE_SHEET);
    plan = placed(plan, { partId: 'panel', instance: 0, rotated: false });
    const result = placePart(plan, { partId: 'panel', instance: 1, rotated: false });
    expect(result).toMatchObject({ ok: false, code: 'SHEET_HEIGHT_EXCEEDED' });
  });
});
