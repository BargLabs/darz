// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

// Worker-compatible library entrypoint for @barglabs/darz.
// Exports the pure assessment and record builders without pulling in CLI or Action
// entrypoints (no node:fs, node:child_process, node:path, or node:url).

export { type Assessment, type AssessOptions, assess, type ReadEntry } from "./assess.js";
export {
  CHECK_IDS,
  CHECK_TITLES,
  type CheckId,
  type CheckRow,
  type CheckStatus,
  type Reason,
} from "./checks/types.js";
export { exitCodeFor } from "./exit.js";
export type { FetchLike, RateLimitRetry, ReadLogEntry, ReadResult } from "./github/client.js";
export type { AgentIdentity } from "./identities.js";
export { buildRecord, type DarzRecord, type RecordOptions, serializeRecord } from "./record.js";
export { RECORD_FORMAT, TOOL_NAME, TOOL_VERSION } from "./version.js";
