import assert from "node:assert/strict";
import { test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk";
import example from "../data/example.json" with { type: "json" };
import { fromPictures } from "../src/core/example.ts";
import {
  proveCreation,
  proveUpload,
  type History,
  type Proof,
} from "../src/net/provenance.ts";
import { deployment, history, transactions } from "./recording.ts";

const { contractId, wasmHash, uploadTx, createTx } = deployment;
const pad = fromPictures(example);

const why = (proof: Proof) => (proof.status === "confirmed" ? "" : proof.why);

test("the recorded transactions uploaded the program and created the edition", async () => {
  const upload = await proveUpload(history, uploadTx, wasmHash);
  const creation = await proveCreation(history, createTx, contractId, wasmHash, pad);
  assert.equal(upload.status, "confirmed", why(upload));
  assert.equal(creation.status, "confirmed", why(creation));
  assert.ok(creation.status === "confirmed" && creation.by === deployment.deployer);
});

test("a transaction that says something else is contradicted", async () => {
  const other = StrKey.encodeContract(Buffer.alloc(32, 7));
  const swapped = { ...pad, stencils: [...pad.stencils].reverse() };
  const failed: History = async (hash) => ({
    ...transactions[hash]!,
    successful: false,
  });
  const substituted: History = async () => transactions[uploadTx];

  const cases: [Promise<Proof>, RegExp][] = [
    [proveCreation(history, createTx, other, wasmHash, pad), /different contract/],
    [
      proveCreation(history, createTx, contractId, "0".repeat(64), pad),
      /different program/,
    ],
    [
      proveCreation(history, createTx, contractId, wasmHash, swapped),
      /different drawing or stencils/,
    ],
    [proveCreation(history, uploadTx, contractId, wasmHash, pad), /did not create/],
    [proveUpload(history, createTx, wasmHash), /did not upload/],
    [proveUpload(history, uploadTx, "0".repeat(64)), /different program/],
    [proveUpload(failed, uploadTx, wasmHash), /failed/],
    [proveUpload(substituted, createTx, wasmHash), /different transaction/],
    [proveUpload(history, "nonsense", wasmHash), /not a transaction hash/],
  ];
  for (const [proof, expected] of cases) {
    const result = await proof;
    assert.equal(result.status, "contradicted");
    assert.match(why(result), expected);
  }
});

test("missing or unreachable history claims nothing", async () => {
  const down: History = async () => {
    throw new Error("offline");
  };
  for (const proof of [
    await proveUpload(down, uploadTx, wasmHash),
    await proveUpload(async () => undefined, uploadTx, wasmHash),
  ]) {
    assert.equal(proof.status, "unavailable");
  }
});
