/** A throwaway Testnet key kept in this browser. It only ever holds play money. */
import { Keypair } from "@stellar/stellar-sdk";

const STORE = "last-carbon-testnet-key";

export function throwawayKey(): Keypair {
  const saved = localStorage.getItem(STORE);
  if (saved) {
    try {
      return Keypair.fromSecret(saved);
    } catch {
      // Replaced below.
    }
  }
  const key = Keypair.random();
  localStorage.setItem(STORE, key.secret());
  return key;
}
