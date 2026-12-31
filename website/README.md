# Alchemy Effect Website

This workspace contains the customer-facing docs site for Alchemy Effect.

## Build Pipeline

`pnpm build` generates brand assets, the API reference and the LLM text
exports before building the Astro site and its Pagefind index. `pnpm docs:check`
skips Open Graph image rendering. Both builds run through `build:astro`.

On Node 26, V8 can exhaust its JSON serializer buffer while bundling the
reference pages. The shared build command disables that fast path for
Astro only. Recheck a full reference build before removing the flag.

## Local Commands

- `pnpm build`
- `pnpm dev:site`
- `pnpm deploy`
- `pnpm destroy`

The dev server makes copy editable in the browser on the home page only. Set
`ALCHEMY_DOCS_EDIT=1` when launching it (e.g. `ALCHEMY_DOCS_EDIT=1 pnpm dev:site`)
to also edit docs and reference pages in place.

## Benchmark Snapshot

Measured locally on 2026-04-02:

- API reference generation: about `2.2s`
- Tailwind + browser bundle build: about `0.9s`
- Zola render: about `0.6s`
- Pagefind indexing: about `0.3s`
- Total built files in `dist/`: `693`
- Total built bytes in `dist/`: `3,120,670`
- Pagefind files: `350`
- Pagefind bytes: `633,383`

These numbers should be treated as a baseline for future changes to the docs
pipeline.
