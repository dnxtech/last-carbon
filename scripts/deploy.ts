/**
 * `npm run deploy`: builds the contract, uploads it to public Testnet, creates
 * the example edition from data/example.json, then writes deployment.json, the
 * Testnet table in README.md and the recording the offline tests replay.
 * Run it again after a Testnet reset. Needs the Stellar CLI to build.
 *
 * A fresh key funded by Friendbot signs both transactions and is then discarded.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Keypair } from "@stellar/stellar-sdk";
import example from "../data/example.json" with { type: "json" };
import { fromPictures } from "../src/core/example.ts";
import { fingerprint, printPad } from "../src/core/pad.ts";
import { SECONDS_PER_LEDGER } from "../src/net/config.ts";
import { horizon, proveCreation, proveUpload } from "../src/net/provenance.ts";
import { connect, createEdition, fund, uploadProgram } from "../src/net/publish.ts";
import { readEdition } from "../src/net/read.ts";
import { capture } from "./capture.ts";
import { updateReadme } from "./readme-block.ts";

const MINIMUM_DAYS = 60;

const root = fileURLToPath(new URL("..", import.meta.url));
const pad = fromPictures(example);

execFileSync("stellar", ["contract", "build"], { cwd: root, stdio: "inherit" });
const target = process.env.CARGO_TARGET_DIR ?? join(root, "target");
const wasm = readFileSync(join(target, "wasm32v1-none", "release", "last_carbon.wasm"));

const server = connect();
const signer = Keypair.random();
await fund(server, signer.publicKey());

const upload = await uploadProgram(server, signer, wasm);
console.log(`Uploaded program ${upload.wasmHash} in ${upload.hash}`);
const created = await createEdition(server, signer, upload.wasmHash, pad);
console.log(`Created edition ${created.contractId} in ${created.hash}`);

const live = await readEdition(server, created.contractId, upload.wasmHash);
if (fingerprint(live.edition) !== fingerprint(printPad(pad))) {
  throw new Error("The ledger holds different sheets from the example");
}
const days = ((live.liveUntilLedger - live.ledger) * SECONDS_PER_LEDGER) / 86_400;
if (days < MINIMUM_DAYS) throw new Error(`Only kept for about ${days} days`);

const proofs = await Promise.all([
  proveUpload(horizon, upload.hash, upload.wasmHash),
  proveCreation(horizon, created.hash, created.contractId, upload.wasmHash, pad),
]);
for (const proof of proofs) {
  if (proof.status !== "confirmed") throw new Error(`${proof.hash}: ${proof.why}`);
}

const deployment = {
  network: "testnet",
  deployedAt: new Date().toISOString(),
  contractId: created.contractId,
  wasmHash: upload.wasmHash,
  deployer: signer.publicKey(),
  uploadTx: upload.hash,
  createTx: created.hash,
  liveUntilLedger: live.liveUntilLedger,
};
writeFileSync(join(root, "deployment.json"), `${JSON.stringify(deployment, null, 2)}\n`);
await capture(deployment);
updateReadme(deployment);
console.log(
  `Wrote deployment.json. Kept on the ledger for about ${Math.floor(days)} days.`,
);
