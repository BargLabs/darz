export type Env = Record<string, string | undefined>;
/**
 * Runs the program `name` from the PATH in `env` with `args` unchanged (no shell), and resolves
 * to its exit code. Resolves to undefined when no such program is found. A run ended by a signal
 * resolves to 70, Darz's internal-error code.
 *
 * On Windows an npm install puts `<name>.cmd` on PATH, a batch file Node will not run without a
 * shell. Darz does not hand it to cmd.exe: it reads the script path out of the shim and runs that
 * script with Node itself, so no argument passes through cmd.exe. A `<name>.cmd` that is not an
 * npm or pnpm shim is not run: `notShim` is written to stderr (when stdio is "inherit") and the
 * call resolves to 70.
 */
export declare function spawnProgram(name: string, args: string[], env?: Env, stdio?: "inherit" | "ignore", platform?: NodeJS.Platform, notShim?: string): Promise<number | undefined>;
