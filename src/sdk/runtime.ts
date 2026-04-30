/**
 * Anti-corruption layer for @mariozechner/pi-coding-agent runtime constructors.
 *
 * Every value imported from the SDK enters our codebase through this file.
 * Call sites use these factories instead of `new SdkClass(...)` or
 * `SdkClass.create(...)`, so signature changes (e.g. the 0.53 → 0.70
 * "constructor went private" surprise) are absorbed here in one place.
 */
import {
	AuthStorage,
	ModelRegistry,
	SessionManager,
	createAgentSession as sdkCreateAgentSession,
} from "@mariozechner/pi-coding-agent";

export function createAuthStorage(): AuthStorage {
	return AuthStorage.create();
}

export function createModelRegistry(authStorage: AuthStorage): ModelRegistry {
	return ModelRegistry.create(authStorage);
}

export function createSessionManager(cwd: string): SessionManager {
	return SessionManager.create(cwd);
}

export function openSessionManager(path: string): SessionManager {
	return SessionManager.open(path);
}

export function listAllSessions(): ReturnType<typeof SessionManager.listAll> {
	return SessionManager.listAll();
}

export const createAgentSession = sdkCreateAgentSession;

export type { AuthStorage, ModelRegistry, SessionManager };
