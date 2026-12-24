/** Writes the Testnet table in README.md from deployment.json. */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { contractLink, transactionLink } from "../src/net/config.ts";

export interface Deployment {
  deployedAt: string;
  contractId: string;
  wasmHash: string;
  uploadTx: string;
  createTx: string;
  deployer: string;
}

const START = "<!-- deployment:start -->";
const END = "<!-- deployment:end -->";

export function deploymentBlock(deployment: Deployment): string {
  const { deployedAt, contractId, wasmHash, uploadTx, createTx, deployer } = deployment;
  return [
    START,
    "",
    `Public Testnet, deployed ${deployedAt.slice(0, 10)}.`,
    "",
    `- Contract: [\`${contractId}\`](${contractLink(contractId)})`,
    `- Wasm SHA-256: \`${wasmHash}\``,
    `- Upload transaction: [\`${uploadTx}\`](${transactionLink(uploadTx)})`,
    `- Creation transaction: [\`${createTx}\`](${transactionLink(createTx)})`,
    "",
    "Read the published edition with the",
    "[Stellar CLI](https://developers.stellar.org/docs/tools/cli). A public address is",
    "enough for a read, so no key is needed:",
    "",
    "```bash",
    `stellar contract invoke --network testnet --source-account ${deployer} --id ${contractId} --send=no -- edition`,
    "```",
    "",
    END,
  ].join("\n");
}

export function updateReadme(deployment: Deployment): void {
  const file = fileURLToPath(new URL("../README.md", import.meta.url));
  const text = readFileSync(file, "utf8");
  const from = text.indexOf(START);
  const to = text.indexOf(END);
  if (from < 0 || to < from) throw new Error("README.md has no deployment block");
  writeFileSync(
    file,
    text.slice(0, from) + deploymentBlock(deployment) + text.slice(to + END.length),
  );
}
