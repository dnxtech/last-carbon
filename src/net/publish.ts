/**
 * Publishing: signs and sends a transaction, and creates an edition from a pad.
 * Used by the deploy script and, with a throwaway key, by the web app.
 */
import {
  Address,
  BASE_FEE,
  Keypair,
  Operation,
  rpc,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import type { Pad } from "../core/pad.ts";
import { fromHex, toHex } from "./bytes.ts";
import { constructorArgs } from "./codec.ts";
import { FRIENDBOT_URL, NETWORK_PASSPHRASE, RPC_URL } from "./config.ts";
import { contractIdFrom } from "./provenance.ts";

export const connect = () => new rpc.Server(RPC_URL);

/** Creates and funds the account with play money, if it does not exist yet. */
export async function fund(server: rpc.Server, address: string): Promise<void> {
  try {
    await server.getAccount(address);
    return;
  } catch {
    // Not on the ledger yet.
  }
  const response = await fetch(`${FRIENDBOT_URL}?addr=${address}`);
  if (!response.ok) {
    throw new Error(`Friendbot, the Testnet faucet, answered ${response.status}.`);
  }
}

/** Sends one operation and waits until a ledger has included it. */
export async function send(
  server: rpc.Server,
  signer: Keypair,
  operation: xdr.Operation,
): Promise<string> {
  const account = await server.getAccount(signer.publicKey());
  const transaction = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(operation)
    .setTimeout(120)
    .build();
  const prepared = await server.prepareTransaction(transaction);
  prepared.sign(signer);
  const sent = await server.sendTransaction(prepared);
  if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") {
    throw new Error(`Testnet did not accept the transaction (${sent.status}).`);
  }
  const result = await server.pollTransaction(sent.hash, { attempts: 60 });
  if (result.status !== "SUCCESS") {
    throw new Error(`Transaction ${sent.hash} ended as ${result.status}.`);
  }
  return sent.hash;
}

/** Creates a new contract whose constructor computes the pad's sheets. */
export async function createEdition(
  server: rpc.Server,
  signer: Keypair,
  wasmHash: string,
  pad: Pad,
): Promise<{ contractId: string; hash: string }> {
  const deployer = Address.fromString(signer.publicKey());
  const salt = crypto.getRandomValues(new Uint8Array(32));
  const contractId = contractIdFrom(
    xdr.ContractIdPreimage.contractIdPreimageFromAddress(
      new xdr.ContractIdPreimageFromAddress({
        address: deployer.toScAddress(),
        salt,
      }),
    ),
  );
  const hash = await send(
    server,
    signer,
    Operation.createCustomContract({
      address: deployer,
      wasmHash: fromHex(wasmHash) as Buffer,
      salt: salt as Buffer,
      constructorArgs: constructorArgs(pad),
    }),
  );
  return { contractId, hash };
}

export async function uploadProgram(
  server: rpc.Server,
  signer: Keypair,
  wasm: Uint8Array,
): Promise<{ wasmHash: string; hash: string }> {
  const hash = await send(
    server,
    signer,
    Operation.uploadContractWasm({ wasm: wasm as Buffer }),
  );
  const result = await server.getTransaction(hash);
  if (result.status !== "SUCCESS" || result.returnValue?.type !== "scvBytes") {
    throw new Error("The upload returned no program hash.");
  }
  return { wasmHash: toHex(result.returnValue.value.value), hash };
}
