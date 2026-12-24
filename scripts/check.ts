/**
 * `npm run check`: reads an edition from Testnet and checks its transactions.
 * With no argument it checks the published one in deployment.json.
 *
 *   npm run check -- [contract ID] [creation transaction hash]
 */
import deployment from "../deployment.json" with { type: "json" };
import { countCells } from "../src/core/pad.ts";
import {
  horizon,
  proveCreation,
  proveUpload,
  type Proof,
} from "../src/net/provenance.ts";
import { connect } from "../src/net/publish.ts";
import { readEdition, ReadError } from "../src/net/read.ts";

const [contractId = deployment.contractId, given] = process.argv.slice(2);
const createTx =
  given ?? (contractId === deployment.contractId ? deployment.createTx : undefined);

try {
  const live = await readEdition(connect(), contractId, deployment.wasmHash);
  const { edition } = live;
  console.log(`Contract  ${live.contractId}`);
  console.log(`Program   ${live.wasmHash}`);
  console.log(`Read at   ledger ${live.ledger}`);
  console.log(`Kept to   ledger ${live.liveUntilLedger}\n`);
  for (const [index, mark] of edition.marks.entries()) {
    const cells = edition.sheets.map((inks) => countCells(inks[index] ?? 0n));
    const gone = edition.firstGone[index];
    const fate = gone ? `first gone on sheet ${gone}` : "survives to the last sheet";
    console.log(`${mark.name}: ${cells.join(" → ")} cells, ${fate}`);
  }

  const report = (name: string, proof: Proof) => {
    const detail = proof.status === "confirmed" ? `ledger ${proof.ledger}` : proof.why;
    console.log(`${name.padEnd(9)} ${proof.status} (${detail})`);
    console.log(`          ${proof.hash}`);
    if (proof.status === "contradicted") process.exitCode = 1;
  };
  console.log("");
  report("Upload", await proveUpload(horizon, deployment.uploadTx, live.wasmHash));
  if (createTx) {
    report(
      "Creation",
      await proveCreation(horizon, createTx, contractId, live.wasmHash, edition),
    );
  }
  if (!createTx) console.log("Creation  not checked (no transaction hash given)");
} catch (error) {
  console.error(error instanceof ReadError ? error.message : error);
  process.exitCode = 1;
}
