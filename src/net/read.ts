/**
 * Reads an edition from the ledger. One `getLedgerEntries` call returns the
 * contract instance, which holds the whole edition, and the code it runs, so
 * both are seen at the same ledger. No signature, no transaction history.
 */
import { Address, hash, rpc, StrKey, xdr } from "@stellar/stellar-sdk";
import { fingerprint, printPad, type Edition } from "../core/pad.ts";
import { fromHex, toHex } from "./bytes.ts";
import { decodeEdition } from "./codec.ts";

export type LedgerReader = Pick<rpc.Server, "getLedgerEntries">;

export interface LiveEdition {
  contractId: string;
  wasmHash: string;
  edition: Edition;
  /** The ledger this read saw. */
  ledger: number;
  /** The last ledger through which both the edition and its code are kept. */
  liveUntilLedger: number;
}

export type Unreadable = "bad-address" | "missing" | "other-program" | "malformed";

export const UNREADABLE: Record<Unreadable, string> = {
  "bad-address": "That is not a contract ID.",
  missing:
    "No edition is on the ledger at this contract ID. It may have expired, or Testnet may have been reset.",
  "other-program": "This contract does not run the published Last Carbon program.",
  malformed: "The stored record is not a readable edition.",
};

export class ReadError extends Error {
  readonly reason: Unreadable;
  constructor(reason: Unreadable) {
    super(UNREADABLE[reason]);
    this.reason = reason;
  }
}

export function ledgerKeys(contractId: string, wasmHash: string) {
  return {
    instance: xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: Address.fromString(contractId).toScAddress(),
        key: xdr.ScVal.scvLedgerKeyContractInstance(),
        durability: xdr.ContractDataDurability.persistent,
      }),
    ),
    code: xdr.LedgerKey.contractCode(
      new xdr.LedgerKeyContractCode({ hash: new xdr.Hash(fromHex(wasmHash)) }),
    ),
  };
}

/** Finds the contract instance and checks which code it runs. */
function instanceOf(data: xdr.LedgerEntryData, contractId: string, wasmHash: string) {
  if (data.type !== "contractData") return undefined;
  const { contract, val } = data.contractData;
  if (Address.fromScAddress(contract).toString() !== contractId) return undefined;
  if (val.type !== "scvContractInstance") throw new ReadError("malformed");
  const { executable, storage } = val.instance;
  if (
    executable.type !== "contractExecutableWasm" ||
    toHex(executable.wasmHash.value) !== wasmHash
  ) {
    throw new ReadError("other-program");
  }
  return storage ?? [];
}

function storedEdition(storage: xdr.ScMapEntry[]): Edition {
  const entry = storage.find(
    ({ key }) => key.type === "scvSymbol" && key.sym.toString() === "edition",
  );
  if (!entry) throw new ReadError("malformed");
  try {
    const edition = decodeEdition(entry.val);
    // The program computed these; recomputing them here catches any disagreement.
    if (fingerprint(printPad(edition)) !== fingerprint(edition)) {
      throw new ReadError("malformed");
    }
    return edition;
  } catch {
    throw new ReadError("malformed");
  }
}

export async function readEdition(
  server: LedgerReader,
  contractId: string,
  wasmHash: string,
): Promise<LiveEdition> {
  if (!StrKey.isValidContract(contractId)) throw new ReadError("bad-address");
  const keys = ledgerKeys(contractId, wasmHash);
  const { entries, latestLedger } = await server.getLedgerEntries(
    keys.instance,
    keys.code,
  );

  let storage: xdr.ScMapEntry[] | undefined;
  let hasCode = false;
  const lifetimes: number[] = [];
  for (const { val, liveUntilLedgerSeq = 0 } of entries) {
    // An archived entry is still returned by some servers; it is not live.
    if (liveUntilLedgerSeq < latestLedger) continue;
    if (val.type === "contractCode") {
      if (toHex(hash(val.contractCode.code)) !== wasmHash) continue;
      hasCode = true;
    } else {
      storage ??= instanceOf(val, contractId, wasmHash);
    }
    lifetimes.push(liveUntilLedgerSeq);
  }
  if (!storage || !hasCode) throw new ReadError("missing");

  return {
    contractId,
    wasmHash,
    edition: storedEdition(storage),
    ledger: latestLedger,
    liveUntilLedger: Math.min(...lifetimes),
  };
}
