import { afterEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { fauxAssistantMessage, fauxToolCall } from "@earendil-works/pi-ai";
import type { SseEvent } from "../src/types.ts";
import { agentEventTypes, cleanupAgentDirs, startFauxSession, waitFor } from "./support/faux_runtime.ts";

afterEach(cleanupAgentDirs);

const ECHO_SERVER = join(import.meta.dir, "support", "mcp_echo_server.ts");

const mcpConfig = (exposure: "direct" | "deferred"): string =>
	JSON.stringify({ mcpServers: { echo: { command: process.execPath, args: [ECHO_SERVER], exposure } } });

const toolResults = (events: SseEvent[]): string[] =>
	events.flatMap((event) =>
		event.type === "agent_event" && event.event.type === "tool_execution_end" ? [JSON.stringify(event.event.result)] : [],
	);

describe("mcp in web sessions", () => {
	test("an mcp.json server's direct tool is callable, like in the CLI", async () => {
		const session = await startFauxSession([], { agentFiles: { "mcp.json": mcpConfig("direct") } });
		session.faux.setResponses([
			fauxAssistantMessage(fauxToolCall("mcp__echo__echo", { text: "hi" }, { id: "call_echo" }), { stopReason: "toolUse" }),
			fauxAssistantMessage("done"),
		]);
		const { runtime, sessionId, clientId, events } = session;

		await runtime.handleCommand(sessionId, { type: "prompt", clientId, text: "echo hi" });
		await waitFor(() => agentEventTypes(events).includes("agent_settled"), 15_000);

		expect(toolResults(events).join("\n")).toContain("echo: hi");
		await runtime.release(sessionId, { clientId });
	}, 20_000);

	test("a deferred server's tools are found through tool_search", async () => {
		const session = await startFauxSession([], { agentFiles: { "mcp.json": mcpConfig("deferred") } });
		session.faux.setResponses([
			fauxAssistantMessage(fauxToolCall("tool_search", { query: "echo" }, { id: "call_search" }), { stopReason: "toolUse" }),
			fauxAssistantMessage("done"),
		]);
		const { runtime, sessionId, clientId, events } = session;

		await runtime.handleCommand(sessionId, { type: "prompt", clientId, text: "find echo" });
		await waitFor(() => agentEventTypes(events).includes("agent_settled"), 15_000);

		expect(toolResults(events).join("\n")).toContain("mcp__echo__echo");
		await runtime.release(sessionId, { clientId });
	}, 20_000);
});
