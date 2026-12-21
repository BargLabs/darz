import { type Env } from "./program.js";
/**
 * Runs `dunstan` from the PATH in `env` with `args` unchanged (no shell), and resolves to its
 * exit code. Resolves to undefined when no `dunstan` program is found. A run ended by a signal
 * resolves to 70, Darz's internal-error code. On Windows it runs the script an npm or pnpm
 * `dunstan.cmd` shim names with Node, never through cmd.exe; a `dunstan.cmd` that is not such a
 * shim resolves to 70 (src/program.ts).
 */
export declare function spawnDunstan(args: string[], env?: Env, stdio?: "inherit" | "ignore", platform?: NodeJS.Platform): Promise<number | undefined>;
