import type { CutPart, SheetSpec } from './core/cutting';

export const PROTOTYPE_SHEET: SheetSpec = Object.freeze({
  width: 2800,
  height: 2070,
  trim: 10,
  kerf: 4,
  usefulOffcutMinSide: 100,
});

const SINGLE_CABINET_PARTS: readonly CutPart[] = Object.freeze([
  Object.freeze({ id: 'side', width: 720, height: 560, quantity: 2, canRotate: true }),
  Object.freeze({ id: 'bottom', width: 568, height: 560, quantity: 1, canRotate: true }),
  Object.freeze({ id: 'rail', width: 568, height: 100, quantity: 2, canRotate: true }),
  Object.freeze({ id: 'shelf', width: 567, height: 540, quantity: 1, canRotate: true }),
  // Finished facade: 716 × 596 mm. PVC 1 mm reduces both dimensions by 2 mm.
  Object.freeze({ id: 'facade', width: 714, height: 594, quantity: 1, canRotate: true }),
]);

export function cabinetParts(cabinetCount: 1 | 2): readonly CutPart[] {
  return Object.freeze(
    SINGLE_CABINET_PARTS.map((part) =>
      Object.freeze({ ...part, quantity: part.quantity * cabinetCount }),
    ),
  );
}
