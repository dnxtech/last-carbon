/**
 * Draw your own pad. The preview is computed here; "Check on Testnet" hands the
 * drawing and stencils to a new contract, which computes the sheets itself.
 */
import { cellBit, gridMask, LIMITS, printPad, problem, type Pad } from "../core/pad.ts";
import { byId, h } from "./dom.ts";
import { sheet, verdict } from "./sheets.ts";

const DRAFT = "last-carbon-draft";

export function blankPad(): Pad {
  const width = 5;
  const height = 5;
  return {
    width,
    height,
    marks: [{ name: "A", cells: 0n }],
    stencils: [gridMask({ width, height }), gridMask({ width, height })],
  };
}

/** Moves every cell to a grid of another size, dropping those that fall outside. */
export function resize(pad: Pad, width: number, height: number): Pad {
  const move = (cells: bigint, fill: boolean) => {
    let moved = 0n;
    for (let row = 0; row < height; row += 1) {
      for (let column = 0; column < width; column += 1) {
        const inside = row < pad.height && column < pad.width;
        const set = inside ? (cells & cellBit(pad, row, column)) !== 0n : fill;
        if (set) moved |= cellBit({ width }, row, column);
      }
    }
    return moved;
  };
  return {
    width,
    height,
    marks: pad.marks.map(({ name, cells }) => ({ name, cells: move(cells, false) })),
    // New room in a stencil starts open, like a new stencil.
    stencils: pad.stencils.map((holes) => move(holes, true)),
  };
}

function loadDraft(): Pad {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT) ?? "") as {
      width: number;
      height: number;
      marks: { name: string; cells: string }[];
      stencils: string[];
    };
    return {
      width: saved.width,
      height: saved.height,
      marks: saved.marks.map(({ name, cells }) => ({ name, cells: BigInt(cells) })),
      stencils: saved.stencils.map(BigInt),
    };
  } catch {
    return blankPad();
  }
}

export interface Editor {
  load(pad: Pad): void;
}

export function editor(publish: (pad: Pad) => Promise<void>): Editor {
  let pad = loadDraft();
  let active = 0;
  let busy = false;
  /** While a pointer is held down, cells are set to this and not toggled. */
  let stroke: boolean | undefined;
  addEventListener("pointerup", () => (stroke = undefined));

  const controls = byId("controls");
  const boards = byId("boards");
  const preview = byId("preview");
  const submit = byId<HTMLButtonElement>("publish");
  const note = byId("publish-note");

  function save() {
    const text = JSON.stringify(pad, (_, part: unknown) =>
      typeof part === "bigint" ? part.toString() : part,
    );
    localStorage.setItem(DRAFT, text);
  }

  /** The cells a board edits: the active mark, or one stencil. */
  type Target = { kind: "drawing" } | { kind: "stencil"; index: number };

  function paint(target: Target, bit: bigint, on: boolean) {
    if (target.kind === "stencil") {
      const holes = pad.stencils[target.index] ?? 0n;
      pad.stencils[target.index] = on ? holes | bit : holes & ~bit;
    } else {
      // A cell belongs to at most one mark.
      pad.marks.forEach((mark, index) => {
        mark.cells &= ~bit;
        if (on && index === active) mark.cells |= bit;
      });
    }
  }

  function cellState(target: Target, bit: bigint) {
    if (target.kind === "stencil") {
      const open = ((pad.stencils[target.index] ?? 0n) & bit) !== 0n;
      return { on: open, style: open ? "cell hole" : "cell" };
    }
    const mark = pad.marks.findIndex(({ cells }) => (cells & bit) !== 0n);
    return {
      on: mark === active,
      style: mark < 0 ? "cell" : `cell ink mark-${mark}`,
    };
  }

  function board(target: Target, title: string, ...actions: HTMLElement[]) {
    const cells: HTMLButtonElement[] = [];
    for (let row = 0; row < pad.height; row += 1) {
      for (let column = 0; column < pad.width; column += 1) {
        const bit = cellBit(pad, row, column);
        const button = h("button", {
          type: "button",
          "data-cell": `${row}-${column}`,
          "aria-label": `${title}, row ${row + 1}, column ${column + 1}`,
          pointerdown: (event) => {
            event.preventDefault();
            (event.target as Element).releasePointerCapture?.(
              (event as PointerEvent).pointerId,
            );
            stroke = !cellState(target, bit).on;
            apply(stroke);
          },
          pointerenter: () => {
            if (stroke !== undefined) apply(stroke);
          },
          // Keyboard presses arrive as clicks with no pointer behind them.
          click: (event) => {
            if ((event as MouseEvent).detail === 0) apply(!cellState(target, bit).on);
          },
        });
        const apply = (on: boolean) => {
          paint(target, bit, on);
          changed();
        };
        cells.push(button);
      }
    }
    const grid = h("div", { class: "grid" }, ...cells);
    grid.style.setProperty("--columns", String(pad.width));
    const element = h(
      "fieldset",
      { class: `board ${target.kind}`, "data-board": title },
      h("legend", {}, title),
      grid,
      h("div", { class: "actions" }, ...actions),
    );
    const refresh = () => {
      let position = 0;
      for (let row = 0; row < pad.height; row += 1) {
        for (let column = 0; column < pad.width; column += 1) {
          const { on, style } = cellState(target, cellBit(pad, row, column));
          const button = cells[position];
          position += 1;
          if (!button) continue;
          button.className = style;
          button.setAttribute("aria-pressed", String(on));
        }
      }
    };
    return { element, refresh };
  }

  let refreshers: (() => void)[] = [];

  /** Repaints cells, the preview and the publish button after an edit. */
  function changed() {
    refreshers.forEach((refresh) => refresh());
    const trouble = problem(pad);
    submit.disabled = busy || trouble !== undefined;
    note.textContent =
      trouble ?? "Creates a new contract on Testnet. No wallet, no real money.";
    if (trouble) {
      preview.replaceChildren(h("p", { class: "hint" }, trouble));
    } else {
      const edition = printPad(pad);
      preview.replaceChildren(
        h(
          "div",
          { class: "spread small" },
          ...edition.sheets.map((inks, index) =>
            sheet({ pad, inks, number: index + 1, traced: active }),
          ),
        ),
        ...pad.marks.map((_, index) =>
          h("p", { class: "verdict" }, verdict(edition, edition.sheets, index)),
        ),
      );
    }
    save();
  }

  function numberSelect(
    label: string,
    value: number,
    from: number,
    to: number,
    pick: (value: number) => void,
  ) {
    const select = h("select", {
      change: (event) => pick(Number((event.target as HTMLSelectElement).value)),
    });
    for (let option = from; option <= to; option += 1) {
      select.append(h("option", { value: String(option) }, String(option)));
    }
    select.value = String(value);
    return h("label", {}, `${label} `, select);
  }

  function markRow(index: number) {
    const mark = pad.marks[index]!;
    const name = h("input", {
      type: "text",
      maxlength: String(LIMITS.nameBytes),
      "aria-label": `Name of mark ${index + 1}`,
      input: (event) => {
        mark.name = (event.target as HTMLInputElement).value;
        changed();
      },
    });
    name.value = mark.name;
    const choose = h("input", {
      type: "radio",
      name: "active-mark",
      "aria-label": `Draw mark ${index + 1}`,
      change: () => {
        active = index;
        changed();
      },
    });
    choose.checked = index === active;
    return h(
      "div",
      { class: `mark-row mark-${index}` },
      choose,
      h("span", { class: "swatch" }),
      name,
      pad.marks.length > 1
        ? h(
            "button",
            {
              type: "button",
              class: "quiet",
              click: () => {
                pad.marks.splice(index, 1);
                active = 0;
                rebuild();
              },
            },
            "remove",
          )
        : undefined,
    );
  }

  /** Lays out controls and boards again after the pad changes shape. */
  function rebuild() {
    active = Math.min(active, pad.marks.length - 1);
    const addMark = h(
      "button",
      {
        type: "button",
        class: "quiet",
        click: () => {
          const used = new Set(pad.marks.map((mark) => mark.name));
          const name = ["A", "B", "C", "D"].find((letter) => !used.has(letter)) ?? "E";
          pad.marks.push({ name, cells: 0n });
          active = pad.marks.length - 1;
          rebuild();
        },
      },
      "+ add a mark",
    );
    controls.replaceChildren(
      h(
        "div",
        { class: "sizes" },
        numberSelect("Columns", pad.width, 1, LIMITS.side, (width) => {
          pad = resize(pad, width, pad.height);
          rebuild();
        }),
        numberSelect("Rows", pad.height, 1, LIMITS.side, (height) => {
          pad = resize(pad, pad.width, height);
          rebuild();
        }),
        numberSelect("Sheets", pad.stencils.length + 1, 2, LIMITS.stencils + 1, (n) => {
          while (pad.stencils.length > n - 1) pad.stencils.pop();
          while (pad.stencils.length < n - 1) pad.stencils.push(gridMask(pad));
          rebuild();
        }),
      ),
      h(
        "fieldset",
        { class: "marks" },
        h("legend", {}, "Marks to follow (pick one, then draw it)"),
        ...pad.marks.map((_, index) => markRow(index)),
        pad.marks.length < LIMITS.marks ? addMark : undefined,
      ),
    );

    const fill = (label: string, index: number, holes: () => bigint) =>
      h(
        "button",
        {
          type: "button",
          class: "quiet",
          click: () => {
            pad.stencils[index] = holes();
            changed();
          },
        },
        label,
      );
    const all = [
      board({ kind: "drawing" }, "Drawing"),
      ...pad.stencils.map((_, index) =>
        board(
          { kind: "stencil", index },
          `Stencil ${index + 1}`,
          fill("open all", index, () => gridMask(pad)),
          fill("cover all", index, () => 0n),
        ),
      ),
    ];
    boards.replaceChildren(...all.map(({ element }) => element));
    refreshers = all.map(({ refresh }) => refresh);
    changed();
  }

  submit.addEventListener("click", () => {
    busy = true;
    changed();
    void publish(structuredClone(pad)).finally(() => {
      busy = false;
      changed();
    });
  });
  byId("clear").addEventListener("click", () => {
    pad = blankPad();
    rebuild();
  });

  rebuild();
  return {
    load(next: Pad) {
      pad = structuredClone(next);
      active = 0;
      rebuild();
    },
  };
}
