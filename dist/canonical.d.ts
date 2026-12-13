/**
 * JSON Canonicalization Scheme, RFC 8785: no whitespace, object keys sorted
 * by UTF-16 code units, strings and numbers serialised as ECMAScript's
 * JSON.stringify does. Values JSON cannot carry are refused, never dropped.
 */
export declare function canonicalize(value: unknown): string;
