import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	HEADLESS_USER_AGENT_STORAGE_KEY,
	HeadlessUserAgentCache,
	readPlaywrightVersion,
	type HeadlessUserAgentStorage,
} from '../../session/headless-user-agent';

const RAW_UA =
	'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/153.0.8010.12 Safari/537.36';
const NORMALIZED_UA =
	'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.8010.12 Safari/537.36';

function createMemoryStorage(initial?: unknown): {
	storage: HeadlessUserAgentStorage;
	store: Map<string, unknown>;
} {
	const store = new Map<string, unknown>();
	if (initial !== undefined) {
		store.set(HEADLESS_USER_AGENT_STORAGE_KEY, initial);
	}
	return {
		store,
		storage: {
			get<T>(key: string): T | undefined {
				return store.get(key) as T | undefined;
			},
			async update(key: string, value: unknown): Promise<void> {
				store.set(key, value);
			},
		},
	};
}

test('probes once, normalizes UA, and reuses memory and persisted cache across sessions', async () => {
	assert.match((await readPlaywrightVersion()) ?? '', /^\d+\.\d+\.\d+/);

	const { storage, store } = createMemoryStorage();
	let probeCalls = 0;
	const options = {
		storage,
		getPlaywrightVersion: async () => '1.63.0',
		platform: 'linux',
		arch: 'x64',
		probe: async () => {
			probeCalls++;
			return RAW_UA;
		},
	};

	const firstSession = new HeadlessUserAgentCache(options);
	assert.deepEqual(await firstSession.resolve(), { userAgent: NORMALIZED_UA, source: 'runtime' });
	assert.deepEqual(await firstSession.resolve(), { userAgent: NORMALIZED_UA, source: 'memory' });
	assert.equal(probeCalls, 1);
	assert.deepEqual(store.get(HEADLESS_USER_AGENT_STORAGE_KEY), {
		playwrightVersion: '1.63.0',
		platform: 'linux',
		arch: 'x64',
		userAgent: NORMALIZED_UA,
	});

	const coldStartSession = new HeadlessUserAgentCache(options);
	assert.deepEqual(await coldStartSession.resolve(), { userAgent: NORMALIZED_UA, source: 'cache' });
	assert.equal(probeCalls, 1);
});

test('re-probes when persisted cache is stale or invalid', async () => {
	const staleOrInvalid: unknown[] = [
		{ playwrightVersion: '1.62.0', platform: 'linux', arch: 'x64', userAgent: NORMALIZED_UA },
		{ playwrightVersion: '1.63.0', platform: 'darwin', arch: 'x64', userAgent: NORMALIZED_UA },
		{ playwrightVersion: '1.63.0', platform: 'linux', arch: 'arm64', userAgent: NORMALIZED_UA },
		{ playwrightVersion: '1.63.0', platform: 'linux', arch: 'x64', userAgent: RAW_UA },
		{
			playwrightVersion: '1.63.0',
			platform: 'linux',
			arch: 'x64',
			userAgent: `${NORMALIZED_UA}\r\nX: 1`,
		},
		'malformed',
	];

	for (const entry of staleOrInvalid) {
		const { storage } = createMemoryStorage(entry);
		let probeCalls = 0;
		const cache = new HeadlessUserAgentCache({
			storage,
			getPlaywrightVersion: async () => '1.63.0',
			platform: 'linux',
			arch: 'x64',
			probe: async () => {
				probeCalls++;
				return RAW_UA;
			},
		});
		assert.deepEqual(await cache.resolve(), { userAgent: NORMALIZED_UA, source: 'runtime' });
		assert.equal(probeCalls, 1);
	}
});

test('deduplicates concurrent probes, skips caching failures, and tolerates storage errors', async () => {
	const failingStorage: HeadlessUserAgentStorage = {
		get() {
			throw new Error('read failed');
		},
		async update() {
			throw new Error('write failed');
		},
	};
	let probeCalls = 0;
	let shouldFail = true;

	const cache = new HeadlessUserAgentCache({
		storage: failingStorage,
		getPlaywrightVersion: async () => '1.63.0',
		platform: 'linux',
		arch: 'x64',
		probe: async () => {
			probeCalls++;
			if (shouldFail) {
				throw new Error('launch failed');
			}
			await new Promise((resolve) => setTimeout(resolve, 10));
			return RAW_UA;
		},
	});

	await assert.rejects(() => cache.resolve(), /launch failed/);
	shouldFail = false;

	const [first, second] = await Promise.all([cache.resolve(), cache.resolve()]);
	assert.deepEqual(first, { userAgent: NORMALIZED_UA, source: 'runtime' });
	assert.deepEqual(second, { userAgent: NORMALIZED_UA, source: 'runtime' });
	assert.equal(probeCalls, 2);
});
