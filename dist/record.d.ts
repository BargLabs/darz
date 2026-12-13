import type { Assessment, ReadEntry } from "./assess.js";
import type { CheckRow } from "./checks/types.js";
import type { AgentIdentity } from "./identities.js";
import { RECORD_FORMAT } from "./version.js";
export interface RecordOptions {
    agents: string[];
    agentApps: string[];
    gates: string[];
    merges: number;
    /**
     * Whether the opt-in GraphQL reader was asked for (the one exception to GET
     * only). Whether it ran is in `reads`: an entry starting `POST `.
     */
    graphqlRulesetRoles?: boolean;
    /** `--ref` as given, or null when check 7 ran over the default branch's head. */
    ref?: string | null;
}
export interface DarzRecord {
    format: typeof RECORD_FORMAT;
    tool: {
        name: string;
        version: string;
    };
    repository: string;
    apiUrl: string;
    defaultBranch: string | null;
    commitSha: string | null;
    /** The commit check 7 ran lessons over. */
    ref: string | null;
    readAt: string;
    options: RecordOptions;
    classicProtection: Assessment["classicProtection"];
    reads: ReadEntry[];
    agentIdentities: AgentIdentity[];
    checks: CheckRow[];
    summary: {
        pass: number;
        fail: number;
        unverifiable: number;
        context: number;
    };
    exitCode: 0 | 1 | 2 | 3;
}
export declare function buildRecord(a: Assessment, options: RecordOptions): DarzRecord;
/** The record's exact bytes (RFC 8785 canonical JSON, UTF-8) and their SHA-256. */
export declare function serializeRecord(record: DarzRecord): {
    bytes: Buffer;
    sha256: string;
};
