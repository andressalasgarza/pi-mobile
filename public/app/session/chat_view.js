import { safeRandomUUID } from "../core/uuid.js";
import { safeStringify } from "../core/stringify.js";
import { toolResultToText } from "../core/tool_format.js";
import { renderMarkdown } from "../render/markdown.js";
import { extractTextContent, parseAssistantContent } from "./content.js";
import { createToolBoxManager } from "./tool_boxes.js";

export function createChatView({ msgsEl, isPhoneLikeFn }) {
	let currentAssistant = null; // { block, text, thinking, rawText, rawThinking }
	let appendedUserMessageKeys = new Set();

	function scrollToBottom() {
		msgsEl.scrollTop = msgsEl.scrollHeight;
	}

	function isNearBottom(el, thresholdPx = 80) {
		const remaining = el.scrollHeight - el.scrollTop - el.clientHeight;
		return remaining <= thresholdPx;
	}

	function clear() {
		msgsEl.innerHTML = "";
		currentAssistant = null;
		tools.clear();
		appendedUserMessageKeys = new Set();
	}

	function appendAssistantBlock() {
		const block = document.createElement("div");
		block.className = "assistant-block";

		const thinking = document.createElement("div");
		thinking.className = "thinking-text";
		thinking.style.display = "none";

		const text = document.createElement("div");
		text.className = "md";
		text.textContent = "";

		block.appendChild(thinking);
		block.appendChild(text);
		msgsEl.appendChild(block);

		currentAssistant = { block, text, thinking, rawText: "", rawThinking: "" };
		return currentAssistant;
	}

	function ensureAssistantBlock() {
		return currentAssistant || appendAssistantBlock();
	}

	function appendUserMessage(text, opts = {}) {
		const el = document.createElement("div");
		el.className = "user-msg";
		el.textContent = text;

		const insertBeforeEl = opts.insertBefore instanceof HTMLElement ? opts.insertBefore : null;
		if (insertBeforeEl && insertBeforeEl.parentNode === msgsEl) {
			msgsEl.insertBefore(el, insertBeforeEl);
		} else {
			msgsEl.appendChild(el);
		}
		scrollToBottom();
	}

	function userMessageKey(msg, text) {
		const ts = msg && typeof msg.timestamp === "number" ? msg.timestamp : null;
		if (ts !== null) return `u:${ts}:${text}`;
		return `u:${text}`;
	}

	function maybeAppendUserMessage(msg) {
		if (!msg || typeof msg !== "object") return;
		const text = extractTextContent(msg.content);
		if (!text) return;

		const key = userMessageKey(msg, text);
		if (appendedUserMessageKeys.has(key)) return;
		appendedUserMessageKeys.add(key);
		if (appendedUserMessageKeys.size > 200) appendedUserMessageKeys.clear();

		const assistant = currentAssistant;
		const assistantIsEmpty = Boolean(assistant && assistant.rawText === "" && assistant.rawThinking === "");
		const insertBeforeEl = assistantIsEmpty && assistant.block ? assistant.block : null;
		appendUserMessage(text, { insertBefore: insertBeforeEl });
	}

	function appendNotice(text, kind = "info") {
		const block = document.createElement("div");
		block.className = "assistant-block";
		const el = document.createElement("div");
		el.className = `notice-text ${kind}`;
		el.textContent = text;
		block.appendChild(el);
		msgsEl.appendChild(block);
		scrollToBottom();
	}

	const tools = createToolBoxManager({ msgsEl, scrollToBottom });

	function renderUserHistoryMessage(m) {
		const text = extractTextContent(m.content);
		if (text) appendUserMessage(text);
	}

	function applyParsedThinking(block, thinking) {
		if (!thinking) return;
		block.thinking.style.display = "";
		block.thinking.classList.add("shown");
		block.thinking.textContent = thinking;
		block.rawThinking = thinking;
	}

	function applyParsedText(block, text) {
		if (!text) return;
		block.rawText = text;
		renderMarkdown(block.text, text);
	}

	function renderAssistantHistoryMessage(m) {
		const block = appendAssistantBlock();
		const parsed = parseAssistantContent(m.content);
		applyParsedThinking(block, parsed.thinking);
		applyParsedText(block, parsed.text);
		for (const call of parsed.toolCalls) {
			tools.setCall(call.id, call.name, call.arguments);
		}
		currentAssistant = null;
	}

	function renderToolResultHistoryMessage(m) {
		const toolCallId = typeof m.toolCallId === "string" ? m.toolCallId : safeRandomUUID();
		const toolName = typeof m.toolName === "string" ? m.toolName : "tool";
		const status = m.isError ? "error" : "success";
		const contentText = extractTextContent(m.content);
		if (!tools.has(toolCallId)) tools.ensure(toolCallId, toolName, status);
		tools.setStatus(toolCallId, status);
		tools.setText(toolCallId, toolName, contentText || safeStringify(m.content));
	}

	const historyRenderers = {
		user: renderUserHistoryMessage,
		assistant: renderAssistantHistoryMessage,
		toolResult: renderToolResultHistoryMessage,
	};

	function renderHistory(messages) {
		for (const m of messages) {
			if (!m || typeof m !== "object") continue;
			const render = historyRenderers[m.role];
			if (render) render(m);
		}
	}

	function renderReleased({ cliCommand }) {
		clear();

		const block = document.createElement("div");
		block.className = "assistant-block";
		const t = document.createElement("div");
		t.className = "thinking-text";
		t.textContent = "Released. Safe to resume in native CLI.";
		block.appendChild(t);

		if (cliCommand) {
			const cmdBox = document.createElement("div");
			cmdBox.className = "tool-box success";
			const title = document.createElement("div");
			title.className = "tool-title";
			title.textContent = "CLI resume:";
			const out = document.createElement("div");
			out.className = "tool-out";
			out.textContent = cliCommand;
			cmdBox.appendChild(title);
			cmdBox.appendChild(out);
			msgsEl.appendChild(cmdBox);
		}

		msgsEl.appendChild(block);
		scrollToBottom();
	}

	function onTurnStart() {
		ensureAssistantBlock();
	}

	function onAgentEnd() {
		currentAssistant = null;
	}

	function onMessageStart(event) {
		const msg = event.message;
		if (!msg) return;
		if (msg.role === "user") {
			maybeAppendUserMessage(msg);
			return;
		}
		if (msg.role === "assistant") ensureAssistantBlock();
	}

	function applyThinkingDelta(block, delta) {
		block.rawThinking += delta;
		block.thinking.style.display = "";
		block.thinking.classList.add("shown");
		block.thinking.textContent = block.rawThinking;
	}

	function applyTextDelta(block, delta) {
		block.rawText += delta;
		block.text.textContent = block.rawText;
	}

	function onMessageUpdate(event) {
		const update = event.assistantMessageEvent;
		if (!update || typeof update.type !== "string") return;
		if (typeof update.delta !== "string") return;

		const block = ensureAssistantBlock();
		const isThinking = update.type === "thinking_delta" || update.type === "reasoning_delta";
		const isText = update.type === "text_delta";

		if (isThinking) applyThinkingDelta(block, update.delta);
		else if (isText) applyTextDelta(block, update.delta);
		else return;

		scrollToBottom();
	}

	function resolveStopMessage(msg) {
		if (msg.stopReason === "aborted") return "Operation aborted";
		const trimmed = typeof msg.errorMessage === "string" ? msg.errorMessage.trim() : "";
		return trimmed ? `Error: ${trimmed}` : "Error";
	}

	function renderAssistantStop(msg, block) {
		const stopReason = typeof msg.stopReason === "string" ? msg.stopReason : "";
		if (stopReason !== "aborted" && stopReason !== "error") return;

		const content = Array.isArray(msg.content) ? msg.content : [];
		const hasToolCalls = content.some((c) => c && typeof c === "object" && c.type === "toolCall");
		const display = resolveStopMessage(msg);

		if (hasToolCalls) {
			tools.markPendingToolsAborted(display);
			return;
		}
		if (block) {
			const err = document.createElement("div");
			err.className = "notice-text error";
			err.textContent = display;
			block.block.appendChild(err);
			return;
		}
		appendNotice(display, "error");
	}

	function onMessageEnd(event) {
		const msg = event.message;
		if (!msg) return;
		if (msg.role === "user") {
			maybeAppendUserMessage(msg);
			return;
		}
		if (msg.role !== "assistant") return;

		const block = currentAssistant;
		if (block) renderMarkdown(block.text, block.rawText);
		renderAssistantStop(msg, block);
		currentAssistant = null;
	}

	function onToolExecutionStart(event) {
		if (tools.has(event.toolCallId)) {
			tools.setStatus(event.toolCallId, "pending");
		} else {
			tools.ensure(event.toolCallId, event.toolName, "pending");
		}
		tools.setCall(event.toolCallId, event.toolName, event.args);
		tools.setText(event.toolCallId, event.toolName, "");
	}

	function onToolExecutionUpdate(event) {
		if (!tools.has(event.toolCallId)) return;
		const stick = isPhoneLikeFn() && isNearBottom(msgsEl);
		tools.setText(event.toolCallId, event.toolName, toolResultToText(event.partialResult));
		if (stick) scrollToBottom();
	}

	function onToolExecutionEnd(event) {
		const stick = isPhoneLikeFn() && isNearBottom(msgsEl);
		const status = event.isError ? "error" : "success";
		if (!tools.has(event.toolCallId)) {
			tools.ensure(event.toolCallId, event.toolName, status);
		}
		tools.setStatus(event.toolCallId, status);
		tools.setText(event.toolCallId, event.toolName, toolResultToText(event.result));
		if (stick) scrollToBottom();
	}

	const eventDispatch = {
		turn_start: onTurnStart,
		agent_end: onAgentEnd,
		message_start: onMessageStart,
		message_update: onMessageUpdate,
		message_end: onMessageEnd,
		tool_execution_start: onToolExecutionStart,
		tool_execution_update: onToolExecutionUpdate,
		tool_execution_end: onToolExecutionEnd,
	};

	function handleAgentEvent(event) {
		if (!event || typeof event.type !== "string") return;
		const handler = eventDispatch[event.type];
		if (handler) handler(event);
	}

	return {
		clear,
		scrollToBottom,
		appendNotice,
		renderHistory,
		renderReleased,
		handleAgentEvent,
		hasPendingTools: tools.hasPendingTools,
		hasAssistant: () => Boolean(currentAssistant),
		markPendingToolsAborted: tools.markPendingToolsAborted,
	};
}
