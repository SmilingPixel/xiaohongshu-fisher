import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

export const HEADLESS_USER_AGENT_STORAGE_KEY = 'xiaohongshuFisher.headlessUserAgent';

const MAX_USER_AGENT_LENGTH = 512;
const nodeRequire = createRequire(__filename);

export type HeadlessUserAgentSource = 'memory' | 'cache' | 'runtime';

export interface HeadlessUserAgentResult {
	readonly userAgent: string;
	readonly source: HeadlessUserAgentSource;
}

export interface HeadlessUserAgentStorage {
	get<T>(key: string): T | undefined;
	update(key: string, value: unknown): Thenable<void>;
}

export interface HeadlessUserAgentCacheOptions {
	readonly storage?: HeadlessUserAgentStorage;
	readonly probe: () => Promise<string>;
	readonly getPlaywrightVersion?: () => Promise<string | undefined>;
	readonly platform?: string;
	readonly arch?: string;
}

interface StoredHeadlessUserAgent {
	readonly playwrightVersion: string;
	readonly platform: string;
	readonly arch: string;
	readonly userAgent: string;
}

function hasControlCharacters(value: string): boolean {
	for (let index = 0; index < value.length; index++) {
		const code = value.charCodeAt(index);
		if (code < 0x20 || code === 0x7f) {
			return true;
		}
	}
	return false;
}

function isValidUserAgent(value: unknown): value is string {
	if (typeof value !== 'string') {
		return false;
	}
	const trimmed = value.trim();
	if (trimmed.length === 0 || trimmed.length > MAX_USER_AGENT_LENGTH) {
		return false;
	}
	if (hasControlCharacters(trimmed)) {
		return false;
	}
	if (trimmed.includes('HeadlessChrome/')) {
		return false;
	}
	return trimmed.includes('Chrome/');
}

/** Replaces the headless browser token so request headers and navigator.userAgent stay aligned. */
export function normalizeHeadlessUserAgent(rawUserAgent: string): string {
	return rawUserAgent.replaceAll('HeadlessChrome/', 'Chrome/').trim();
}

/** Reads the installed Playwright package version to invalidate cached UAs after upgrades. */
export async function readPlaywrightVersion(): Promise<string | undefined> {
	try {
		const manifestPath = nodeRequire.resolve('playwright/package.json');
		const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as { version?: unknown };
		if (typeof manifest.version === 'string' && manifest.version.trim().length > 0) {
			return manifest.version.trim();
		}
		return undefined;
	} catch {
		return undefined;
	}
}

/**
 * Caches the normalized Chromium headless User-Agent in memory and VS Code globalState,
 * avoiding a temporary probe browser launch on repeated cold starts for the same runtime.
 */
export class HeadlessUserAgentCache {
	private cachedUserAgent?: string;
	private pending?: Promise<HeadlessUserAgentResult>;
	private readonly storage?: HeadlessUserAgentStorage;
	private readonly probe: () => Promise<string>;
	private readonly getPlaywrightVersion: () => Promise<string | undefined>;
	private readonly platform: string;
	private readonly arch: string;

	constructor(options: HeadlessUserAgentCacheOptions) {
		this.storage = options.storage;
		this.probe = options.probe;
		this.getPlaywrightVersion = options.getPlaywrightVersion ?? readPlaywrightVersion;
		this.platform = options.platform ?? process.platform;
		this.arch = options.arch ?? process.arch;
	}

	async resolve(): Promise<HeadlessUserAgentResult> {
		if (this.cachedUserAgent) {
			return { userAgent: this.cachedUserAgent, source: 'memory' };
		}
		if (!this.pending) {
			this.pending = this.loadOrProbe().finally(() => {
				this.pending = undefined;
			});
		}
		return this.pending;
	}

	private async loadOrProbe(): Promise<HeadlessUserAgentResult> {
		const playwrightVersion = await this.getPlaywrightVersion();
		const stored = this.readCached(playwrightVersion);
		if (stored) {
			this.cachedUserAgent = stored;
			return { userAgent: stored, source: 'cache' };
		}

		const userAgent = normalizeHeadlessUserAgent(await this.probe());
		this.cachedUserAgent = userAgent;
		if (playwrightVersion && isValidUserAgent(userAgent)) {
			await this.writeCached({
				playwrightVersion,
				platform: this.platform,
				arch: this.arch,
				userAgent,
			});
		}
		return { userAgent, source: 'runtime' };
	}

	private readCached(playwrightVersion: string | undefined): string | undefined {
		if (!this.storage || !playwrightVersion) {
			return undefined;
		}
		let raw: unknown;
		try {
			raw = this.storage.get<unknown>(HEADLESS_USER_AGENT_STORAGE_KEY);
		} catch {
			return undefined;
		}
		if (typeof raw !== 'object' || raw === null) {
			return undefined;
		}
		const entry = raw as Partial<StoredHeadlessUserAgent>;
		if (
			entry.playwrightVersion !== playwrightVersion ||
			entry.platform !== this.platform ||
			entry.arch !== this.arch
		) {
			return undefined;
		}
		if (!isValidUserAgent(entry.userAgent)) {
			return undefined;
		}
		return entry.userAgent.trim();
	}

	private async writeCached(entry: StoredHeadlessUserAgent): Promise<void> {
		if (!this.storage) {
			return;
		}
		try {
			await this.storage.update(HEADLESS_USER_AGENT_STORAGE_KEY, entry);
		} catch {
			/* Persistence failure must not block browser startup; the in-memory cache still applies. */
		}
	}
}
