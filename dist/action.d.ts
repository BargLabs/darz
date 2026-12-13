import type { FetchLike } from "./github/client.js";
export declare const ACTION_INPUTS: readonly ["repository", "token", "agents", "agent-apps", "gates", "merges", "out-dir", "api-url", "fail-on", "graphql-ruleset-roles"];
export type FailOn = "fail" | "unverifiable" | "never";
export interface ActionRun {
    argv: string[];
    env: Record<string, string>;
    failOn: FailOn;
    outDir: string;
}
export declare function inputsToRun(env: Record<string, string | undefined>): ActionRun;
/**
 * The step's exit code. A failed check fails the step unless fail-on is never;
 * an unverifiable row fails it only with fail-on unverifiable. An unreadable
 * repository (3), a usage error (64) or an internal error (70) always fails it.
 */
export declare function actionExitCode(darzExit: number, failOn: FailOn): 0 | 1;
export interface ActionIo {
    env: Record<string, string | undefined>;
    fetch: FetchLike;
    stdout: (s: string) => void;
    stderr: (s: string) => void;
    now?: () => Date;
}
export declare function runAction(io: ActionIo): Promise<number>;
/**
 * Whether this module is the script Node was started with. Both paths are
 * resolved through symlinks first: Node resolves the main module's real path
 * for import.meta.url but leaves argv[1] as given, and a mismatch would make
 * the step exit 0 without running any check.
 */
export declare function isEntryPoint(moduleUrl: string, argv1: string | undefined): boolean;
