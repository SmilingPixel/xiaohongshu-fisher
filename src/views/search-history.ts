export const SEARCH_HISTORY_STORAGE_KEY = 'xiaohongshuFisher.recentSearches';
export const MAX_SEARCH_HISTORY = 10;

export interface SearchHistoryStorage {
	get<T>(key: string): T | undefined;
	update(key: string, value: unknown): Thenable<void>;
}

/** Stores recent search keywords in extension global state in most-recent-first order. */
export class SearchHistory {
	constructor(
		private readonly storage: SearchHistoryStorage,
		private readonly maxEntries = MAX_SEARCH_HISTORY,
	) {}

	getAll(): string[] {
		const raw = this.storage.get<unknown>(SEARCH_HISTORY_STORAGE_KEY);
		if (!Array.isArray(raw)) {
			return [];
		}
		const seen = new Set<string>();
		const entries: string[] = [];
		for (const item of raw) {
			if (typeof item !== 'string') {
				continue;
			}
			const trimmed = item.trim();
			if (!trimmed || seen.has(trimmed)) {
				continue;
			}
			seen.add(trimmed);
			entries.push(trimmed);
			if (entries.length >= this.maxEntries) {
				break;
			}
		}
		return entries;
	}

	async record(query: string): Promise<string[]> {
		const trimmed = query.trim();
		if (!trimmed) {
			return this.getAll();
		}
		const next = [trimmed, ...this.getAll().filter((entry) => entry !== trimmed)].slice(
			0,
			this.maxEntries,
		);
		await this.storage.update(SEARCH_HISTORY_STORAGE_KEY, next);
		return next;
	}

	async remove(query: string): Promise<string[]> {
		const trimmed = query.trim();
		const next = this.getAll().filter((entry) => entry !== trimmed);
		await this.storage.update(SEARCH_HISTORY_STORAGE_KEY, next);
		return next;
	}

	async clear(): Promise<void> {
		await this.storage.update(SEARCH_HISTORY_STORAGE_KEY, []);
	}
}
