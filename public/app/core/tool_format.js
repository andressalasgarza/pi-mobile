import { safeStringify } from "./stringify.js";

export function toolPreviewLines(toolName) {
	if (toolName === "bash") return 5;
	if (toolName === "read" || toolName === "write") return 10;
	if (toolName === "grep") return 15;
	return 20;
}

function strArg(args, key) {
	return typeof args[key] === "string" ? args[key] : null;
}

function pathArg(args, fallback = ".") {
	return strArg(args, "path") ?? fallback;
}

function formatBash(args) {
	const cmd = strArg(args, "command") ?? safeStringify(args);
	return `$ ${cmd}`;
}

function formatGrep(args) {
	const pattern = strArg(args, "pattern");
	const p = pathArg(args);
	return pattern ? `grep /${pattern}/ in ${p}` : "grep";
}

function formatFind(args) {
	const pattern = strArg(args, "pattern");
	const p = pathArg(args);
	return pattern ? `find ${pattern} in ${p}` : "find";
}

function formatLs(args) {
	return `ls ${pathArg(args)}`;
}

function formatFileTool(toolName, args) {
	const p = strArg(args, "path") ?? strArg(args, "file_path");
	return p ? `${toolName} ${p}` : toolName;
}

const TOOL_FORMATTERS = {
	bash: formatBash,
	grep: formatGrep,
	find: formatFind,
	ls: formatLs,
	read: (args) => formatFileTool("read", args),
	write: (args) => formatFileTool("write", args),
	edit: (args) => formatFileTool("edit", args),
};

export function toolCallToText(toolName, args) {
	if (!args || typeof args !== "object") return safeStringify(args);
	const formatter = TOOL_FORMATTERS[toolName];
	return formatter ? formatter(args) : toolName;
}

export function toolResultToText(result) {
	if (typeof result === "string") return result;
	if (!result || typeof result !== "object") return safeStringify(result);

	const content = Array.isArray(result.content) ? result.content : null;
	if (!content) return safeStringify(result);

	const out = [];
	for (const block of content) {
		if (!block || typeof block !== "object") continue;
		if (block.type === "text" && typeof block.text === "string") {
			out.push(block.text);
		} else if (block.type === "image" && typeof block.mimeType === "string") {
			out.push(`[image: ${block.mimeType}]`);
		}
	}
	return out.join("\n").trimEnd();
}

