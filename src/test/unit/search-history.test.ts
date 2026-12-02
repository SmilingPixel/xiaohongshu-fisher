import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	SEARCH_HISTORY_STORAGE_KEY,
	SearchHistory,
	type SearchHistoryStorage,
} from '../../views/search-history';

function createMemoryStorage(initial?: unknown): SearchHistoryStorage {
	const store = new Map<string, unknown>();
	if (initial !== undefined) {
		store.set(SEARCH_HISTORY_STORAGE_KEY, initial);
	}
	return {
		get<T>(key: string): T | undefined {
			return store.get(key) as T | undefined;
		},
		async update(key: string, value: unknown): Promise<void> {
			store.set(key, value);
		},
	};
}

test('returns sanitized entries when storage is empty or malformed', () => {
	assert.deepEqual(new SearchHistory(createMemoryStorage()).getAll(), []);
	assert.deepEqual(new SearchHistory(createMemoryStorage('invalid')).getAll(), []);
	assert.deepEqual(
		new SearchHistory(createMemoryStorage(['  coffee ', '', 123, 'coffee', 'tea']), 2).getAll(),
		['coffee', 'tea'],
	);
});

test('records queries in most-recent-first order, deduplicates, and caps length', async () => {
	const history = new SearchHistory(createMemoryStorage(), 3);

	await history.record('coffee');
	await history.record('  matcha  ');
	await history.record('   ');
	await history.record('cake');
	assert.deepEqual(history.getAll(), ['cake', 'matcha', 'coffee']);

	await history.record('coffee');
	assert.deepEqual(history.getAll(), ['coffee', 'cake', 'matcha']);

	await history.record('tea');
	assert.deepEqual(history.getAll(), ['tea', 'coffee', 'cake']);
});

test('removes individual queries and clears all history', async () => {
	const history = new SearchHistory(createMemoryStorage(['coffee', 'matcha', 'tea']));

	await history.remove('matcha');
	assert.deepEqual(history.getAll(), ['coffee', 'tea']);

	await history.clear();
	assert.deepEqual(history.getAll(), []);
});
