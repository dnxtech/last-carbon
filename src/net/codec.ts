/** Translates between a pad and the contract's values. */
import { nativeToScVal, scValToNative, xdr } from "@stellar/stellar-sdk";
import type { Edition, Mark, Pad } from "../core/pad.ts";

const u32 = (value: number) => xdr.ScVal.scvU32(value);
const u64 = (value: bigint) => nativeToScVal(value, { type: "u64" });
const list = (values: xdr.ScVal[]) => xdr.ScVal.scvVec(values);
const field = (name: string, value: xdr.ScVal) =>
  new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(name), val: value });

/** A contract struct is a map with its fields in alphabetical order. */
const mark = ({ name, cells }: Mark) =>
  xdr.ScVal.scvMap([
    field("cells", u64(cells)),
    field("name", xdr.ScVal.scvString(name)),
  ]);

export function constructorArgs({ width, height, marks, stencils }: Pad): xdr.ScVal[] {
  return [u32(width), u32(height), list(marks.map(mark)), list(stencils.map(u64))];
}

class Malformed extends Error {}

function expect<T>(value: unknown, test: (value: unknown) => value is T): T {
  if (!test(value)) throw new Malformed("The record is not a Last Carbon edition");
  return value;
}
const isNumber = (value: unknown): value is number => typeof value === "number";
const isCells = (value: unknown): value is bigint => typeof value === "bigint";
const isText = (value: unknown): value is string => typeof value === "string";
const isList = (value: unknown): value is unknown[] => Array.isArray(value);
const isStruct = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const listOf = <T>(value: unknown, test: (item: unknown) => item is T): T[] =>
  expect(value, isList).map((item) => expect(item, test));

const decodeMarks = (value: unknown): Mark[] =>
  listOf(value, isStruct).map((entry) => ({
    name: expect(entry.name, isText),
    cells: expect(entry.cells, isCells),
  }));

/** The pad a creation transaction asked for, from its constructor arguments. */
export function decodePad(args: xdr.ScVal[]): Pad {
  const [width, height, marks, stencils] = args.map((value): unknown =>
    scValToNative(value),
  );
  return {
    width: expect(width, isNumber),
    height: expect(height, isNumber),
    marks: decodeMarks(marks),
    stencils: listOf(stencils, isCells),
  };
}

/** The record the contract stored. */
export function decodeEdition(value: xdr.ScVal): Edition {
  const record = expect(scValToNative(value) as unknown, isStruct);
  return {
    width: expect(record.width, isNumber),
    height: expect(record.height, isNumber),
    marks: decodeMarks(record.marks),
    stencils: listOf(record.stencils, isCells),
    sheets: listOf(record.sheets, isList).map((sheet) => listOf(sheet, isCells)),
    firstGone: listOf(record.first_gone, isNumber),
  };
}
