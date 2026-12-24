/**
 * The pad, in the same terms as the contract: a grid of cells held as the bits of
 * a 64-bit number (`row * width + column`), named marks, and one stencil between
 * each sheet and the next. `printPad` mirrors the contract so the app can check
 * what the chain stored and preview a drawing before it is published.
 */

export const LIMITS = { side: 8, marks: 4, stencils: 5, nameBytes: 16 } as const;

export interface Mark {
  name: string;
  cells: bigint;
}

export interface Pad {
  width: number;
  height: number;
  marks: Mark[];
  stencils: bigint[];
}

export interface Edition extends Pad {
  /** `sheets[n][m]` is the ink of mark `m` on sheet `n + 1`. */
  sheets: bigint[][];
  /** The first sheet with no ink from mark `m`, or 0 if it reaches the last one. */
  firstGone: number[];
}

export const cellBit = (pad: Pick<Pad, "width">, row: number, column: number): bigint =>
  1n << BigInt(row * pad.width + column);

export const gridMask = (pad: Pick<Pad, "width" | "height">): bigint =>
  (1n << BigInt(pad.width * pad.height)) - 1n;

export function countCells(cells: bigint): number {
  let count = 0;
  for (let rest = cells; rest > 0n; rest >>= 1n) count += Number(rest & 1n);
  return count;
}

/** Why the contract would refuse this pad, or `undefined` if it would accept it. */
export function problem(pad: Pad): string | undefined {
  const side = (n: number) => Number.isInteger(n) && n >= 1 && n <= LIMITS.side;
  if (!side(pad.width) || !side(pad.height)) {
    return `The grid must be between 1 and ${LIMITS.side} cells on each side.`;
  }
  if (pad.marks.length < 1 || pad.marks.length > LIMITS.marks) {
    return `A drawing holds 1 to ${LIMITS.marks} marks.`;
  }
  if (pad.stencils.length < 1 || pad.stencils.length > LIMITS.stencils) {
    return `A pad has 2 to ${LIMITS.stencils + 1} sheets.`;
  }
  let drawn = 0n;
  for (const [index, mark] of pad.marks.entries()) {
    const bytes = new TextEncoder().encode(mark.name).length;
    if (bytes < 1 || bytes > LIMITS.nameBytes) {
      return `Mark ${index + 1} needs a name of up to ${LIMITS.nameBytes} characters.`;
    }
    if (mark.cells === 0n) return `Draw at least one cell of “${mark.name}”.`;
    if ((mark.cells & drawn) !== 0n) return "Two marks share a cell.";
    drawn |= mark.cells;
  }
  const used = pad.stencils.reduce((all, holes) => all | holes, drawn);
  if ((used & ~gridMask(pad)) !== 0n) return "Some cells lie outside the grid.";
  return undefined;
}

/** Computes every sheet from the one before it, never from the drawing. */
export function printPad(pad: Pad): Edition {
  let sheet = pad.marks.map((mark) => mark.cells);
  const sheets = [sheet];
  for (const holes of pad.stencils) {
    sheet = sheet.map((ink) => ink & holes);
    sheets.push(sheet);
  }
  const firstGone = pad.marks.map(
    (_, mark) => sheets.findIndex((inks) => inks[mark] === 0n) + 1,
  );
  const { width, height, marks, stencils } = pad;
  return { width, height, marks, stencils, sheets, firstGone };
}

/**
 * The mistake the app exists to show: laying each stencil on the drawing instead
 * of on the previous sheet. This is never what the edition holds.
 */
export function stencilTheDrawing(pad: Pad): bigint[][] {
  const drawing = pad.marks.map((mark) => mark.cells);
  return [drawing, ...pad.stencils.map((holes) => drawing.map((ink) => ink & holes))];
}

/** A stable text form, for comparing two pads or editions field by field. */
export const fingerprint = (value: Pad | Edition): string =>
  JSON.stringify(value, (_, part: unknown) =>
    typeof part === "bigint" ? part.toString() : part,
  );
