/**
 * The built app in the installed Google Chrome. Testnet and Horizon are answered
 * from the recording, so this needs no network and proves nothing about the chain;
 * test/live does that.
 */
import assert from "node:assert/strict";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page, type Route } from "playwright-core";
import { buildWeb } from "../../scripts/build-web.ts";
import { serve } from "../../scripts/static-server.ts";
import { recording, transactions } from "../recording.ts";

let servers: Server[];
let browser: Browser;
let url: string;

before(async () => {
  servers = await serve(await buildWeb(), 0);
  const { port } = servers[0]!.address() as { port: number };
  url = `http://localhost:${port}/`;
  browser = await chromium.launch({ channel: "chrome" });
});
after(async () => {
  await browser?.close();
  servers?.forEach((server) => server.close());
});

interface Network {
  ledger: boolean;
  history: boolean;
}

function ledger(route: Route, network: Network) {
  if (!network.ledger) return route.abort();
  const { id, method } = route.request().postDataJSON() as {
    id: number;
    method: string;
  };
  if (method !== "getLedgerEntries") return route.abort();
  return route.fulfill({
    json: { jsonrpc: "2.0", id, result: recording.ledgerEntries },
  });
}

function historyRecord(route: Route, network: Network) {
  if (!network.history) return route.abort();
  const hash = route.request().url().split("/").pop()!;
  const record = transactions[hash];
  return record ? route.fulfill({ json: record }) : route.fulfill({ status: 404 });
}

async function withPage(
  run: (page: Page, network: Network) => Promise<void>,
  viewport = { width: 1200, height: 900 },
): Promise<void> {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const network = { ledger: true, history: true };
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await context.route(/stellar\.org/, (route) => route.abort());
  await context.route(/soroban-testnet/, (route) => ledger(route, network));
  await context.route(/horizon-testnet/, (route) => historyRecord(route, network));
  try {
    await page.goto(url);
    await run(page, network);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

const text = async (page: Page, selector: string) =>
  (await page.textContent(selector)) ?? "";

const left = (page: Page) =>
  page.$$eval("#result .sheet", (sheets) => sheets.map((s) => s.dataset.left));

const state = (page: Page, check: string) =>
  page.getAttribute(`[data-check="${check}"]`, "data-state");

async function trace(page: Page) {
  await page.click("#trace");
  await page.waitForSelector("#result .verdict");
}

const settled = (page: Page) =>
  page.waitForFunction(() => !document.querySelector('[data-state="wait"]'));

test("before a read, only the drawing is shown", () =>
  withPage(async (page) => {
    assert.equal(await page.locator(".sheet.back").count(), 2);
    assert.equal(await page.locator("#result .verdict").count(), 0);
  }));

test("one trace shows all three sheets and the first one without the I", () =>
  withPage(async (page) => {
    await trace(page);
    await settled(page);

    assert.deepEqual(await left(page), ["3", "2", "0"]);
    assert.match(await text(page, ".verdict"), /first gone on sheet 3.*sheet 2/);
    assert.match(await text(page, '[data-sheet="2"] .pencil'), /last seen/);
    assert.match(await text(page, '[data-sheet="3"] .pencil'), /first gone/);
    for (const check of ["read", "program", "sheets", "upload", "creation"]) {
      assert.equal(await state(page, check), "ok", check);
    }

    await page.click(".chip.mark-1");
    assert.match(await text(page, "#result .verdict"), /“dot” survives to sheet 3/);
    assert.deepEqual(await left(page), ["1", "1", "1"]);
  }));

test("the common mistake is labelled as not being the edition", () =>
  withPage(async (page) => {
    await trace(page);
    await page.check("#mistake");
    assert.deepEqual(await left(page), ["3", "2", "1"]);
    assert.match(await text(page, ".warning"), /Not the edition/);
  }));

test("when the ledger cannot be read, the old result is cleared", () =>
  withPage(async (page, network) => {
    await trace(page);
    network.ledger = false;
    await page.click("#trace");
    await page.waitForSelector("#status.failed");

    assert.match(await text(page, "#status"), /Nothing is shown/);
    assert.equal(await text(page, "#result"), "");
  }));

test("without transaction history the read stands but is not vouched for", () =>
  withPage(async (page, network) => {
    network.history = false;
    await trace(page);
    await settled(page);

    assert.equal(await state(page, "read"), "ok");
    assert.equal(await state(page, "upload"), "warn");
    assert.equal(await state(page, "creation"), "warn");
  }));

test("a link to a contract with no edition shows nothing", () =>
  withPage(async (page) => {
    await page.fill(
      "#open-id",
      "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
    );
    await page.click("#open-form button");
    await page.waitForSelector("#status.failed");
    assert.equal(await text(page, "#result"), "");

    await page.fill("#open-id", "nope");
    await page.click("#open-form button");
    assert.match(await text(page, "#open-message"), /starts with C/);
  }));

test("drawing updates the preview, and an empty mark cannot be published", () =>
  withPage(async (page) => {
    assert.equal(await page.isDisabled("#publish"), true);
    const cell = (board: string, at: string) =>
      page.click(`[data-board="${board}"] [data-cell="${at}"]`);
    await cell("Drawing", "0-0");
    await cell("Drawing", "1-0");
    assert.equal(await page.isDisabled("#publish"), false);

    await cell("Stencil 2", "0-0");
    await cell("Stencil 2", "1-0");
    assert.match(await text(page, "#preview .verdict"), /first gone on sheet 3/);

    // The draft survives a reload.
    await page.reload();
    assert.match(await text(page, "#preview .verdict"), /first gone on sheet 3/);
  }));

test("cells can be drawn from the keyboard, and sheets added", () =>
  withPage(async (page) => {
    await page.focus('[data-board="Drawing"] [data-cell="2-2"]');
    await page.keyboard.press("Space");
    assert.equal(await page.getAttribute('[data-cell="2-2"]', "aria-pressed"), "true");
    await page.selectOption("#controls .sizes label:nth-child(3) select", "6");
    assert.equal(await page.locator("#preview .sheet").count(), 6);
    assert.equal(await page.locator(".board.stencil").count(), 5);
  }));

test("nothing scrolls sideways on a phone", () =>
  withPage(
    async (page) => {
      await trace(page);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.equal(width, 375);
    },
    { width: 375, height: 812 },
  ));
