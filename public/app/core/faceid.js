let simpleWebAuthnPromise = null;

const FACEID_GRACE_KEY = "pi-web:faceid:grace-until";
const FACEID_GRACE_MS = 60 * 60 * 1000; // 1 hour

function graceActive() {
        try {
                const raw = localStorage.getItem(FACEID_GRACE_KEY);
                if (!raw) return false;
                const until = Number.parseInt(raw, 10);
                if (!Number.isFinite(until)) return false;
                if (Date.now() < until) return true;
                localStorage.removeItem(FACEID_GRACE_KEY);
                return false;
        } catch {
                return false;
        }
}

function extendGrace() {
        try {
                localStorage.setItem(FACEID_GRACE_KEY, String(Date.now() + FACEID_GRACE_MS));
        } catch {
                // ignore (private mode, etc)
        }
}

function loadSimpleWebAuthn() {
        if (!simpleWebAuthnPromise) {
                simpleWebAuthnPromise = import("/vendor/simplewebauthn/browser/esm/index.js");
        }
        return simpleWebAuthnPromise;
}

function createOverlay() {
        const overlay = document.createElement("div");
        overlay.className = "faceid-overlay";
        overlay.innerHTML = `
                <div class="faceid-card">
                        <div class="faceid-title">Face ID Required</div>
                        <div class="faceid-subtitle" id="faceid-subtitle">Verifying your presence…</div>
                        <button class="faceid-button" id="faceid-button" type="button" hidden>Try again</button>
                </div>
        `;
        document.body.appendChild(overlay);
        return {
                overlay,
                subtitle: overlay.querySelector("#faceid-subtitle"),
                button: overlay.querySelector("#faceid-button"),
        };
}

function normalizeErrorMessage(error) {
        if (!error) return "Face ID verification failed.";
        if (typeof error.message === "string" && error.message.length > 0) return error.message;
        return String(error);
}

export function installFaceIdGuard({ api }) {
        const ui = createOverlay();
        let locked = true;
        let inFlight = false;

        function setLocked(value) {
                locked = value;
                document.body.classList.toggle("faceid-locked", value);
                ui.overlay.classList.toggle("open", value);
        }

        function setStatus(text, { showRetry = false } = {}) {
                if (ui.subtitle) ui.subtitle.textContent = text;
                if (ui.button) ui.button.hidden = !showRetry;
        }

        async function createChallenge(kind) {
                return api.postJson("/api/faceid/challenge", { kind });
        }

        async function verifyChallenge(challengeId, credential) {
                return api.postJson("/api/faceid/verify", { challengeId, credential });
        }

        async function runRegistration() {
                const challenge = await createChallenge("register");
                const { startRegistration } = await loadSimpleWebAuthn();
                const credential = await startRegistration({ optionsJSON: challenge.options });
                await verifyChallenge(challenge.challengeId, credential);
        }

        async function runAuthentication() {
                const challenge = await createChallenge("authenticate");
                const { startAuthentication } = await loadSimpleWebAuthn();
                const assertion = await startAuthentication({ optionsJSON: challenge.options });
                await verifyChallenge(challenge.challengeId, assertion);
        }

        async function ensureUnlocked() {
                if (!locked || inFlight) return;
                if (graceActive()) {
                        setLocked(false);
                        return;
                }
                inFlight = true;
                setStatus("Prompting Face ID…");
                try {
                        if (!window.isSecureContext) {
                                throw new Error("Face ID requires a secure origin (HTTPS or localhost).");
                        }
                        if (!window.PublicKeyCredential || !navigator.credentials) {
                                throw new Error("WebAuthn is not supported in this browser.");
                        }
                        const status = await api.getJson("/api/faceid/status");
                        if (!status.enrolled) {
                                setStatus("First-time setup: approve Face ID to enroll this browser.");
                                await runRegistration();
                        }
                        setStatus("Confirm with Face ID to unlock.");
                        await runAuthentication();
                        extendGrace();
                        setLocked(false);
                } catch (error) {
                        setLocked(true);
                        setStatus(normalizeErrorMessage(error), { showRetry: true });
                } finally {
                        inFlight = false;
                }
        }

        function lockAndRequirePresence() {
                if (graceActive()) {
                        setLocked(false);
                        return;
                }
                setLocked(true);
                setStatus("Prompting Face ID…");
                void ensureUnlocked();
        }

        function bindVisibilityHooks() {
                window.addEventListener("blur", () => {
                        setLocked(true);
                        setStatus("Session hidden. Face ID is required to continue.");
                });

                document.addEventListener("visibilitychange", () => {
                        if (document.visibilityState === "hidden") {
                                setLocked(true);
                                setStatus("Session hidden. Face ID is required to continue.");
                                return;
                        }
                        lockAndRequirePresence();
                });

                window.addEventListener("focus", () => {
                        if (!locked) {
                                lockAndRequirePresence();
                                return;
                        }
                        void ensureUnlocked();
                });

                window.addEventListener("pageshow", () => {
                        lockAndRequirePresence();
                });

                if (ui.button) {
                        ui.button.addEventListener("click", () => {
                                lockAndRequirePresence();
                        });
                }
        }

        return {
                async start() {
                        bindVisibilityHooks();
                        lockAndRequirePresence();
                },
        };
}
