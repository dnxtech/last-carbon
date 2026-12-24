**Demo video (2:09, narrated)**

https://github.com/user-attachments/assets/070e573b-c300-4e7d-acac-94845f31ec73

[Download the MP4](docs/demo.mp4?raw=true)

# Last Carbon

**Which copy first loses your mark?** A digital tear-off pad on Stellar: draw on the
top sheet, cut a stencil for each copy, and a contract computes every sheet and names
the first one on which a mark has vanished.

## The problem

Make a chain of copies where each one keeps only what its stencil lets through from the
copy before. A letter is whole on sheet 1 and missing on the last sheet. Looking at the
last sheet does not say which step took its final stroke, and checking each stencil
against the original drawing gives the wrong answer: it brings back cells that an
earlier step had already removed.

## Who it is for

An illustrator making a layered digital tear-off pad who wants to know, before
releasing it, which copy first drops a chosen mark, and who wants to hand readers an
edition they can check. This is a premise, not a finding: we have not done user
research and claim no demand.

Painting programs can already produce the same pixels. Krita, for example, has
[clone layers](https://docs.krita.org/en/reference_manual/layers_and_masks/clone_layers.html)
and
[transparency masks](https://docs.krita.org/en/reference_manual/layers_and_masks/transparency_masks.html).
Last Carbon does not replace them. What it adds is narrow: the published edition itself
says where each mark is first gone, and anyone can check that against a public ledger
without the artist's files.

## What it does

- **The published edition.** A three-cell letter I and a separate dot. Stencil 1 passes
  the top two cells of the I, and the dot. Stencil 2 passes the bottom cell, and the
  dot. Press **Trace I**: the three sheets are read from Testnet, the I has 3, then 2,
  then 0 cells, the dot is on all three, and sheet 3 is marked as the first without
  the I.
- **The common mistake.** One tick box shows what you would get by laying each stencil
  on the drawing instead: the bottom cell of the I comes back. It is labelled as not
  being the edition.
- **Draw your own.** Grids up to 8×8, up to 4 named marks, 2 to 6 sheets, with a
  preview as you draw. **Check on Testnet** creates a new contract that computes your
  sheets, and gives you a link to it. No wallet: the page makes a throwaway Testnet key
  and asks Friendbot, the Testnet faucet, to fund it.
- **Check it yourself.** Under every edition: the contract ID, the program it runs, the
  upload and creation transactions, the ledger it was read at, and how long it is kept.
- **Nothing stale.** If the edition cannot be read, the page clears it and says why.

## Run it

You need Node 22.12 or newer and a browser.

```bash
npm ci --ignore-scripts && npm start
```

Open http://localhost:4310 and press **Trace I**. No keys, settings or payment.

## On Stellar

<!-- deployment:start -->

Public Testnet, deployed 2026-12-24.

- Contract: [`CAAODW7FV67LXZKA2IZSY75U5VL4HB3BZ5YVAY2DIXT6IZY47QTO4J7S`](https://stellar.expert/explorer/testnet/contract/CAAODW7FV67LXZKA2IZSY75U5VL4HB3BZ5YVAY2DIXT6IZY47QTO4J7S)
- Wasm SHA-256: `5fc6383f8136f70b2d181f454e7587761329dd4e3139c0cdf49b46c12832bfee`
- Upload transaction: [`df7cc33808c155d9437b547ddd6c06f3bd773ce5c15acb0b5707087cd6573054`](https://stellar.expert/explorer/testnet/tx/df7cc33808c155d9437b547ddd6c06f3bd773ce5c15acb0b5707087cd6573054)
- Creation transaction: [`d75f0a48794d65c1ff19293177c4c4ba3106f52bc61cb84786a425828fd9c11e`](https://stellar.expert/explorer/testnet/tx/d75f0a48794d65c1ff19293177c4c4ba3106f52bc61cb84786a425828fd9c11e)

Read the published edition with the
[Stellar CLI](https://developers.stellar.org/docs/tools/cli). A public address is
enough for a read, so no key is needed:

```bash
stellar contract invoke --network testnet --source-account GAVPXMK4WNPKESHJRT2JXODRC5IE2K65XZCAGOFCDBQT7YBU7NJLCLY4 --id CAAODW7FV67LXZKA2IZSY75U5VL4HB3BZ5YVAY2DIXT6IZY47QTO4J7S --send=no -- edition
```

<!-- deployment:end -->

## How it works

```
drawing + stencils ──▶ constructor computes every sheet ──▶ contract instance storage
                                                                     │
  page / CLI ◀── one getLedgerEntries call: the edition and its code ┘
  page / CLI ◀── Horizon: the upload and creation transactions
```

- **The contract** ([`contracts/edition/src/lib.rs`](contracts/edition/src/lib.rs)) has
  a constructor and one view, `edition`. The constructor checks the input, computes
  each sheet from the sheet before it (cells are bits of a `u64`), records the first
  sheet on which each mark is gone, and extends its own lifetime as far as the network
  allows. Nothing can change an edition afterwards.
- **Every edition is its own contract** running the same Wasm, so your drawing is
  computed and proven the same way as the published one.
- **The read** asks for the contract instance and its code in one request. The page
  shows the edition only if the instance runs the published Wasm, the code hashes to
  it, and the stored sheets match a recomputation from the stored drawing and stencils.
- **The transactions** come from Horizon, because Soroban RPC keeps them for
  [about 7 days](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getTransaction).
  A creation transaction fixes the contract ID, the program, the drawing and the
  stencils, and the page checks all four. If history cannot be reached, the page says
  those checks were not made.

What Stellar adds: the sheets are computed by public code, stored beside the inputs,
fixed at creation, and readable by anyone without the artist's server.

## Check it without the page

```bash
npm run check
```

reads the published edition and checks both transactions. For another edition:
`npm run check -- CONTRACT_ID CREATION_TX_HASH`.

The Stellar CLI command for the published edition is under
[On Stellar](#on-stellar). Cells come back as the bits of a number,
`row × width + column`.

## Tests

```bash
npm test               # the pad logic, ledger reading and transaction checks
npm run test:ui        # the app in your installed Google Chrome, offline
npm run test:live      # against Testnet, including publishing a drawing from the page
cargo test             # the contract
npm run lint && npm run typecheck && cargo clippy --all-targets -- -D warnings
```

The offline tests replay a labelled recording of the real chain answers
(`test/fixtures/testnet.json`). The app never reads that file. A CI job on macOS
(Apple silicon), the platform the contract was deployed from, rebuilds it and fails if
its hash differs from the deployed one. Building the same source on Linux gives
different bytes.

## After a Testnet reset

Testnet is
[reset from time to time](https://developers.stellar.org/docs/networks), which deletes
every contract. With the [Stellar CLI](https://developers.stellar.org/docs/tools/cli)
and the Rust toolchain in `rust-toolchain.toml` installed:

```bash
npm run deploy
```

builds the contract, deploys it with a new throwaway key, and rewrites
`deployment.json`, the table above and the test recording.

## Limits

- Testnet only. Nothing here has value, and editions disappear at a reset or when
  their lifetime ends (about six months after creation, unless someone extends it).
- A model of pixels, not of carbon paper, ink or printing. Cells are on or off.
- Small pads: at most 8×8 cells, 4 marks and 6 sheets.
- Editions and their mark names are public and cannot be deleted. Do not put anything
  private in them.
- The browser's throwaway key is kept in local storage. It holds only play money.

## Not done

- Not tried with illustrators or any other users.
- Phone layout is tested at a phone-sized window, not on a physical phone.
- Signing with your own wallet is not offered; publishing uses a throwaway Testnet key.

## License

[MIT](LICENSE)
