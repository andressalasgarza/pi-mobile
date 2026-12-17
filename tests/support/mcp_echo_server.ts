// A stdio MCP server with one tool, `echo`, for tests: newline-delimited JSON-RPC on stdin/stdout.
import { createInterface } from "node:readline";

type Request = { id?: number | string; method: string; params?: { protocolVersion?: string; arguments?: { text?: string } } };

const ECHO_TOOL = {
	name: "echo",
	description: "Echo the text back",
	inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
};

const answer = (request: Request): unknown => {
	switch (request.method) {
		case "initialize":
			return {
				protocolVersion: request.params?.protocolVersion ?? "2025-06-18",
				capabilities: { tools: {} },
				serverInfo: { name: "echo", version: "0" },
			};
		case "tools/list":
			return { tools: [ECHO_TOOL] };
		case "tools/call":
			return { content: [{ type: "text", text: `echo: ${request.params?.arguments?.text ?? ""}` }] };
		default:
			return {};
	}
};

for await (const line of createInterface({ input: process.stdin })) {
	if (!line.trim()) continue;
	const request = JSON.parse(line) as Request;
	if (request.id === undefined) continue;
	process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: request.id, result: answer(request) })}\n`);
}
