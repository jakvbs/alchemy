import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as Native from "@alchemy.run/domain/Native";
import { expect, it } from "@effect/vitest";
import { Pantry, PantryApi } from "./fixtures/Jar.model.ts";

/** What a script of this package says on its way out: nothing, where all is as written down. */
const said = (script: string): string => {
  try {
    execFileSync(
      process.execPath,
      [
        "--experimental-transform-types",
        "--disable-warning=ExperimentalWarning",
        fileURLToPath(new URL(`../scripts/${script}.ts`, import.meta.url)),
        "--check",
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
    return "";
  } catch (error) {
    return String((error as { stderr?: unknown }).stderr ?? error);
  }
};

// How much of `effect` the engine runs is written down (`scripts/compat.json`), function by
// function. A function that stops running, or one that newly runs and is not written down,
// fails here: `pnpm compat --write` writes it down again, and `pnpm compat` says what is next.
it("what the engine runs of effect is what is written down", () => {
  expect(said("compat")).toBe("");
}, 60_000);

// The engine runs the library's own code, taken from the `effect` that is installed when
// it is built, and what had to be written otherwise (`crates/symbolic/ports`). Each function
// is held to the source it was written from (`scripts/ports/<version>.json`): when `effect` is
// upgraded and writes one otherwise, this fails and names it, so that it is read again and
// held to the tests before `pnpm ports --write` writes the new source down. And it fails
// where a port writes a function exactly as the library does: none of the library's own
// code is kept in this repository.
it("each function the engine runs is still written as the library writes it", () => {
  expect(said("ports")).toBe("");
}, 60_000);

it("a mismatched engine cannot verify a model against another release of effect", () => {
  const request = Native.request(Pantry, {
    source: new URL("./fixtures/Jar.model.ts", import.meta.url),
    apis: [PantryApi],
    proofs: false,
    depth: 1,
  });
  expect(request.effectVersion).toBeDefined();
  const result = spawnSync(Native.binary(process.env.SYMBOLIC_BINARY) ?? "symbolic", [], {
    input: JSON.stringify({ ...request, effectVersion: "0.0.0" }),
    encoding: "utf8",
  });
  expect(result.status).toBe(2);
  expect(JSON.parse(result.stdout)).toMatchObject({
    failed: expect.stringContaining("the model uses 0.0.0"),
  });
});
