import assert from "node:assert/strict";
import { test } from "node:test";
import example from "../data/example.json" with { type: "json" };
import { fromPictures } from "../src/core/example.ts";
import {
  countCells,
  gridMask,
  printPad,
  problem,
  stencilTheDrawing,
  type Pad,
} from "../src/core/pad.ts";
import { blankPad, resize } from "../src/web/editor.ts";

const pad = fromPictures(example);
const counts = (sheets: bigint[][], mark: number) =>
  sheets.map((inks) => countCells(inks[mark]!));

test("the I has 3, then 2, then no cells, and the dot survives", () => {
  const edition = printPad(pad);
  assert.deepEqual(counts(edition.sheets, 0), [3, 2, 0]);
  assert.deepEqual(counts(edition.sheets, 1), [1, 1, 1]);
  assert.deepEqual(edition.firstGone, [3, 0]);
});

test("stencilling the drawing instead would bring back a cell of the I", () => {
  assert.deepEqual(counts(stencilTheDrawing(pad), 0), [3, 2, 1]);
});

test("with an open last stencil two cells of the I remain", () => {
  const open: Pad = { ...pad, stencils: [pad.stencils[0]!, gridMask(pad)] };
  assert.deepEqual(counts(printPad(open).sheets, 0), [3, 2, 2]);
});

test("the editor refuses what the contract would refuse", () => {
  const refused = (change: Partial<Pad>, why: RegExp) =>
    assert.match(problem({ ...pad, ...change }) ?? "accepted", why);
  assert.equal(problem(pad), undefined);
  refused({ width: 9 }, /grid/);
  refused({ marks: [] }, /marks/);
  refused({ stencils: [] }, /sheets/);
  refused({ stencils: [0n, 0n, 0n, 0n, 0n, 0n] }, /sheets/);
  refused({ marks: [{ name: "", cells: 1n }] }, /name/);
  refused({ marks: [{ name: "é".repeat(9), cells: 1n }] }, /name/);
  refused({ marks: [{ name: "I", cells: 0n }] }, /at least one cell/);
  refused({ marks: [pad.marks[0]!, { name: "too", cells: 1n }] }, /share a cell/);
  refused({ stencils: [1n << 9n] }, /outside/);
});

test("changing the grid keeps cells in their rows and columns", () => {
  const wider = resize(pad, 5, 4);
  assert.equal(problem(wider), undefined);
  assert.deepEqual(counts(printPad(wider).sheets, 0).slice(0, 2), [3, 2]);
  assert.deepEqual(resize(wider, 3, 3).marks, pad.marks);
  assert.equal(countCells(blankPad().stencils[0]!), 25);
});
