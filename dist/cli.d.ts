import type { FetchLike } from "./github/client.js";
export interface CliIo {
    env: Record<string, string | undefined>;
    fetch: FetchLike;
    stdout: (s: string) => void;
    stderr: (s: string) => void;
    now?: () => Date;
    /**
     * The token the gh CLI is signed in with for a host, or undefined. Asked only
     * when no --token-env was given and GITHUB_TOKEN is unset or empty. bin.ts
     * wires the real one (src/gh-token.ts); the Action passes none.
     */
    ghToken?: (host: string) => Promise<string | undefined>;
    /**
     * Runs Cejel's `cejel` program with these arguments and resolves to its exit code, or to
     * undefined when it is not installed. bin.ts wires the real one (src/cejel.ts). Darz never
     * imports Cejel (AGPL-3.0-only).
     */
    runCejel?: (args: string[]) => Promise<number | undefined>;
    /**
     * Runs Dunstan's `dunstan` program with these arguments and this whole environment, and
     * resolves to its exit code, or to undefined when it is not installed. bin.ts wires the real
     * one (src/dunstan.ts). Darz never imports Dunstan (AGPL-3.0-only).
     */
    runDunstan?: (args: string[], env: Record<string, string | undefined>) => Promise<number | undefined>;
}
export declare const HELP = "Usage: darz <command> [options]\n\nDarz is three checks under one command.\n\nCommands:\n  gate     the gate check: whether a repository's gate holds against AI coding\n           agents, read from its settings and files (GET requests only)\n  claim    the claim check: runs Dunstan's dunstan check, a separate program\n           you install yourself (dunstan, AGPL-3.0-only)\n  attest   the release certificate: runs Cejel's cejel attest, a separate\n           program you install yourself (@cejel/cejel, AGPL-3.0-only)\n\ndarz <owner>/<repo>, with no command, runs the gate check, as before.\n\n  --version              print the version\n  --help                 print this help\n\nRun darz gate --help for the gate check's options.\n";
export declare const CLAIM_USAGE = "Usage: darz claim <arguments for dunstan check>\n\ndarz claim runs Dunstan's claim check, dunstan check, with the same arguments,\nand exits with its code: 0 pass, 1 fail, 2 unverifiable, 3 no record.\ndunstan check compares a coding agent's completion report with the\nrepository's record. Run dunstan check --help for its options.\n\nToken: dunstan check reads GITHUB_TOKEN. When it is unset or empty, darz\npasses the gh CLI's sign-in (gh auth token) to dunstan as GITHUB_TOKEN, in its\nenvironment only.\n\nDunstan is a separate program under AGPL-3.0-only. Darz does not bundle it:\ninstall it yourself with npm install --global dunstan\n";
export declare const ATTEST_USAGE = "Usage: darz attest <owner>/<repo> --release <tag|sha> --gate <file> --out <dir> [options]\n\ndarz attest runs Cejel's release certificate command, cejel attest, with the same\narguments, and exits with its code: 0 holds, 1 failed, 2 not known, 64 usage.\nCejel builds the release record from the gate record and the claim records and\nrenders the certificate. Run cejel attest --help for its options.\n\nCejel is a separate program under AGPL-3.0-only. Darz does not bundle it:\ninstall it yourself with npm install --global @cejel/cejel\n";
export declare const GATE_USAGE = "Usage: darz gate <owner>/<repo> [options]\n\ndarz <owner>/<repo> [options], with no command, still works and runs the same check.\n\nReads a GitHub repository's settings and files (GET requests only) and reports,\nper check, pass, fail or unverifiable.\n\nToken: --token-env <name> if given (that variable only); else GITHUB_TOKEN;\nelse the gh CLI's sign-in (gh auth token); else none, which GitHub limits to\n60 reads an hour.\n\nOptions:\n  --agent <login>        an agent's user login (repeatable)\n  --agent-app <slug>     an agent's GitHub App slug, or slug=id (repeatable)\n  --gate <glob>          an extra gate-file pattern (repeatable)\n  --merges <n>           merged pull requests to read for check 6 (default 50)\n  --out <dir>            output directory (default ./darz-out)\n  --api-url <url>        API base URL (default https://api.github.com)\n  --token-env <name>     the only environment variable to read the token from\n                         (default: GITHUB_TOKEN, then gh auth token)\n  --ref <sha>            the commit check 7 runs lessons over (default: the default\n                         branch's head); lessons are always read from the head\n  --graphql-ruleset-roles[=true|false]\n                         also read ruleset bypass role names with GitHub's GraphQL API\n                         (POST, compiled read-only queries; off by default)\n  --version              print the version\n  --help                 print this help\n\nExit codes: 0 every check passed; 1 a check failed; 2 none failed but one is\nunverifiable, or GitHub refused the repository read for rate limiting; 3 the\nrepository could not be read; 64 usage error.\n";
/**
 * The host the gh CLI keeps a sign-in for, given the API URL: github.com for
 * api.github.com, <tenant>.ghe.com for GHE.com's api.<tenant>.ghe.com, and
 * otherwise the API URL's own host (GitHub Enterprise Server).
 */
export declare function ghHost(apiUrl: string): string;
export declare function main(argv: string[], io: CliIo): Promise<number>;
