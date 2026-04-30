export function createSlashPicker({ inputEl, api, getActiveSessionId }) {
	const wrap = document.createElement("div");
	wrap.className = "slash-picker";
	wrap.setAttribute("role", "listbox");
	wrap.hidden = true;

	const editorWrap = inputEl.closest(".editor-wrap") || inputEl.parentElement;
	if (editorWrap && editorWrap.parentElement) {
		editorWrap.parentElement.insertBefore(wrap, editorWrap);
	} else {
		document.body.appendChild(wrap);
	}

	let cache = null;
	let cacheSessionId = null;
	let visibleItems = [];
	let activeIndex = -1;
	let suppressed = false;

	async function ensureCommands() {
		const sid = getActiveSessionId();
		if (!sid) return [];
		if (cache && cacheSessionId === sid) return cache;
		try {
			const res = await api.getJson(`/api/sessions/${encodeURIComponent(sid)}/commands`);
			cache = Array.isArray(res?.commands) ? res.commands : [];
			cacheSessionId = sid;
		} catch {
			cache = [];
			cacheSessionId = sid;
		}
		return cache;
	}

	function refreshCache() {
		cache = null;
		cacheSessionId = null;
	}

	function hide() {
		wrap.hidden = true;
		wrap.innerHTML = "";
		visibleItems = [];
		activeIndex = -1;
	}

	function render(items, query) {
		wrap.innerHTML = "";
		visibleItems = items;
		if (items.length === 0) {
			wrap.hidden = true;
			return;
		}
		for (let i = 0; i < items.length; i++) {
			const cmd = items[i];
			const row = document.createElement("button");
			row.type = "button";
			row.className = "slash-picker-row" + (i === activeIndex ? " active" : "");
			row.dataset.index = String(i);
			const name = document.createElement("span");
			name.className = "slash-picker-name";
			name.textContent = `/${cmd.name}`;
			const desc = document.createElement("span");
			desc.className = "slash-picker-desc";
			desc.textContent = cmd.description || cmd.source;
			const tag = document.createElement("span");
			tag.className = `slash-picker-tag tag-${cmd.source}`;
			tag.textContent = cmd.source;
			row.appendChild(name);
			row.appendChild(desc);
			row.appendChild(tag);
			row.addEventListener("mousedown", (e) => {
				e.preventDefault();
				select(i);
			});
			wrap.appendChild(row);
		}
		wrap.hidden = false;
		void query;
	}

	function select(index) {
		const item = visibleItems[index];
		if (!item) return;
		inputEl.value = `/${item.name} `;
		inputEl.dispatchEvent(new Event("input", { bubbles: true }));
		hide();
		inputEl.focus();
	}

	function setActive(index) {
		activeIndex = index;
		const rows = wrap.querySelectorAll(".slash-picker-row");
		rows.forEach((row, i) => row.classList.toggle("active", i === index));
	}

	async function update() {
		if (suppressed) {
			hide();
			return;
		}
		const text = inputEl.value;
		if (!text.startsWith("/")) {
			hide();
			return;
		}
		const firstLine = text.split("\n")[0];
		const match = firstLine.match(/^\/([A-Za-z0-9_:-]*)$/);
		if (!match) {
			hide();
			return;
		}
		const query = match[1].toLowerCase();
		const all = await ensureCommands();
		const filtered = (all || [])
			.filter((c) => c.name.toLowerCase().startsWith(query))
			.slice(0, 12);
		activeIndex = filtered.length > 0 ? 0 : -1;
		render(filtered, query);
	}

	inputEl.addEventListener("input", () => {
		suppressed = false;
		void update();
	});

	inputEl.addEventListener("keydown", (e) => {
		if (wrap.hidden || visibleItems.length === 0) return;
		if (e.key === "ArrowDown") {
			e.preventDefault();
			setActive((activeIndex + 1) % visibleItems.length);
		} else if (e.key === "ArrowUp") {
			e.preventDefault();
			setActive((activeIndex - 1 + visibleItems.length) % visibleItems.length);
		} else if (e.key === "Tab") {
			e.preventDefault();
			select(activeIndex >= 0 ? activeIndex : 0);
		} else if (e.key === "Enter" && activeIndex >= 0 && !e.shiftKey) {
			e.preventDefault();
			select(activeIndex);
		} else if (e.key === "Escape") {
			suppressed = true;
			hide();
		}
	});

	inputEl.addEventListener("blur", () => {
		setTimeout(() => hide(), 120);
	});

	return {
		refreshCache,
		hide,
	};
}
