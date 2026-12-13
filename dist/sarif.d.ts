import type { Assessment } from "./assess.js";
/**
 * The web URL of the GitHub instance behind an API URL, or null when it cannot be
 * told: github.com, GitHub Enterprise Server (`https://host/api/v3`) and GHE.com
 * (`https://api.SUBDOMAIN.ghe.com`).
 */
export declare function webUrlFor(apiUrl: string): string | null;
export declare function buildSarif(a: Assessment): Record<string, unknown>;
