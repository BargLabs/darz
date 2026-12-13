import type { CheckRow } from "./checks/types.js";
export declare const EXIT: {
    readonly pass: 0;
    readonly fail: 1;
    readonly unverifiable: 2;
    readonly repositoryUnreadable: 3;
    readonly usage: 64;
    readonly internal: 70;
};
/**
 * An unverifiable row never exits 0. A repository read that GitHub refused for
 * rate limiting is not an unreadable repository: every row is unverifiable,
 * so the run exits 2.
 */
export declare function exitCodeFor(repositoryReadable: boolean, checks: readonly CheckRow[], repositoryRateLimited?: boolean): 0 | 1 | 2 | 3;
export declare const EXIT_MEANING: Record<number, string>;
