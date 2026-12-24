/**
 * Records what Testnet and Horizon answer for the published edition, so that the
 * tests can replay real bytes without the network. `npm run deploy` calls this;
 * the app itself never reads the recording.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { HORIZON_URL, RPC_URL } from "../src/net/config.ts";
import { ledgerKeys } from "../src/net/read.ts";

export interface Deployed {
  contractId: string;
  wasmHash: string;
  uploadTx: string;
  createTx: string;
}

async function json(url: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return (await response.json()) as Record<string, unknown>;
}

async function transaction(hash: string) {
  const record = await json(`${HORIZON_URL}/transactions/${hash}`);
  const { successful, envelope_xdr, ledger, created_at } = record;
  return { successful, envelope_xdr, ledger, created_at };
}

export async function capture(deployed: Deployed): Promise<void> {
  const keys = ledgerKeys(deployed.contractId, deployed.wasmHash);
  const { result } = await json(RPC_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getLedgerEntries",
      params: { keys: [keys.instance, keys.code].map((key) => key.toXdr("base64")) },
    }),
  });
  const recording = {
    note: "A recording for offline tests. It is not a live read.",
    recordedAt: new Date().toISOString(),
    ledgerEntries: result,
    transactions: {
      [deployed.uploadTx]: await transaction(deployed.uploadTx),
      [deployed.createTx]: await transaction(deployed.createTx),
    },
  };
  const file = new URL("../test/fixtures/testnet.json", import.meta.url);
  writeFileSync(file, `${JSON.stringify(recording, null, 2)}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { default: deployed } = await import("../deployment.json", {
    with: { type: "json" },
  });
  await capture(deployed);
}
