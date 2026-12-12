// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

/**
 * The token the GitHub CLI is signed in with, for one host: `gh auth token
 * --hostname <host>`, run directly (no shell) with fixed arguments and a short
 * timeout. Any failure (gh missing, a non-zero exit, a timeout, empty or
 * unexpected output) gives no token, silently: the caller then runs
 * unauthenticated and says how to fix it. The token is returned, never printed.
 */

import { execFile } from "node:child_process";

export const GH_TIMEOUT_MS = 5000;

export interface GhExecOptions {
  encoding: "utf8";
  timeout: number;
  shell: false;
  windowsHide: true;
  maxBuffer: number;
}

export type ExecFileLike = (
  file: string,
  args: readonly string[],
  options: GhExecOptions,
  callback: (error: Error | null, stdout: string, stderr: string) => void,
) => unknown;

/** A host name with an optional port, as URL.host gives it. Nothing gh could read as an option. */
const HOST = /^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?(?::[0-9]{1,5})?$/;

export function ghAuthToken(host: string, run: ExecFileLike = execFile as unknown as ExecFileLike): Promise<string | undefined> {
  if (!HOST.test(host)) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    try {
      run(
        "gh",
        ["auth", "token", "--hostname", host],
        { encoding: "utf8", timeout: GH_TIMEOUT_MS, shell: false, windowsHide: true, maxBuffer: 64 * 1024 },
        (error, stdout) => {
          if (error) return resolve(undefined);
          const token = String(stdout ?? "").trim();
          resolve(token.length > 0 && !/\s/.test(token) ? token : undefined);
        },
      );
    } catch {
      resolve(undefined);
    }
  });
}
