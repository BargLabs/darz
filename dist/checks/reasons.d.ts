import type { Reason } from "./types.js";
/** Every reason code a row can carry, with its message. docs/checks.md mirrors this table. */
export declare const REASONS: Record<string, string>;
export declare function reason(code: string, subjects?: string[]): Reason;
/** Collects reasons by code, keeping first-seen order and merging subjects. */
export declare class ReasonList {
    #private;
    add(code: string, ...subjects: string[]): this;
    get size(): number;
    has(code: string): boolean;
    list(order?: readonly string[]): Reason[];
}
