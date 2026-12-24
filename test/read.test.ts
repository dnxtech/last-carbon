import assert from "node:assert/strict";
import { test } from "node:test";
import { StrKey, xdr } from "@stellar/stellar-sdk";
import example from "../data/example.json" with { type: "json" };
import { fromPictures } from "../src/core/example.ts";
import { fingerprint, printPad } from "../src/core/pad.ts";
import { constructorArgs, decodePad } from "../src/net/codec.ts";
import { readEdition, ReadError, type Unreadable } from "../src/net/read.ts";
import { deployment, ledgerEntries, reader } from "./recording.ts";

const { contractId, wasmHash } = deployment;

const refuses = (read: Promise<unknown>, reason: Unreadable) =>
  assert.rejects(read, (error) => error instanceof ReadError && error.reason === reason);

test("the recorded ledger entries hold the example edition", async () => {
  const live = await readEdition(reader(), contractId, wasmHash);
  assert.equal(fingerprint(live.edition), fingerprint(printPad(fromPictures(example))));
  assert.ok(live.liveUntilLedger > live.ledger);
});

test("constructor arguments carry a pad there and back", () => {
  const pad = fromPictures(example);
  assert.equal(fingerprint(decodePad(constructorArgs(pad))), fingerprint(pad));
});

test("nothing is returned when an entry is absent or expired", async () => {
  const answer = ledgerEntries();
  for (const gone of [0, 1]) {
    const entries = answer.entries.filter((_, index) => index !== gone);
    await refuses(
      readEdition(reader({ ...answer, entries }), contractId, wasmHash),
      "missing",
    );
  }
  const later = { ...answer, latestLedger: deployment.liveUntilLedger + 10_000_000 };
  await refuses(readEdition(reader(later), contractId, wasmHash), "missing");
});

test("another contract's entries are not accepted", async () => {
  const other = StrKey.encodeContract(Buffer.alloc(32, 7));
  await refuses(readEdition(reader(), other, wasmHash), "missing");
  await refuses(readEdition(reader(), "CNOTACONTRACT", wasmHash), "bad-address");
});

test("a contract running another program is refused", async () => {
  await refuses(readEdition(reader(), contractId, "0".repeat(64)), "other-program");
});

test("sheets that do not follow from the stencils are refused", async () => {
  const answer = ledgerEntries();
  const instance = answer.entries.find((entry) => entry.val.type === "contractData")!;
  assert.ok(instance.val.type === "contractData");
  const { val } = instance.val.contractData;
  assert.ok(val.type === "scvContractInstance");
  const record = val.instance.storage![0]!.val;
  assert.ok(record.type === "scvMap");
  const sheets = record.map!.find(
    (entry) => entry.key.type === "scvSymbol" && entry.key.sym.toString() === "sheets",
  )!.val;
  assert.ok(sheets.type === "scvVec");
  // Claim that the last sheet still carries the whole drawing.
  const all = sheets.vec!;
  all[all.length - 1] = xdr.ScVal.fromXdr(all[0]!.toXdr("base64"), "base64");

  await refuses(readEdition(reader(answer), contractId, wasmHash), "malformed");
});
