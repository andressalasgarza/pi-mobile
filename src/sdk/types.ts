/**
 * Re-exported / reconstituted types from @mariozechner/pi-coding-agent.
 *
 * This file is the ONLY place outside src/sdk/ that should reference SDK types.
 * Centralizing here means a renamed/removed SDK export breaks compilation in
 * exactly one place, with a clear note on the workaround.
 *
 * If a type below stops resolving on an SDK bump, fix it here, not at call sites.
 */
import type { AgentSession as SdkAgentSession } from "@mariozechner/pi-coding-agent";

export type { AgentSession, AgentSessionEvent } from "@mariozechner/pi-coding-agent";

/**
 * `AgentMessage` was removed from the public exports in pi-coding-agent ~0.6x.
 * Reconstitute from AgentSession["messages"] so call sites keep working without
 * a flag-day rename.
 */
export type AgentMessage = SdkAgentSession["messages"][number];
