/** Wires the page: the published edition, shared links and the editor. */
import { StrKey } from "@stellar/stellar-sdk";
import deployment from "../../deployment.json" with { type: "json" };
import example from "../../data/example.json" with { type: "json" };
import { fromPictures } from "../core/example.ts";
import { printPad, type Pad } from "../core/pad.ts";
import { contractLink } from "../net/config.ts";
import { connect, createEdition, fund } from "../net/publish.ts";
import { byId, h, link } from "./dom.ts";
import { editor } from "./editor.ts";
import { sheet } from "./sheets.ts";
import { clearViewer, show, type Source } from "./viewer.ts";
import { throwawayKey } from "./wallet.ts";

const examplePad = fromPictures(example);
const published: Source = {
  contractId: deployment.contractId,
  wasmHash: deployment.wasmHash,
  uploadTx: deployment.uploadTx,
  createTx: deployment.createTx,
  reader: deployment.deployer,
};
const traceButton = byId<HTMLButtonElement>("trace");

/** `#edition=C…&tx=…` points at an edition someone else published. */
function shared(): Source | undefined {
  const parameters = new URLSearchParams(location.hash.slice(1));
  const contractId = parameters.get("edition");
  if (!contractId) return undefined;
  const createTx =
    parameters.get("tx") ??
    (contractId === published.contractId ? published.createTx : undefined);
  return { ...published, contractId, createTx: createTx ?? undefined };
}

/** Before any read: the drawing from the repository, and face-down copies. */
function waiting() {
  const edition = printPad(examplePad);
  const first = sheet({ pad: edition, inks: edition.sheets[0]!, number: 1, traced: 0 });
  const backs = edition.stencils.map((_, index) =>
    h(
      "figure",
      { class: "sheet back" },
      h("figcaption", {}, h("b", {}, `Sheet ${index + 2}`)),
      h("p", {}, "not read yet"),
    ),
  );
  byId("result").replaceChildren(
    h("div", { class: "spread waiting" }, first, ...backs),
    h(
      "p",
      { class: "hint" },
      "Sheet 1 is the example drawing from this project's files. The other sheets appear only when they are read from the ledger.",
    ),
  );
}

function heading(title: string, note: (Node | string)[]) {
  byId("viewer-title").textContent = title;
  byId("viewer-note").replaceChildren(...note);
}

/** `title` names a shared edition; the publisher sees their own as "Your edition". */
function route(title = "A shared edition") {
  const source = shared();
  clearViewer();
  byId("back").hidden = !source;
  if (source) {
    traceButton.textContent = "Read again";
    heading(title, ["Read from the contract named in this link."]);
    void show(source);
  } else {
    traceButton.textContent = `Trace ${examplePad.marks[0]!.name}`;
    heading("The published edition", [
      `Built-in example, “${example.title}”: a three-cell I and a dot. The first stencil passes the top of the I and the dot; the second passes the bottom of the I and the dot. It lives in `,
      link(contractLink(published.contractId), "its own Testnet contract"),
      ".",
    ]);
    waiting();
  }
}

traceButton.addEventListener("click", async () => {
  if (await show(shared() ?? published)) {
    byId("status").scrollIntoView({ behavior: "smooth" });
  }
});
addEventListener("hashchange", () => {
  // In-page links such as "#draw" must not reload the viewer.
  if (location.hash === "" || location.hash.startsWith("#edition=")) route();
});

async function publish(pad: Pad) {
  const progress = byId("publish-progress");
  const say = (...text: (Node | string)[]) => progress.replaceChildren(...text);
  progress.className = "";
  try {
    const server = connect();
    const key = throwawayKey();
    say("Asking Friendbot, the Testnet faucet, for play money…");
    await fund(server, key.publicKey());
    say("Creating your contract. It computes the sheets as it is created…");
    const created = await createEdition(server, key, published.wasmHash, pad);
    const address = `#edition=${created.contractId}&tx=${created.hash}`;
    say("Done. ", link(address, "Link to your edition"), " (opens in a new tab).");
    history.pushState(null, "", address);
    route("Your edition");
    byId("viewer").scrollIntoView();
  } catch (error) {
    progress.className = "failed";
    say(`Not published. ${error instanceof Error ? error.message : "Testnet failed."}`);
  }
}

const drawing = editor(publish);
byId("use-example").addEventListener("click", () => drawing.load(examplePad));

byId<HTMLFormElement>("open-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const contractId = byId<HTMLInputElement>("open-id").value.trim();
  const transaction = byId<HTMLInputElement>("open-tx").value.trim().toLowerCase();
  const message = byId("open-message");
  if (!StrKey.isValidContract(contractId)) {
    message.textContent = "A contract ID starts with C and has 56 characters.";
    return;
  }
  message.textContent = "";
  location.hash = transaction
    ? `edition=${contractId}&tx=${transaction}`
    : `edition=${contractId}`;
  byId("viewer").scrollIntoView();
});

route();
