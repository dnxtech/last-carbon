/** Draws sheets and stencils. Every number shown comes from the values passed in. */
import { cellBit, countCells, type Edition, type Pad } from "../core/pad.ts";
import { h } from "./dom.ts";

export const PAPERS = ["white", "canary", "pink", "goldenrod", "green", "blue"];

function grid(pad: Pick<Pad, "width" | "height">, cell: (bit: bigint) => HTMLElement) {
  const cells: HTMLElement[] = [];
  for (let row = 0; row < pad.height; row += 1) {
    for (let column = 0; column < pad.width; column += 1) {
      cells.push(cell(cellBit(pad, row, column)));
    }
  }
  const element = h("div", { class: "grid", "aria-hidden": "true" }, ...cells);
  element.style.setProperty("--columns", String(pad.width));
  return element;
}

export interface SheetView {
  pad: Pad;
  /** Ink of each mark on this sheet. */
  inks: bigint[];
  /** Sheet number, from 1. */
  number: number;
  /** The mark being traced. */
  traced: number;
  /** A red-pencil note such as "first gone". */
  note?: "last seen" | "first gone" | undefined;
}

export function sheet({ pad, inks, number, traced, note }: SheetView): HTMLElement {
  const drawn = pad.marks[traced]?.cells ?? 0n;
  const left = countCells(inks[traced] ?? 0n);
  const cells = grid(pad, (bit) => {
    const mark = inks.findIndex((ink) => (ink & bit) !== 0n);
    if (mark >= 0) {
      const faint = mark === traced ? "" : " other";
      return h("i", { class: `cell ink mark-${mark}${faint}` });
    }
    // Where the traced mark was drawn but no longer prints.
    return h("i", { class: (drawn & bit) !== 0n ? "cell lost" : "cell" });
  });

  const summary = pad.marks.map(
    (mark, index) => `${mark.name}: ${countCells(inks[index] ?? 0n)}`,
  );
  return h(
    "figure",
    {
      class: `sheet paper-${PAPERS[number - 1]}${note ? " noted" : ""}`,
      "data-sheet": String(number),
      "data-left": String(left),
      "aria-label": `Sheet ${number}. Cells of ${summary.join(", ")}.`,
    },
    h(
      "figcaption",
      {},
      h("b", {}, `Sheet ${number}`),
      h("span", {}, number === 1 ? "the drawing" : `${PAPERS[number - 1]} copy`),
    ),
    cells,
    h("p", { class: "count" }, `${pad.marks[traced]?.name}: ${left}`),
    note ? h("p", { class: "pencil" }, note) : undefined,
  );
}

export function stencil(pad: Pad, index: number): HTMLElement {
  const holes = pad.stencils[index] ?? 0n;
  return h(
    "figure",
    {
      class: "stencil",
      "aria-label": `Stencil ${index + 1}: ${countCells(holes)} holes`,
    },
    h("figcaption", {}, `stencil ${index + 1}`),
    grid(pad, (bit) => h("i", { class: (holes & bit) !== 0n ? "cell hole" : "cell" })),
  );
}

/** Sheets and the stencils between them, with the two decisive sheets marked. */
export function spread(
  edition: Edition,
  sheets: bigint[][],
  traced: number,
): HTMLElement {
  const gone = sheets.findIndex((inks) => inks[traced] === 0n) + 1;
  const items = sheets.flatMap((inks, index) => {
    const number = index + 1;
    const note = gone === 0 ? undefined : number === gone ? "first gone" : undefined;
    const view = sheet({
      pad: edition,
      inks,
      number,
      traced,
      note: gone > 1 && number === gone - 1 ? "last seen" : note,
    });
    return index === 0 ? [view] : [stencil(edition, index - 1), view];
  });
  items.forEach((item, position) => item.style.setProperty("--step", String(position)));
  return h("div", { class: "spread" }, ...items);
}

export function verdict(edition: Edition, sheets: bigint[][], traced: number): string {
  const name = edition.marks[traced]?.name;
  const gone = sheets.findIndex((inks) => inks[traced] === 0n) + 1;
  if (gone === 0) return `“${name}” survives to sheet ${sheets.length}.`;
  return `“${name}” is first gone on sheet ${gone}. Last seen on sheet ${gone - 1}.`;
}

export const counts = (sheets: bigint[][], traced: number): string =>
  sheets.map((inks) => countCells(inks[traced] ?? 0n)).join(" → ");
