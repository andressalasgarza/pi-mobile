import type { AgentSession } from "./sdk/types.ts";
import type { ApiSlashCommand, SlashClientAction } from "./types.ts";

export interface ParsedSlash {
	name: string;
	args: string;
}

export function parseSlashCommand(text: string): ParsedSlash | null {
	const trimmed = text.trim();
	if (!trimmed.startsWith("/")) return null;
	const body = trimmed.slice(1);
	const match = body.match(/^([A-Za-z0-9][A-Za-z0-9_-]*)(?:\s+([\s\S]*))?$/);
	if (!match) return null;
	return { name: match[1]!.toLowerCase(), args: (match[2] ?? "").trim() };
}

export interface SlashContext {
	session: AgentSession;
	releaseSession: () => Promise<void>;
}

export interface SlashOutcome {
	ok: boolean;
	title?: string;
	message?: string;
	actions?: SlashClientAction[];
	/** if true, server should also feed the original text into session.prompt() */
	passthrough?: boolean;
}

interface BuiltinHandler {
	name: string;
	description: string;
	run(ctx: SlashContext, args: string): Promise<SlashOutcome>;
}

function formatStats(stats: ReturnType<AgentSession["getSessionStats"]>): string {
	const t = stats.tokens;
	const lines = [
		`session id : ${stats.sessionId}`,
		stats.sessionFile ? `file       : ${stats.sessionFile}` : null,
		`messages   : ${stats.totalMessages} (${stats.userMessages} user, ${stats.assistantMessages} assistant)`,
		`tools      : ${stats.toolCalls} calls / ${stats.toolResults} results`,
		`tokens in  : ${t.input.toLocaleString()}`,
		`tokens out : ${t.output.toLocaleString()}`,
		`cache R/W  : ${t.cacheRead.toLocaleString()} / ${t.cacheWrite.toLocaleString()}`,
		`total      : ${t.total.toLocaleString()}`,
		`cost       : $${stats.cost.toFixed(4)}`,
	].filter(Boolean);
	return lines.join("\n");
}

function lastAssistantText(session: AgentSession): string | null {
	const messages = session.messages;
	for (let i = messages.length - 1; i >= 0; i--) {
		const m = messages[i] as { role?: string; content?: unknown };
		if (m?.role !== "assistant") continue;
		const c = m.content;
		if (typeof c === "string") return c;
		if (Array.isArray(c)) {
			const text = c
				.filter((p) => p && typeof p === "object" && (p as { type?: unknown }).type === "text")
				.map((p) => (p as { text: string }).text)
				.join("");
			if (text) return text;
		}
	}
	return null;
}

const BUILTINS: BuiltinHandler[] = [
	{
		name: "help",
		description: "Show available slash commands",
		async run() {
			const lines = BUILTINS.map((b) => `/${b.name.padEnd(10)}  ${b.description}`);
			return {
				ok: true,
				title: "Slash commands",
				message: lines.join("\n"),
			};
		},
	},
	{
		name: "hotkeys",
		description: "Show keyboard shortcuts",
		async run() {
			return {
				ok: true,
				title: "Keyboard shortcuts",
				message: [
					"Enter        send prompt (desktop)",
					"Shift+Enter  newline",
					"Esc          abort current run",
					"/            open slash command picker",
				].join("\n"),
			};
		},
	},
	{
		name: "session",
		description: "Show session info and stats",
		async run({ session }) {
			try {
				const stats = session.getSessionStats();
				return { ok: true, title: "Session", message: formatStats(stats) };
			} catch (e) {
				return { ok: false, message: e instanceof Error ? e.message : String(e) };
			}
		},
	},
	{
		name: "compact",
		description: "Compact session context (optional: extra instructions)",
		async run({ session }, args) {
			try {
				const result = await session.compact(args.length > 0 ? args : undefined);
				const before = (result as { tokensBefore?: number }).tokensBefore;
				const after = (result as { tokensAfter?: number }).tokensAfter;
				const summary =
					typeof before === "number" && typeof after === "number"
						? `compacted: ${before.toLocaleString()} → ${after.toLocaleString()} tokens`
						: "compaction complete";
				return { ok: true, title: "Compacted", message: summary };
			} catch (e) {
				return { ok: false, message: e instanceof Error ? e.message : String(e) };
			}
		},
	},
	{
		name: "export",
		description: "Export session to HTML",
		async run({ session }, args) {
			try {
				const path = await session.exportToHtml(args.length > 0 ? args : undefined);
				return {
					ok: true,
					title: "Exported",
					message: `Wrote ${path}`,
				};
			} catch (e) {
				return { ok: false, message: e instanceof Error ? e.message : String(e) };
			}
		},
	},
	{
		name: "copy",
		description: "Copy last assistant message to clipboard",
		async run({ session }) {
			const text = lastAssistantText(session);
			if (!text) return { ok: false, message: "No assistant message to copy." };
			return {
				ok: true,
				message: "Copied last assistant message.",
				actions: [{ kind: "copy_text", text }],
			};
		},
	},
	{
		name: "name",
		description: "Set session display name",
		async run({ session }, args) {
			if (!args) return { ok: false, message: "Usage: /name <new name>" };
			session.setSessionName(args);
			return { ok: true, message: `Renamed to "${args}".` };
		},
	},
	{
		name: "model",
		description: "Open model selector",
		async run() {
			return { ok: true, actions: [{ kind: "open_model_menu" }] };
		},
	},
	{
		name: "thinking",
		description: "Open thinking-level selector",
		async run() {
			return { ok: true, actions: [{ kind: "open_thinking_menu" }] };
		},
	},
	{
		name: "quit",
		description: "Release this session (return to native CLI)",
		async run() {
			return {
				ok: true,
				message: "Session released. You can resume in the native pi CLI.",
				actions: [{ kind: "release" as const }],
			};
		},
	},
];

const BUILTIN_BY_NAME = new Map(BUILTINS.map((b) => [b.name, b] as const));

export function listBuiltinSlashCommands(): ApiSlashCommand[] {
	return BUILTINS.map((b) => ({
		name: b.name,
		description: b.description,
		source: "builtin" as const,
	}));
}

export function isBuiltinSlash(name: string): boolean {
	return BUILTIN_BY_NAME.has(name.toLowerCase());
}

export async function dispatchBuiltinSlash(
	parsed: ParsedSlash,
	ctx: SlashContext,
): Promise<SlashOutcome> {
	const handler = BUILTIN_BY_NAME.get(parsed.name);
	if (!handler) {
		return {
			ok: false,
			message: `Unknown command: /${parsed.name}. Type /help for the list.`,
		};
	}
	try {
		return await handler.run(ctx, parsed.args);
	} catch (e) {
		return { ok: false, message: e instanceof Error ? e.message : String(e) };
	}
}

