/**
 * Translate a path glob into a regular expression body.
 *   `**` followed by `/`  any number of whole directories, including none
 *   `**`                  anything, across directories
 *   `*`                   anything within one path segment
 *   `?`                   one character within a path segment
 * Everything else is literal. Matching is case sensitive.
 */
export declare function globBody(glob: string): string;
