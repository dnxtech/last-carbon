/** Public Stellar Testnet. Nothing here can spend real money. */
export const NETWORK_PASSPHRASE = "Test SDF Network ; September 2015";
export const RPC_URL = "https://soroban-testnet.stellar.org";
export const HORIZON_URL = "https://horizon-testnet.stellar.org";
export const FRIENDBOT_URL = "https://friendbot.stellar.org";

const EXPLORER = "https://stellar.expert/explorer/testnet";
export const contractLink = (id: string) => `${EXPLORER}/contract/${id}`;
export const transactionLink = (hash: string) => `${EXPLORER}/tx/${hash}`;
export const accountLink = (address: string) => `${EXPLORER}/account/${address}`;

/** The average Testnet ledger closes about every five seconds. */
export const SECONDS_PER_LEDGER = 5;
