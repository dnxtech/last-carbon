/** The recorded Testnet answers, in the shapes the app's code reads. */
import { xdr } from "@stellar/stellar-sdk";
import deployment from "../deployment.json" with { type: "json" };
import type { History, HistoryRecord } from "../src/net/provenance.ts";
import type { LedgerReader } from "../src/net/read.ts";
import recording from "./fixtures/testnet.json" with { type: "json" };

export { deployment, recording };

export const transactions = recording.transactions as Record<string, HistoryRecord>;

export const history: History = async (hash) => transactions[hash];

export function ledgerEntries() {
  const { entries, latestLedger } = recording.ledgerEntries;
  return {
    latestLedger,
    entries: entries.map((entry) => ({
      val: xdr.LedgerEntryData.fromXdr(entry.xdr, "base64"),
      liveUntilLedgerSeq: entry.liveUntilLedgerSeq,
    })),
  };
}

export const reader = (answer = ledgerEntries()): LedgerReader =>
  ({ getLedgerEntries: async () => answer }) as unknown as LedgerReader;
