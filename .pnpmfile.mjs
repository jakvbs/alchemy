import { access } from "node:fs/promises";
import { resolve } from "node:path";
import { bootstrap } from "./scripts/bootstrap-distilled.mjs";

export const hooks = {
  // Prisma Composer brings in the published runtime. Match the workspace's
  // TypeScript 5 peer for capnp-es. The local package has the same version
  // but declares capnp-es via "catalog:" and already supplies its own peer.
  readPackage(pkg) {
    if (
      pkg.name === "@alchemy.run/cloudflare-runtime" &&
      pkg.version === "2.0.0-beta.88" &&
      pkg.dependencies?.["capnp-es"] === "^0.0.17"
    ) {
      pkg.dependencies.typescript = "5.9.3";
    }
    return pkg;
  },
  async updateConfig(config) {
    // pnpm also runs this hook for parallel recursive tasks. Only bootstrap a
    // missing checkout; leave existing worktrees and their Git config alone.
    const checkout = resolve(import.meta.dirname, "submodules/distilled/.git");
    if (
      !(await access(checkout).then(
        () => true,
        () => false,
      ))
    ) {
      await bootstrap(import.meta.dirname);
    }
    return config;
  },
};
