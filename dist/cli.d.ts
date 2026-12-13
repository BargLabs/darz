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
}
export declare const HELP = "Usage: darz <command> [options]\n\nDarz is three checks under one command.\n\nCommands:\n  gate     the gate check: whether a repository's gate holds against AI coding\n           agents, read from its settings and files (GET requests only)\n  claim    planned: the claim check, which will compare a coding agent's\n           completion report with the repository's record\n  attest   planned: the release attestation, which will record what the\n           checks found for a release\n\ndarz <owner>/<repo>, with no command, runs the gate check, as before.\n\n  --version              print the version\n  --help                 print this help\n\nRun darz gate --help for the gate check's options.\n";
export declare const GATE_USAGE = "Usage: darz gate <owner>/<repo> [options]\n\ndarz <owner>/<repo> [options], with no command, still works and runs the same check.\n\nReads a GitHub repository's settings and files (GET requests only) and reports,\nper check, pass, fail or unverifiable.\n\nToken: --token-env <name> if given (that variable only); else GITHUB_TOKEN;\nelse the gh CLI's sign-in (gh auth token); else none, which GitHub limits to\n60 reads an hour.\n\nOptions:\n  --agent <login>        an agent's user login (repeatable)\n  --agent-app <slug>     an agent's GitHub App slug, or slug=id (repeatable)\n  --gate <glob>          an extra gate-file pattern (repeatable)\n  --merges <n>           merged pull requests to read for check 6 (default 50)\n  --out <dir>            output directory (default ./darz-out)\n  --api-url <url>        API base URL (default https://api.github.com)\n  --token-env <name>     the only environment variable to read the token from\n                         (default: GITHUB_TOKEN, then gh auth token)\n  --ref <sha>            the commit check 7 runs lessons over (default: the default\n                         branch's head); lessons are always read from the head\n  --graphql-ruleset-roles[=true|false]\n                         also read ruleset bypass role names with GitHub's GraphQL API\n                         (POST, compiled read-only queries; off by default)\n  --version              print the version\n  --help                 print this help\n\nExit codes: 0 every check passed; 1 a check failed; 2 none failed but one is\nunverifiable, or GitHub refused the repository read for rate limiting; 3 the\nrepository could not be read; 64 usage error.\n";
/**
 * The host the gh CLI keeps a sign-in for, given the API URL: github.com for
 * api.github.com, <tenant>.ghe.com for GHE.com's api.<tenant>.ghe.com, and
 * otherwise the API URL's own host (GitHub Enterprise Server).
 */
export declare function ghHost(apiUrl: string): string;
export declare function main(argv: string[], io: CliIo): Promise<number>;
