export type Millimetres = number;

export type SheetSpec = Readonly<{
  width: Millimetres;
  height: Millimetres;
  trim: Millimetres;
  kerf: Millimetres;
  usefulOffcutMinSide: Millimetres;
}>;

export type CutPart = Readonly<{
  id: string;
  width: Millimetres;
  height: Millimetres;
  quantity: number;
  canRotate: boolean;
}>;

export type PartInstance = Readonly<{
  partId: string;
  instance: number;
}>;

export type Placement = PartInstance &
  Readonly<{
    rotated: boolean;
    x: Millimetres;
    y: Millimetres;
    width: Millimetres;
    height: Millimetres;
  }>;

export type Strip = Readonly<{
  y: Millimetres;
  height: Millimetres;
  placements: readonly Placement[];
}>;

export type CuttingPlan = Readonly<{
  sheet: SheetSpec;
  parts: readonly CutPart[];
  strips: readonly Strip[];
  placementOrder: readonly PartInstance[];
}>;

export type PlacementRequest = PartInstance &
  Readonly<{
    rotated: boolean;
    /** Existing strip index. Omit to start a new strip. */
    stripIndex?: number;
  }>;

export type PlacementErrorCode =
  | 'INVALID_PLAN'
  | 'UNKNOWN_PART'
  | 'UNKNOWN_INSTANCE'
  | 'ALREADY_PLACED'
  | 'ROTATION_FORBIDDEN'
  | 'UNKNOWN_STRIP'
  | 'PART_TOO_WIDE'
  | 'PART_TOO_TALL'
  | 'SHEET_HEIGHT_EXCEEDED';

export type PlacementResult =
  | Readonly<{ ok: true; plan: CuttingPlan; placement: Placement }>
  | Readonly<{ ok: false; code: PlacementErrorCode; message: string }>;

export type Rectangle = Readonly<{
  width: Millimetres;
  height: Millimetres;
  areaMm2: number;
  source: 'sheet_tail' | 'strip_tail';
  stripIndex?: number;
}>;

export type CuttingSummary = Readonly<{
  complete: boolean;
  remaining: readonly PartInstance[];
  utilizationPercent: number;
  largestUsefulOffcut: Rectangle | null;
  sawPasses: number;
}>;

function isPositiveInteger(value: number): boolean {
  return Number.isInteger(value) && value > 0;
}

function assertValidSheet(sheet: SheetSpec): void {
  if (
    !isPositiveInteger(sheet.width) ||
    !isPositiveInteger(sheet.height) ||
    !Number.isInteger(sheet.trim) ||
    sheet.trim < 0 ||
    !Number.isInteger(sheet.kerf) ||
    sheet.kerf < 0 ||
    !isPositiveInteger(sheet.usefulOffcutMinSide) ||
    sheet.width <= sheet.trim * 2 ||
    sheet.height <= sheet.trim * 2
  ) {
    throw new Error('Invalid sheet specification');
  }
}

function assertValidParts(parts: readonly CutPart[]): void {
  const ids = new Set<string>();
  for (const part of parts) {
    if (
      part.id.length === 0 ||
      ids.has(part.id) ||
      !isPositiveInteger(part.width) ||
      !isPositiveInteger(part.height) ||
      !isPositiveInteger(part.quantity)
    ) {
      throw new Error(`Invalid part specification: ${part.id || '<empty>'}`);
    }
    ids.add(part.id);
  }
}

export function usableSheetSize(sheet: SheetSpec): Readonly<{ width: number; height: number }> {
  assertValidSheet(sheet);
  return {
    width: sheet.width - sheet.trim * 2,
    height: sheet.height - sheet.trim * 2,
  };
}

export function createCuttingPlan(
  parts: readonly CutPart[],
  sheet: SheetSpec,
): CuttingPlan {
  assertValidSheet(sheet);
  assertValidParts(parts);
  return {
    sheet: Object.freeze({ ...sheet }),
    parts: Object.freeze(parts.map((part) => Object.freeze({ ...part }))),
    strips: Object.freeze([]),
    placementOrder: Object.freeze([]),
  };
}

function dimensions(part: CutPart, rotated: boolean): Readonly<{ width: number; height: number }> {
  return rotated
    ? { width: part.height, height: part.width }
    : { width: part.width, height: part.height };
}

function instanceKey(instance: PartInstance): string {
  return `${instance.partId}:${instance.instance}`;
}

function findPart(plan: CuttingPlan, partId: string): CutPart | undefined {
  return plan.parts.find((part) => part.id === partId);
}

function placedKeys(plan: CuttingPlan): Set<string> {
  return new Set(
    plan.strips.flatMap((strip) => strip.placements.map((placement) => instanceKey(placement))),
  );
}

function stripContentEnd(strip: Strip): number {
  if (strip.placements.length === 0) return 0;
  const last = strip.placements[strip.placements.length - 1];
  if (last === undefined) return 0;
  return last.x + last.width;
}

function nextStripY(plan: CuttingPlan): number {
  const last = plan.strips[plan.strips.length - 1];
  return last === undefined ? 0 : last.y + last.height + plan.sheet.kerf;
}

function failure(code: PlacementErrorCode, message: string): PlacementResult {
  return { ok: false, code, message };
}

export function placePart(plan: CuttingPlan, request: PlacementRequest): PlacementResult {
  try {
    assertValidSheet(plan.sheet);
    assertValidParts(plan.parts);
  } catch {
    return failure('INVALID_PLAN', 'The cutting plan is invalid.');
  }

  const part = findPart(plan, request.partId);
  if (part === undefined) {
    return failure('UNKNOWN_PART', `Unknown part: ${request.partId}.`);
  }
  if (!Number.isInteger(request.instance) || request.instance < 0 || request.instance >= part.quantity) {
    return failure('UNKNOWN_INSTANCE', `Unknown instance ${request.instance} of ${request.partId}.`);
  }
  if (placedKeys(plan).has(instanceKey(request))) {
    return failure('ALREADY_PLACED', 'This part instance is already placed.');
  }
  if (request.rotated && !part.canRotate) {
    return failure('ROTATION_FORBIDDEN', `Part ${request.partId} cannot be rotated.`);
  }

  const size = dimensions(part, request.rotated);
  const usable = usableSheetSize(plan.sheet);

  if (request.stripIndex === undefined) {
    if (size.width > usable.width) {
      return failure('PART_TOO_WIDE', 'The part does not fit across the usable sheet width.');
    }
    const y = nextStripY(plan);
    if (y + size.height > usable.height) {
      return failure('SHEET_HEIGHT_EXCEEDED', 'There is not enough sheet height for another strip.');
    }

    const placement: Placement = {
      partId: request.partId,
      instance: request.instance,
      rotated: request.rotated,
      x: 0,
      y,
      width: size.width,
      height: size.height,
    };
    const strip: Strip = {
      y,
      height: size.height,
      placements: Object.freeze([Object.freeze(placement)]),
    };
    return {
      ok: true,
      placement,
      plan: {
        ...plan,
        strips: Object.freeze([...plan.strips, Object.freeze(strip)]),
        placementOrder: Object.freeze([
          ...plan.placementOrder,
          Object.freeze({ partId: request.partId, instance: request.instance }),
        ]),
      },
    };
  }

  const strip = plan.strips[request.stripIndex];
  if (strip === undefined) {
    return failure('UNKNOWN_STRIP', `Unknown strip: ${request.stripIndex}.`);
  }
  if (size.height > strip.height) {
    return failure('PART_TOO_TALL', 'The part is wider than the strip.');
  }
  const x = stripContentEnd(strip) + plan.sheet.kerf;
  if (x + size.width > usable.width) {
    return failure('PART_TOO_WIDE', 'There is not enough room left in this strip.');
  }

  const placement: Placement = {
    partId: request.partId,
    instance: request.instance,
    rotated: request.rotated,
    x,
    y: strip.y,
    width: size.width,
    height: size.height,
  };
  const updatedStrip: Strip = {
    ...strip,
    placements: Object.freeze([...strip.placements, Object.freeze(placement)]),
  };
  const strips = plan.strips.map((candidate, index) =>
    index === request.stripIndex ? Object.freeze(updatedStrip) : candidate,
  );
  return {
    ok: true,
    placement,
    plan: {
      ...plan,
      strips: Object.freeze(strips),
      placementOrder: Object.freeze([
        ...plan.placementOrder,
        Object.freeze({ partId: request.partId, instance: request.instance }),
      ]),
    },
  };
}

export function remainingInstances(plan: CuttingPlan): readonly PartInstance[] {
  const placed = placedKeys(plan);
  return plan.parts.flatMap((part) =>
    Array.from({ length: part.quantity }, (_, instance) => ({ partId: part.id, instance })).filter(
      (candidate) => !placed.has(instanceKey(candidate)),
    ),
  );
}

function rectangle(
  width: number,
  height: number,
  source: Rectangle['source'],
  minimumSide: number,
  stripIndex?: number,
): Rectangle | null {
  if (width < minimumSide || height < minimumSide) return null;
  const base = { width, height, areaMm2: width * height, source } as const;
  return stripIndex === undefined ? base : { ...base, stripIndex };
}

export function largestUsefulOffcut(plan: CuttingPlan): Rectangle | null {
  const usable = usableSheetSize(plan.sheet);
  const candidates: Rectangle[] = [];
  const bottomY =
    plan.strips.length === 0
      ? 0
      : Math.max(...plan.strips.map((strip) => strip.y + strip.height)) + plan.sheet.kerf;
  const sheetTail = rectangle(
    usable.width,
    Math.max(0, usable.height - bottomY),
    'sheet_tail',
    plan.sheet.usefulOffcutMinSide,
  );
  if (sheetTail !== null) candidates.push(sheetTail);

  plan.strips.forEach((strip, stripIndex) => {
    const contentEnd = stripContentEnd(strip);
    const separationKerf = contentEnd < usable.width ? plan.sheet.kerf : 0;
    const tail = rectangle(
      Math.max(0, usable.width - contentEnd - separationKerf),
      strip.height,
      'strip_tail',
      plan.sheet.usefulOffcutMinSide,
      stripIndex,
    );
    if (tail !== null) candidates.push(tail);
  });

  return (
    candidates.sort(
      (left, right) =>
        right.areaMm2 - left.areaMm2 ||
        right.width - left.width ||
        right.height - left.height,
    )[0] ?? null
  );
}

export function countSawPasses(plan: CuttingPlan): number {
  const usable = usableSheetSize(plan.sheet);
  return plan.strips.reduce((total, strip) => {
    const stripCut = strip.y + strip.height < usable.height ? 1 : 0;
    const crossCuts = strip.placements.filter(
      (placement) => placement.x + placement.width < usable.width,
    ).length;
    const widthTrims = strip.placements.filter((placement) => placement.height < strip.height).length;
    return total + stripCut + crossCuts + widthTrims;
  }, 0);
}

export function summarizeCuttingPlan(plan: CuttingPlan): CuttingSummary {
  const usable = usableSheetSize(plan.sheet);
  const placedArea = plan.strips.reduce(
    (total, strip) =>
      total + strip.placements.reduce((stripTotal, item) => stripTotal + item.width * item.height, 0),
    0,
  );
  const remaining = remainingInstances(plan);
  return {
    complete: remaining.length === 0,
    remaining,
    utilizationPercent: (placedArea / (usable.width * usable.height)) * 100,
    largestUsefulOffcut: largestUsefulOffcut(plan),
    sawPasses: countSawPasses(plan),
  };
}

export function undoLastPlacement(plan: CuttingPlan): CuttingPlan {
  const lastAction = plan.placementOrder[plan.placementOrder.length - 1];
  if (lastAction === undefined) return plan;

  const key = instanceKey(lastAction);
  const strips = plan.strips
    .map((strip) =>
      Object.freeze({
        ...strip,
        placements: Object.freeze(
          strip.placements.filter((placement) => instanceKey(placement) !== key),
        ),
      }),
    )
    .filter((strip) => strip.placements.length > 0);

  return {
    ...plan,
    strips: Object.freeze(strips),
    placementOrder: Object.freeze(plan.placementOrder.slice(0, -1)),
  };
}
