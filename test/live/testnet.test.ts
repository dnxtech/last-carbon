/**
 * Against public Testnet and the installed Google Chrome: the published edition is
 * there, stays there, and a new drawing can be published from the page. Fails when
 * Testnet is down or has been reset (then run `npm run deploy`).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";
import deployment from "../../deployment.json" with { type: "json" };
import example from "../../data/example.json" with { type: "json" };
import { buildWeb } from "../../scripts/build-web.ts";
import { serve } from "../../scripts/static-server.ts";
import { fromPictures } from "../../src/core/example.ts";
import { fingerprint, printPad } from "../../src/core/pad.ts";
import { SECONDS_PER_LEDGER } from "../../src/net/config.ts";
import { horizon, proveCreation, proveUpload } from "../../src/net/provenance.ts";
import { connect } from "../../src/net/publish.ts";
import { readEdition } from "../../src/net/read.ts";

const { contractId, wasmHash, uploadTx, createTx } = deployment;
const pad = fromPictures(example);

test("the published edition is on the ledger and its transactions check out", async () => {
  const live = await readEdition(connect(), contractId, wasmHash);
  assert.equal(fingerprint(live.edition), fingerprint(printPad(pad)));
  // Testnet closes a ledger about every five seconds.
  const days = ((live.liveUntilLedger - live.ledger) * SECONDS_PER_LEDGER) / 86_400;
  console.log(`The edition is kept for about ${Math.floor(days)} more days.`);
  assert.ok(days > 14, "Extend its lifetime or deploy again");

  const upload = await proveUpload(horizon, uploadTx, wasmHash);
  const creation = await proveCreation(horizon, createTx, contractId, wasmHash, pad);
  assert.equal(upload.status, "confirmed");
  assert.equal(creation.status, "confirmed");
});

test("a drawing made in the page is computed by its own new contract", async () => {
  const servers = await serve(await buildWeb(), 0);
  const { port } = servers[0]!.address() as { port: number };
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage();
    await page.goto(`http://localhost:${port}/`);
    // An L whose foot is cut off by the second stencil.
    for (const at of ["0-0", "1-0", "2-0", "2-1"]) {
      await page.click(`[data-board="Drawing"] [data-cell="${at}"]`);
    }
    await page.click('[data-board="Stencil 2"] [data-cell="2-1"]');
    await page.click("#publish");
    await page.waitForURL(/#edition=C[A-Z2-7]{55}&tx=[0-9a-f]{64}$/, {
      timeout: 90_000,
    });
    await page.waitForSelector('[data-check="creation"][data-state="ok"]', {
      timeout: 60_000,
    });
    const left = await page.$$eval("#result .sheet", (sheets) =>
      sheets.map((sheet) => sheet.dataset.left),
    );
    assert.deepEqual(left, ["4", "4", "3"]);
    console.log(`Published ${page.url().split("#")[1]}`);
  } finally {
    await browser.close();
    servers.forEach((server) => server.close());
  }
});
