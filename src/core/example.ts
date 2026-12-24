/** Reads a pad written as pictures, such as `data/example.json`. */
import { cellBit, type Pad } from "./pad.ts";

export interface PicturePad {
  title: string;
  width: number;
  height: number;
  marks: { name: string; rows: string[] }[];
  stencils: string[][];
}

function cells(width: number, height: number, rows: string[]): bigint {
  if (rows.length !== height || rows.some((row) => row.length !== width)) {
    throw new Error(`Expected ${height} rows of ${width} cells`);
  }
  let mask = 0n;
  rows.forEach((line, row) => {
    [...line].forEach((character, column) => {
      if (character === "#") mask |= cellBit({ width }, row, column);
    });
  });
  return mask;
}

export function fromPictures({ width, height, marks, stencils }: PicturePad): Pad {
  return {
    width,
    height,
    marks: marks.map(({ name, rows }) => ({ name, cells: cells(width, height, rows) })),
    stencils: stencils.map((rows) => cells(width, height, rows)),
  };
}
