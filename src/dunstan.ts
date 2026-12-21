// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

// darz claim runs Dunstan's claim check, `dunstan check`, as a separate program. Dunstan is
// AGPL-3.0-only and Darz is Apache-2.0: Darz neither bundles nor imports it. The user installs
// dunstan themselves; src/program.ts finds `dunstan` on PATH and runs it.
import { type Env, spawnProgram } from "./program.js";

const NOT_SHIM =
  "darz claim: the dunstan.cmd on PATH is not an npm shim, so darz cannot run it without a shell. Reinstall Dunstan with npm install --global dunstan.\n";

/**
 * Runs `dunstan` from the PATH in `env` with `args` unchanged (no shell), and resolves to its
 * exit code. Resolves to undefined when no `dunstan` program is found. A run ended by a signal
 * resolves to 70, Darz's internal-error code. On Windows it runs the script an npm or pnpm
 * `dunstan.cmd` shim names with Node, never through cmd.exe; a `dunstan.cmd` that is not such a
 * shim resolves to 70 (src/program.ts).
 */
export function spawnDunstan(
  args: string[],
  env: Env = process.env,
  stdio: "inherit" | "ignore" = "inherit",
  platform: NodeJS.Platform = process.platform,
): Promise<number | undefined> {
  return spawnProgram("dunstan", args, env, stdio, platform, NOT_SHIM);
}
