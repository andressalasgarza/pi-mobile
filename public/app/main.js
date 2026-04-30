import { createApi } from "./core/api.js";
import { isPhoneLike } from "./core/device.js";
import { installFaceIdGuard } from "./core/faceid.js";
import { getOrCreateClientId, getToken } from "./core/storage.js";
import { createSessionController } from "./session/controller.js";
import { createMenu } from "./ui/menu.js";
import { createSidebar } from "./ui/sidebar.js";
import { createSlashPicker } from "./ui/slash_picker.js";

const sessionsList = document.getElementById("sessions-list");
const msgs = document.getElementById("msgs");
const input = document.getElementById("inp");
const workingIndicator = document.getElementById("working");
const workingSpin = document.getElementById("work-spin");

const footerLine1 = document.getElementById("footer-line-1");
const footerLeft2 = document.getElementById("footer-left-2");
const footerRight2 = document.getElementById("footer-right-2");

const rolePill = document.getElementById("role-pill");
const btnModel = document.getElementById("btn-model");
const btnThinking = document.getElementById("btn-thinking");
const lblModel = document.getElementById("lbl-model");
const lblThinking = document.getElementById("lbl-thinking");

const sidebarLabel = document.getElementById("sidebar-label");
const btnSidebarLeft = document.getElementById("btn-sidebar-left");
const btnSidebarRight = document.getElementById("btn-sidebar-right");

const btnTakeover = document.getElementById("btn-takeover");
const btnAbort = document.getElementById("btn-abort");
const btnRelease = document.getElementById("btn-release");

const menuOverlay = document.getElementById("menu-overlay");
const menuScrim = document.getElementById("menu-scrim");
const menuPanel = document.getElementById("menu-panel");

const sidebar = document.querySelector(".sidebar");
const sidebarOverlay = document.getElementById("sidebar-overlay");

const kbMenu = document.getElementById("kb-menu");
const kbEsc = document.getElementById("kb-esc");
const kbTakeover = document.getElementById("kb-takeover");
const kbRelease = document.getElementById("kb-release");
const kbEnter = document.getElementById("kb-enter");

const clientId = getOrCreateClientId();
const token = getToken();
const replayName = new URL(window.location.href).searchParams.get("replay")?.trim() || null;
const api = createApi(token);
const faceIdGuard = installFaceIdGuard({ api });

let workingIntervalId = null;
let workingFrame = 0;

let sidebarCtrl = null;
let menuCtrl = null;

function formatTokens(n) {
	const num = Number(n || 0);
	if (!Number.isFinite(num) || num <= 0) return "0";
	if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
	if (num >= 10_000) return `${Math.round(num / 1_000)}k`;
	if (num >= 1_000) return `${(num / 1_000).toFixed(1)}k`;
	return String(Math.round(num));
}

function formatCost(cost) {
	const num = Number(cost || 0);
	if (!Number.isFinite(num) || num <= 0) return null;
	return `$${num.toFixed(3)}`;
}

function safeNumber(obj, key) {
	if (!obj || typeof obj !== "object") return 0;
	const v = obj[key];
	return typeof v === "number" ? v : 0;
}

function safeObject(obj) {
	return obj && typeof obj === "object" ? obj : null;
}

const TOKEN_FIELDS = [
	["↑", "input"],
	["↓", "output"],
	["R", "cacheRead"],
	["W", "cacheWrite"],
];

function tokenParts(tokens) {
	return TOKEN_FIELDS
		.map(([label, key]) => [label, safeNumber(tokens, key)])
		.filter(([, value]) => value > 0)
		.map(([label, value]) => `${label}${formatTokens(value)}`);
}

function contextUsagePart(usage) {
	const cw = safeNumber(usage, "contextWindow");
	if (cw <= 0) return null;
	const percent = typeof usage.percent === "number" ? usage.percent : null;
	return percent === null ? `?/${formatTokens(cw)}` : `${Math.round(percent)}%/${formatTokens(cw)}`;
}

function buildSessionMetrics(state) {
	const safe = safeObject(state);
	if (!safe) return "";

	const stats = safeObject(safe.stats);
	const tokens = stats ? safeObject(stats.tokens) : null;
	const usage = safeObject(safe.contextUsage);

	const parts = tokenParts(tokens);

	const costStr = formatCost(safeNumber(stats, "cost"));
	if (costStr) parts.push(costStr);

	const usagePart = usage ? contextUsagePart(usage) : null;
	if (usagePart) parts.push(usagePart);

	return parts.join(" ");
}

function updateFooter() {
	const activeState = sessionCtrl.getActiveState();
	if (!activeState) {
		footerLine1.textContent = "—";
		footerLeft2.textContent = "—";
		footerRight2.textContent = "—";
		return;
	}

	footerLine1.textContent = activeState.cwd || "—";

	const model = activeState.model ? `${activeState.model.provider}/${activeState.model.id}` : "(no model)";
	const metrics = buildSessionMetrics(activeState);
	const leftParts = [];
	if (metrics) leftParts.push(metrics);
	leftParts.push(activeState.sessionId.slice(0, 8));
	footerLeft2.textContent = leftParts.join(" • ");
	footerRight2.textContent = `${model} • ${activeState.thinkingLevel}`;
}

function updateRolePill() {
	const role = sessionCtrl.getRole();
	rolePill.textContent = role;
	rolePill.classList.remove("controller", "viewer");
	rolePill.classList.add(role);
}

function updateTopSelectors() {
	const activeState = sessionCtrl.getActiveState();
	const model = activeState?.model ? `${activeState.model.provider}/${activeState.model.id}` : "—";
	if (lblModel) {
		lblModel.textContent = model;
		lblModel.title = model;
	}
	const thinking = activeState?.thinkingLevel ? String(activeState.thinkingLevel) : "—";
	if (lblThinking) {
		lblThinking.textContent = thinking;
		lblThinking.title = thinking;
	}
}

function updateWorkingIndicator() {
	if (!workingIndicator) return;
	const activeState = sessionCtrl.getActiveState();
	const show = isPhoneLike() && (sessionCtrl.getPendingPrompt() || Boolean(activeState && activeState.isStreaming));
	workingIndicator.classList.toggle("open", show);

	const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
	const updateFrame = () => {
		if (workingSpin) workingSpin.textContent = frames[workingFrame % frames.length];
		workingFrame = (workingFrame + 1) % frames.length;
	};

	if (show) {
		if (!workingIntervalId) {
			workingFrame = 0;
			updateFrame();
			workingIntervalId = setInterval(updateFrame, 80);
		}
	} else if (workingIntervalId) {
		clearInterval(workingIntervalId);
		workingIntervalId = null;
	}
}

function getControlsState() {
	const hasSession = Boolean(sessionCtrl.getActiveSessionId());
	const isController = hasSession && sessionCtrl.isController();
	const state = sessionCtrl.getActiveState();
	const streaming = Boolean(state && state.isStreaming);
	return {
		hasSession,
		isController,
		streaming,
		phone: isPhoneLike(),
		canChangeSettings: hasSession && isController && !streaming,
	};
}

function setIfPresent(el, prop, value) {
	if (el) el[prop] = value;
}

function applyButtonState(s) {
	btnAbort.disabled = !s.hasSession;
	btnTakeover.disabled = !s.hasSession || s.isController || s.streaming;
	btnRelease.disabled = !s.hasSession || !s.isController;
	input.disabled = !s.hasSession || !s.isController;
	setIfPresent(btnModel, "disabled", !s.canChangeSettings);
	setIfPresent(btnThinking, "disabled", !s.canChangeSettings);
}

function applyKeybarState(s) {
	setIfPresent(kbEsc, "disabled", !s.hasSession);
	setIfPresent(kbTakeover, "disabled", !s.hasSession || s.isController || s.streaming);
	setIfPresent(kbRelease, "disabled", !s.hasSession || !s.isController);
	setIfPresent(kbEnter, "disabled", !s.hasSession || !s.isController);
}

function controllerPlaceholder(phone, streaming) {
	if (phone) return "Type a prompt (Enter key to send, Return key for newline)";
	if (streaming) return "Streaming… (Esc to abort, Enter to queue follow-up)";
	return "Type a prompt (Enter to send, Shift+Enter for newline)";
}

function resolvePlaceholder(s) {
	if (!s.hasSession) return "";
	if (s.isController) return controllerPlaceholder(s.phone, s.streaming);
	return s.streaming ? "Viewer mode — Esc to abort" : "Viewer mode — Take over to type";
}

function updateControls() {
	updateRolePill();
	const s = getControlsState();
	applyButtonState(s);
	applyKeybarState(s);
	input.placeholder = resolvePlaceholder(s);
	updateTopSelectors();
	updateWorkingIndicator();
}

function autoResize(el) {
	el.style.height = "auto";
	el.style.height = Math.min(el.scrollHeight, 200) + "px";
}

function fillBorders() {
	const chat = document.querySelector(".chat");
	const w = chat.getBoundingClientRect().width;
	const charW = 8.1;
	const count = Math.floor(w / charW);
	const dashes = "─".repeat(Math.max(10, count));
	document.querySelectorAll(".editor-border").forEach((el) => {
		el.textContent = dashes;
	});
}

function sendPromptFromInput() {
	if (input.disabled) return;
	const text = input.value;
	input.value = "";
	autoResize(input);
	void sessionCtrl.sendPrompt(text);
	input.focus();
}

const sessionCtrl = createSessionController({
	msgsEl: msgs,
	api,
	clientId,
	token,
	isPhoneLikeFn: isPhoneLike,
	onStateChange: () => {
		updateFooter();
		updateControls();
	},
	onCloseMenu: () => menuCtrl?.close(),
	onSidebarClose: () => sidebarCtrl?.setOpen(false),
	onSidebarRefresh: () => sidebarCtrl?.refresh(),
	onSlashAction: (action) => {
		if (!action || typeof action !== "object") return;
		if (action.kind === "copy_text" && typeof action.text === "string") {
			if (navigator.clipboard?.writeText) {
				void navigator.clipboard.writeText(action.text).catch(() => {});
			}
			return;
		}
		if (action.kind === "open_model_menu") {
			void menuCtrl?.openModelMenu();
			return;
		}
		if (action.kind === "open_thinking_menu") {
			menuCtrl?.openThinkingMenu();
			return;
		}
		if (action.kind === "open_url" && typeof action.url === "string") {
			window.open(action.url, "_blank", "noopener");
			return;
		}
	},
});

sidebarCtrl = createSidebar({
	sessionsList,
	sidebar,
	sidebarOverlay,
	sidebarLabel,
	btnSidebarLeft,
	btnSidebarRight,
	api,
	clientId,
	onNotice: sessionCtrl.appendNotice,
	getActiveSessionId: () => sessionCtrl.getActiveSessionId(),
	onSelectSession: (s) => sessionCtrl.selectSession(s),
	onSessionIdSelected: (sessionId) => {
		sessionCtrl.openSessionId(sessionId);
		updateControls();
	},
});

menuCtrl = createMenu({
	menuOverlay,
	menuScrim,
	menuPanel,
	btnModel,
	btnThinking,
	api,
	clientId,
	onNotice: sessionCtrl.appendNotice,
	getActiveSessionId: () => sessionCtrl.getActiveSessionId(),
	getActiveState: () => sessionCtrl.getActiveState(),
});

const slashPicker = createSlashPicker({
	inputEl: input,
	api,
	getActiveSessionId: () => sessionCtrl.getActiveSessionId(),
});

btnAbort.addEventListener("click", () => void sessionCtrl.abortRun());
btnTakeover.addEventListener("click", () => void sessionCtrl.takeOver());
btnRelease.addEventListener("click", () => void sessionCtrl.release());
if (btnModel) btnModel.addEventListener("click", () => void menuCtrl.openModelMenu());
if (btnThinking) btnThinking.addEventListener("click", () => menuCtrl.openThinkingMenu());

if (kbMenu) kbMenu.addEventListener("click", () => sidebarCtrl.toggleOpen());
if (kbEsc) kbEsc.addEventListener("click", () => void sessionCtrl.abortRun());
if (kbTakeover) kbTakeover.addEventListener("click", () => void sessionCtrl.takeOver());
if (kbRelease) kbRelease.addEventListener("click", () => void sessionCtrl.release());
if (kbEnter) kbEnter.addEventListener("click", () => sendPromptFromInput());

if (sidebarOverlay) sidebarOverlay.addEventListener("click", () => sidebarCtrl.setOpen(false));

input.addEventListener("input", () => autoResize(input));
input.addEventListener("keydown", (e) => {
	if (isPhoneLike()) return;
	if (e.key === "Enter" && !e.shiftKey) {
		e.preventDefault();
		sendPromptFromInput();
	}
});

window.addEventListener("keydown", (e) => {
	if (e.key === "Escape") {
		if (menuCtrl.isOpen()) {
			e.preventDefault();
			menuCtrl.close();
			return;
		}
		void sessionCtrl.abortRun();
	}
});

fillBorders();
window.addEventListener("resize", fillBorders);
window.addEventListener("resize", () => sidebarCtrl.setOpen(false));

updateFooter();
updateControls();

if (replayName) {
	void sessionCtrl.runReplay(replayName);
} else {
	void sidebarCtrl.refresh();
	setInterval(() => void sidebarCtrl.refresh(), 5_000);
}

void faceIdGuard.start();
