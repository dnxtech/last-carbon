/** The evidence behind a live edition: what was read and which transactions made it. */
import {
  accountLink,
  contractLink,
  SECONDS_PER_LEDGER,
  transactionLink,
} from "../net/config.ts";
import { horizon, proveCreation, proveUpload, type Proof } from "../net/provenance.ts";
import type { LiveEdition } from "../net/read.ts";
import { h, link } from "./dom.ts";

export interface Transactions {
  uploadTx: string;
  /** Unknown when an edition is opened by contract ID alone. */
  createTx?: string | undefined;
}

type State = "ok" | "warn" | "bad" | "wait";
const SYMBOL: Record<State, string> = { ok: "✓", warn: "!", bad: "✗", wait: "…" };

function row(check: string, state: State, label: string, ...detail: (Node | string)[]) {
  return h(
    "li",
    { class: `check ${state}`, "data-check": check, "data-state": state },
    h("span", { class: "symbol", "aria-hidden": "true" }, SYMBOL[state]),
    h("div", {}, h("b", {}, label), h("p", {}, ...detail)),
  );
}

const short = (hex: string) => `${hex.slice(0, 8)}…${hex.slice(-6)}`;

function transactionRow(
  check: string,
  label: string,
  proof: Proof,
  says: string,
): HTMLElement {
  const where = link(transactionLink(proof.hash), short(proof.hash));
  if (proof.status === "confirmed") {
    return row(
      check,
      "ok",
      label,
      `${says} Ledger ${proof.ledger}, ${proof.at.slice(0, 10)}, signed by `,
      link(accountLink(proof.by), `${proof.by.slice(0, 5)}…${proof.by.slice(-4)}`),
      ". ",
      where,
    );
  }
  const state = proof.status === "contradicted" ? "bad" : "warn";
  const note = proof.status === "contradicted" ? "Does not match. " : "Not checked. ";
  return row(check, state, label, `${note}${proof.why} `, where);
}

function keptUntil(live: LiveEdition): string {
  const seconds = (live.liveUntilLedger - live.ledger) * SECONDS_PER_LEDGER;
  const date = new Date(Date.now() + seconds * 1000);
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function proofPanel(
  live: LiveEdition,
  transactions: Transactions,
  reader: string,
) {
  const list = h(
    "ul",
    { class: "checks" },
    row(
      "read",
      "ok",
      "Read from the ledger just now",
      `Ledger ${live.ledger}. Contract `,
      link(contractLink(live.contractId), live.contractId),
    ),
    row(
      "program",
      "ok",
      "Runs the published program",
      `Wasm ${short(live.wasmHash)}, read in the same request as the edition.`,
    ),
    row(
      "sheets",
      "ok",
      "Sheets agree with the drawing and stencils",
      "Recomputed in your browser from what the contract stored.",
    ),
  );

  const upload = row("upload", "wait", "Program upload", "Checking history…");
  const creation = row("creation", "wait", "Contract creation", "Checking history…");
  list.append(upload, creation);
  void proveUpload(horizon, transactions.uploadTx, live.wasmHash).then((proof) => {
    upload.replaceWith(
      transactionRow("upload", "Program upload", proof, "Uploaded this program."),
    );
  });
  if (transactions.createTx) {
    const { contractId, wasmHash, edition } = live;
    void proveCreation(
      horizon,
      transactions.createTx,
      contractId,
      wasmHash,
      edition,
    ).then((proof) => {
      creation.replaceWith(
        transactionRow(
          "creation",
          "Contract creation",
          proof,
          "Created this contract with this drawing and these stencils.",
        ),
      );
    });
  } else {
    creation.replaceWith(
      row(
        "creation",
        "warn",
        "Contract creation",
        "No creation transaction was given with this contract ID, so it is not checked.",
      ),
    );
  }

  list.append(
    row(
      "lifetime",
      "ok",
      `Kept on the ledger until about ${keptUntil(live)}`,
      `Through ledger ${live.liveUntilLedger}, unless Testnet is reset first.`,
    ),
  );

  const command = `stellar contract invoke --network testnet --source-account ${reader} --id ${live.contractId} --send=no -- edition`;
  return h(
    "section",
    { class: "proof" },
    h("h3", {}, "Check it yourself"),
    list,
    h(
      "details",
      {},
      h("summary", {}, "Read it from a terminal"),
      h("p", {}, "With the Stellar CLI. No key is needed for a read:"),
      h("pre", {}, h("code", {}, command)),
      h("p", {}, "Or, from this project's folder:"),
      h("pre", {}, h("code", {}, `npm run check -- ${live.contractId}`)),
    ),
  );
}
