/**
 * Checks the two transactions behind an edition: the upload of the program and
 * the creation of the contract. Horizon keeps each transaction's signed envelope
 * long after Soroban RPC has dropped it, and the envelope is enough: a creation
 * names the deployer and salt that fix the contract ID, the code it runs, and
 * the drawing and stencils it was given.
 */
import { hash, StrKey, Transaction, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { fingerprint, type Pad } from "../core/pad.ts";
import { toHex } from "./bytes.ts";
import { HORIZON_URL, NETWORK_PASSPHRASE } from "./config.ts";
import { decodePad } from "./codec.ts";

export interface HistoryRecord {
  successful: boolean;
  envelope_xdr: string;
  ledger: number;
  created_at: string;
}

/** The transaction, `undefined` if history has no such hash, or a thrown error. */
export type History = (hash: string) => Promise<HistoryRecord | undefined>;

export const horizon: History = async (transaction) => {
  const response = await fetch(`${HORIZON_URL}/transactions/${transaction}`, {
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`Horizon answered ${response.status}`);
  return (await response.json()) as HistoryRecord;
};

export type Proof =
  | { status: "confirmed"; hash: string; by: string; ledger: number; at: string }
  /** The transaction exists but does not say what it is claimed to say. */
  | { status: "contradicted"; hash: string; why: string }
  /** History could not be consulted, so nothing is claimed either way. */
  | { status: "unavailable"; hash: string; why: string };

export function contractIdFrom(preimage: xdr.ContractIdPreimage): string {
  const data = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: new xdr.Hash(hash(new TextEncoder().encode(NETWORK_PASSPHRASE))),
      contractIdPreimage: preimage,
    }),
  );
  return StrKey.encodeContract(hash(data.toXdr()));
}

/** Runs `claim` against the single contract operation of a successful transaction. */
async function prove(
  history: History,
  transaction: string,
  claim: (func: xdr.HostFunction) => string | undefined,
): Promise<Proof> {
  const unavailable = (why: string): Proof => ({
    status: "unavailable",
    hash: transaction,
    why,
  });
  const contradicted = (why: string): Proof => ({
    status: "contradicted",
    hash: transaction,
    why,
  });
  if (!/^[0-9a-f]{64}$/.test(transaction)) {
    return contradicted("That is not a transaction hash.");
  }
  let record: HistoryRecord | undefined;
  try {
    record = await history(transaction);
  } catch {
    return unavailable("Transaction history could not be reached.");
  }
  if (!record) return unavailable("Transaction history has no record of this hash.");
  try {
    const parsed = TransactionBuilder.fromXDR(record.envelope_xdr, NETWORK_PASSPHRASE);
    const inner = parsed instanceof Transaction ? parsed : parsed.innerTransaction;
    if (![toHex(parsed.hash()), toHex(inner.hash())].includes(transaction)) {
      return contradicted("History returned a different transaction.");
    }
    if (!record.successful) return contradicted("The transaction failed.");
    const [operation, ...others] = inner.operations;
    if (others.length || operation?.type !== "invokeHostFunction") {
      return contradicted("The transaction is not a contract operation.");
    }
    const why = claim(operation.func);
    if (why) return contradicted(why);
    return {
      status: "confirmed",
      hash: transaction,
      by: operation.source ?? inner.source,
      ledger: record.ledger,
      at: record.created_at,
    };
  } catch {
    return contradicted("The transaction could not be decoded.");
  }
}

export function proveUpload(history: History, transaction: string, wasmHash: string) {
  return prove(history, transaction, (func) => {
    if (func.type !== "hostFunctionTypeUploadContractWasm") {
      return "The transaction did not upload a program.";
    }
    if (toHex(hash(func.wasm)) !== wasmHash) {
      return "The transaction uploaded a different program.";
    }
    return undefined;
  });
}

export function proveCreation(
  history: History,
  transaction: string,
  contractId: string,
  wasmHash: string,
  pad: Pad,
) {
  return prove(history, transaction, (func) => {
    if (func.type !== "hostFunctionTypeCreateContractV2") {
      return "The transaction did not create a contract with a drawing.";
    }
    const { contractIdPreimage, executable, constructorArgs } = func.createContractV2;
    if (contractIdFrom(contractIdPreimage) !== contractId) {
      return "The transaction created a different contract.";
    }
    if (
      executable.type !== "contractExecutableWasm" ||
      toHex(executable.wasmHash.value) !== wasmHash
    ) {
      return "The contract was created with a different program.";
    }
    const { width, height, marks, stencils } = pad;
    if (
      fingerprint(decodePad(constructorArgs)) !==
      fingerprint({ width, height, marks, stencils })
    ) {
      return "The transaction was given a different drawing or stencils.";
    }
    return undefined;
  });
}
