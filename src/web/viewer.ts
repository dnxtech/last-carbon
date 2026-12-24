/** Shows one edition: reads it, traces a mark, and lays out the evidence. */
import { stencilTheDrawing } from "../core/pad.ts";
import { readEdition, ReadError, type LiveEdition } from "../net/read.ts";
import { connect } from "../net/publish.ts";
import { byId, h } from "./dom.ts";
import { proofPanel, type Transactions } from "./proof.ts";
import { counts, spread, verdict } from "./sheets.ts";

export interface Source extends Transactions {
  contractId: string;
  wasmHash: string;
  /** An existing public address, enough to read from the command line. */
  reader: string;
}

const server = connect();

/** Only the newest read may touch the page. */
let generation = 0;

function result(live: LiveEdition, source: Source, traced: number): HTMLElement {
  const { edition } = live;
  let mistaken = false;
  const figure = h("div", { class: "figure" });

  const draw = () => {
    const sheets = mistaken ? stencilTheDrawing(edition) : edition.sheets;
    figure.replaceChildren(
      mistaken
        ? h(
            "p",
            { class: "warning", role: "note" },
            "Not the edition. This is the mistake: every stencil laid on the drawing instead of on the sheet before. Cells that were already lost come back.",
          )
        : "",
      h("p", { class: "verdict" }, verdict(edition, sheets, traced)),
      h(
        "p",
        { class: "tally" },
        `Cells of “${edition.marks[traced]?.name}”, sheet by sheet: `,
        h("b", {}, counts(sheets, traced)),
      ),
      spread(edition, sheets, traced),
    );
    figure.classList.toggle("mistaken", mistaken);
  };

  const chips = edition.marks.map((mark, index) =>
    h(
      "button",
      {
        type: "button",
        class: `chip mark-${index}`,
        "aria-pressed": String(index === traced),
        click: () => {
          traced = index;
          chips.forEach((chip, other) =>
            chip.setAttribute("aria-pressed", String(other === index)),
          );
          draw();
        },
      },
      mark.name,
    ),
  );
  const compare = h("input", {
    type: "checkbox",
    id: "mistake",
    change: (event) => {
      mistaken = (event.target as HTMLInputElement).checked;
      draw();
    },
  });

  draw();
  return h(
    "div",
    { class: "live" },
    h(
      "div",
      { class: "toolbar" },
      h("span", {}, "Trace"),
      ...chips,
      h("label", { class: "mistake" }, compare, " Show the common mistake"),
    ),
    figure,
    proofPanel(live, source, source.reader),
  );
}

export function clearViewer(): void {
  generation += 1;
  byId("result").replaceChildren();
  byId("status").textContent = "";
}

/** Reads the edition from the ledger. On any failure nothing old stays on screen. */
export async function show(source: Source, traced = 0): Promise<boolean> {
  clearViewer();
  const mine = generation;
  const status = byId("status");
  status.textContent = "Reading the edition from Testnet…";
  status.className = "";
  try {
    const live = await readEdition(server, source.contractId, source.wasmHash);
    if (mine !== generation) return false;
    status.textContent = "Read from Testnet.";
    byId("result").replaceChildren(result(live, source, traced));
    return true;
  } catch (error) {
    if (mine !== generation) return false;
    status.className = "failed";
    status.textContent =
      error instanceof ReadError
        ? `${error.message} Nothing is shown.`
        : "Testnet could not be reached. Nothing is shown.";
    return false;
  }
}
