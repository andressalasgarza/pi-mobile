/**
 * Anti-corruption layer barrel for @mariozechner/pi-coding-agent.
 *
 * RULE: only files inside src/sdk/ may import from "@mariozechner/*".
 * Everything else in src/ imports from "./sdk" (or "./sdk/types").
 *
 * Why: the SDK is pre-1.0 and ships breaking changes between minor bumps
 * (e.g. 0.53 → 0.70 made ModelRegistry's constructor private, renamed
 * `auto_compaction_end` → `compaction_end`, dropped `AgentMessage` from
 * public exports). Containing those imports here means each bump is a
 * localized patch instead of a codebase-wide hunt.
 *
 * To enforce on a bump:
 *   $ grep -rn "@mariozechner/" src/ --include="*.ts" | grep -v "src/sdk/"
 *   (should print nothing)
 */
export * from "./runtime.ts";
export type * from "./types.ts";
