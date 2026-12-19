import * as l10n from '@vscode/l10n';
import type { BrowserSession } from '../session/browser-session';
import type {
	FeedItem,
	NoteDetail,
	NoteSourceContext,
	PageResult,
	SessionStatus,
} from '../models/content';
import { SourceError } from '../models/source-error';
import { getNoteId, getNoteToken, normalizeNoteDetail, normalizePageResponse } from './normalize';
import type { ContentSource } from './content-source';
import type { Frame, Page, Request, Response } from 'playwright';
import type { ExtensionLogger } from '../logging';
import { classifyOfficialErrorRedirect, officialPageErrorSourceCode } from './official-page-error';
import { readInitialHomeFeed, waitForHomeFeedReady } from './initial-home-feed';
import { readInitialNoteDetail } from './initial-note-detail';

const SITE_ORIGIN = 'https://www.xiaohongshu.com';
const HOME_FEED_PATH = '/api/sns/web/v1/homefeed';
const SEARCH_PATH = '/api/sns/web/v2/search/notes';
const DETAIL_PATH = '/api/sns/web/v1/feed';
const RESPONSE_LIMIT = 5 * 1024 * 1024;
const RESPONSE_TIMEOUT = 20_000;
export const MAX_NOTE_TOKENS = 500;

interface NoteTokenEntry {
	token: string;
	source?: string;
}

interface Stream {
	page: Page;
	nextIndex: number;
	closed: boolean;
}

/** Reads official page responses, keeps pagination pages alive, and normalizes content for views. */
export class XiaohongshuPageSource implements ContentSource {
	private readonly streams = new Map<string, Stream>();
	private readonly noteTokens = new Map<string, NoteTokenEntry>();
	private readonly maxNoteTokens: number;
	private currentSearchKey?: string;

	constructor(
		private readonly session: BrowserSession,
		private readonly logger?: ExtensionLogger,
		maxNoteTokens = MAX_NOTE_TOKENS,
	) {
		this.maxNoteTokens = Math.max(1, maxNoteTokens);
	}

	getHomeFeed(cursor?: string, signal?: AbortSignal): Promise<PageResult<FeedItem>> {
		return this.loadStream('home', `${SITE_ORIGIN}/`, HOME_FEED_PATH, cursor, signal);
	}

	getExploreFeed(cursor?: string, signal?: AbortSignal): Promise<PageResult<FeedItem>> {
		return this.loadStream('explore', `${SITE_ORIGIN}/explore`, HOME_FEED_PATH, cursor, signal);
	}

	searchNotes(query: string, cursor?: string, signal?: AbortSignal): Promise<PageResult<FeedItem>> {
		const key = `search:${query}`;
		if (this.currentSearchKey && this.currentSearchKey !== key) {
			void this.closeStream(this.currentSearchKey);
		}
		this.currentSearchKey = key;
		const url = `${SITE_ORIGIN}/search_result?keyword=${encodeURIComponent(query)}`;
		return this.loadStream(key, url, SEARCH_PATH, cursor, signal);
	}

	async getNoteDetail(
		id: string,
		context?: NoteSourceContext,
		signal?: AbortSignal,
	): Promise<NoteDetail> {
		this.logger?.debug('Loading note detail.');
		const url = this.getDetailUrl(id, context);
		const page = await this.session.openPage();
		try {
			const payload = await this.navigateAndCapture(page, url, DETAIL_PATH, signal, () =>
				readInitialNoteDetail(page, id, RESPONSE_LIMIT),
			);
			return normalizeNoteDetail(payload);
		} finally {
			await page.close().catch(() => undefined);
		}
	}

	async getSessionStatus(): Promise<SessionStatus> {
		return 'unknown';
	}

	getNoteUrl(id: string): string {
		return this.getDetailUrl(id);
	}

	async dispose(): Promise<void> {
		await Promise.all([...this.streams.keys()].map((key) => this.closeStream(key)));
		this.noteTokens.clear();
		await this.session.dispose();
	}

	private async loadStream(
		key: string,
		url: string,
		path: string,
		cursor?: string,
		signal?: AbortSignal,
	): Promise<PageResult<FeedItem>> {
		if (signal?.aborted) {
			throw new SourceError('unknown', l10n.t('The request was cancelled.'), false);
		}
		if (cursor === undefined) {
			this.logger?.debug(
				'Opening content stream (feed: %s).',
				key.startsWith('search:') ? 'search' : key,
			);
			await this.closeStream(key);
			const page = await this.session.openPage();
			const stream: Stream = { page, nextIndex: 0, closed: false };
			this.streams.set(key, stream);
			try {
				const readInitial =
					path === HOME_FEED_PATH ? () => readInitialHomeFeed(page, RESPONSE_LIMIT) : undefined;
				const payload = await this.navigateAndCapture(page, url, path, signal, readInitial);
				return this.toPageResult(key, stream, payload);
			} catch (error) {
				await this.closeStream(key);
				throw error;
			}
		}

		const stream = this.streams.get(key);
		if (!stream || stream.closed || cursor !== String(stream.nextIndex)) {
			throw new SourceError(
				'parse-failure',
				l10n.t('The page pagination state has expired. Please refresh the list.'),
				false,
			);
		}
		try {
			const payload = await this.captureAfterScroll(stream.page, path, signal);
			return this.toPageResult(key, stream, payload);
		} catch (error) {
			await this.closeStream(key);
			throw error;
		}
	}

	private async navigateAndCapture(
		page: Page,
		url: string,
		path: string,
		signal?: AbortSignal,
		readInitial?: () => Promise<unknown | undefined>,
	): Promise<unknown> {
		if (signal?.aborted) {
			throw new SourceError('unknown', l10n.t('The request was cancelled.'), false);
		}
		const capture = new AbortController();
		const captureSignal = signal ? AbortSignal.any([signal, capture.signal]) : capture.signal;
		const responsePromise = this.waitForApiResponse(page, path, captureSignal);
		try {
			const navigation = page.goto(url, {
				waitUntil: 'domcontentloaded',
				timeout: RESPONSE_TIMEOUT,
			});
			const apiPayload = Promise.all([navigation, responsePromise]).then(([, response]) =>
				this.readResponse(response),
			);
			if (!readInitial) {
				return await apiPayload;
			}
			// Feeds and note details can be server-rendered without an API request. Listen
			// before navigating so either delivery path can supply the first page.
			const initialPayload = navigation.then(async () => {
				if (captureSignal.aborted) {
					return apiPayload;
				}
				const payload = await readInitial();
				if (payload === undefined || captureSignal.aborted) {
					return apiPayload;
				}
				this.logger?.debug('Loaded content from the official page initial state.');
				return payload;
			});
			return await Promise.race([apiPayload, initialPayload]);
		} catch (error) {
			if (signal?.aborted) {
				throw new SourceError('unknown', l10n.t('The request was cancelled.'), false);
			}
			if (error instanceof SourceError) {
				throw error;
			}
			throw new SourceError(
				'network',
				l10n.t('Unable to read the page content. Check your network or login status.'),
				true,
			);
		} finally {
			// In particular, an initial-state success must remove the unused API
			// listener and timer instead of leaving a late timeout behind.
			capture.abort();
		}
	}

	private async captureAfterScroll(
		page: Page,
		path: string,
		signal?: AbortSignal,
	): Promise<unknown> {
		const capture = new AbortController();
		const captureSignal = signal ? AbortSignal.any([signal, capture.signal]) : capture.signal;
		let requestStarted = false;
		const onRequest = (request: Request): void => {
			const url = new URL(request.url());
			if (this.isAllowedHost(url.hostname) && url.pathname === path) {
				requestStarted = true;
			}
		};
		page.on('request', onRequest);
		const responsePromise = this.waitForApiResponse(page, path, captureSignal);
		try {
			const [, response] = await Promise.all([
				(async () => {
					if (path !== HOME_FEED_PATH) {
						await page.evaluate('window.scrollTo(0, document.body.scrollHeight)');
						return;
					}
					await waitForHomeFeedReady(page, RESPONSE_TIMEOUT);
					// Virtualized pages can already be at the bottom, and their scroll
					// handler can throttle an immediate next-page action. Retry the scroll
					// only until the first request starts, so one action loads one page.
					while (!captureSignal.aborted && !requestStarted) {
						await page.evaluate(() => {
							const bottom = Math.max(0, document.documentElement.scrollHeight - innerHeight);
							window.scrollTo(0, scrollY >= bottom - 2 ? Math.max(0, bottom - 80) : bottom);
						});
						if (!requestStarted) {
							await page.waitForTimeout(300);
						}
					}
				})(),
				responsePromise,
			]);
			return await this.readResponse(response);
		} catch (error) {
			if (signal?.aborted) {
				throw new SourceError('unknown', l10n.t('The request was cancelled.'), false);
			}
			if (error instanceof SourceError) {
				throw error;
			}
			throw new SourceError(
				'network',
				l10n.t('The page did not return the next page of content. Please try again later.'),
				true,
			);
		} finally {
			capture.abort();
			page.off('request', onRequest);
		}
	}

	private waitForApiResponse(page: Page, path: string, signal?: AbortSignal): Promise<Response> {
		return new Promise<Response>((resolve, reject) => {
			let settled = false;
			// Responses, redirects, cancellation, and page closure share one cleanup path.
			const finish = (error?: SourceError, response?: Response): void => {
				if (settled) {
					return;
				}
				settled = true;
				clearTimeout(timeout);
				page.off('response', onResponse);
				page.off('framenavigated', onFrameNavigated);
				page.off('close', onClose);
				signal?.removeEventListener('abort', onAbort);
				if (error) {
					reject(error);
				} else if (response) {
					resolve(response);
				}
			};
			const onResponse = (response: Response): void => {
				try {
					const url = new URL(response.url());
					if (this.isAllowedHost(url.hostname) && url.pathname === path) {
						finish(undefined, response);
					}
				} catch {
					/* Ignore malformed and unrelated response URLs. */
				}
			};
			const onFrameNavigated = (frame: Frame): void => {
				if (frame !== page.mainFrame()) {
					return;
				}
				const error = classifyOfficialErrorRedirect(frame.url());
				if (error) {
					this.logger?.warn(
						'Official page redirect detected (operation: content-load, kind: %s, code: %s).',
						error.kind,
						error.platformCode ?? 'unknown',
					);
					finish(new SourceError(officialPageErrorSourceCode(error), error.message, false));
				}
			};
			const onAbort = (): void =>
				finish(new SourceError('unknown', l10n.t('The request was cancelled.'), false));
			const onClose = (): void =>
				finish(
					new SourceError(
						'network',
						l10n.t('The content page has closed and can no longer be read.'),
						true,
					),
				);
			const timeout = setTimeout(
				() =>
					finish(
						new SourceError(
							'network',
							l10n.t(
								'The page did not return content in time. Check your network or login status.',
							),
							true,
						),
					),
				RESPONSE_TIMEOUT,
			);
			page.on('response', onResponse);
			page.on('framenavigated', onFrameNavigated);
			page.on('close', onClose);
			signal?.addEventListener('abort', onAbort, { once: true });
			if (signal?.aborted) {
				onAbort();
			}
		});
	}

	private async readResponse(response: Response): Promise<unknown> {
		if (!this.isAllowedHost(new URL(response.url()).hostname)) {
			throw new SourceError(
				'access-restricted',
				l10n.t('The page returned data from an unofficial domain.'),
				false,
			);
		}
		if (
			response.status() === 401 ||
			response.status() === 403 ||
			response.status() === 429 ||
			response.status() === 461 ||
			response.status() === 471
		) {
			this.logger?.warn(
				'Official API response was restricted (http_status: %s).',
				response.status(),
			);
			throw new SourceError(
				'access-restricted',
				l10n.t(
					'Xiaohongshu has restricted access to this page. Follow the official page instructions before retrying.',
				),
				false,
			);
		}
		const contentLength = Number(response.headers()['content-length'] ?? 0);
		if (contentLength > RESPONSE_LIMIT) {
			throw new SourceError(
				'parse-failure',
				l10n.t('The page response exceeds the allowed size.'),
				false,
			);
		}
		try {
			const payload: unknown = await response.json();
			const root = payload as { success?: unknown; code?: unknown; data?: unknown };
			if (root?.success === false || (root?.code !== undefined && String(root.code) !== '0')) {
				throw new SourceError(
					'access-restricted',
					l10n.t(
						'Xiaohongshu did not provide this page content. Check your login status or try again later.',
					),
					false,
				);
			}
			return payload;
		} catch (error) {
			if (error instanceof SourceError) {
				throw error;
			}
			throw new SourceError(
				'parse-failure',
				l10n.t('The page response format cannot be read at the moment.'),
				false,
			);
		}
	}

	private toPageResult(key: string, stream: Stream, payload: unknown): PageResult<FeedItem> {
		const normalized = normalizePageResponse(payload, key === 'home' || key === 'explore');
		const normalizedIds = new Set(normalized.items.map((entry) => entry.id));
		for (const raw of this.getRawItems(payload)) {
			const id = getNoteId(raw);
			const token = getNoteToken(raw);
			if (id && normalizedIds.has(id) && token.token) {
				// Keep the platform source with its token; reader contexts use internal names.
				const source = token.source ?? (key.startsWith('search:') ? 'pc_search' : 'pc_feed');
				this.rememberNoteToken(id, { token: token.token, source });
			}
		}
		stream.nextIndex += 1;
		this.logger?.debug(
			'Normalized feed page (feed: %s, page: %s, items: %s, has_more: %s).',
			key.startsWith('search:') ? 'search' : key,
			stream.nextIndex,
			normalized.items.length,
			normalized.hasMore,
		);
		return {
			items: normalized.items,
			nextCursor: normalized.hasMore ? String(stream.nextIndex) : undefined,
		};
	}

	private rememberNoteToken(id: string, entry: NoteTokenEntry): void {
		// Re-insert so updated keys move to the most-recently-used tail of the Map.
		this.noteTokens.delete(id);
		this.noteTokens.set(id, entry);
		while (this.noteTokens.size > this.maxNoteTokens) {
			const oldestKey = this.noteTokens.keys().next().value;
			if (oldestKey === undefined) {
				break;
			}
			this.noteTokens.delete(oldestKey);
		}
	}

	private readNoteToken(id: string): NoteTokenEntry | undefined {
		const entry = this.noteTokens.get(id);
		if (!entry) {
			return undefined;
		}
		// Refresh recency on read so actively opened notes are not evicted first.
		this.noteTokens.delete(id);
		this.noteTokens.set(id, entry);
		return entry;
	}

	private getDetailUrl(id: string, context?: NoteSourceContext): string {
		const url = new URL(`/explore/${encodeURIComponent(id)}`, SITE_ORIGIN);
		const tokenInfo = this.readNoteToken(id);
		if (tokenInfo?.token) {
			const source = tokenInfo.source ?? (context?.source === 'search' ? 'pc_search' : 'pc_feed');
			url.searchParams.set('xsec_token', tokenInfo.token);
			url.searchParams.set('xsec_source', source);
		}
		return url.toString();
	}

	private isAllowedHost(hostname: string): boolean {
		return hostname === 'xiaohongshu.com' || hostname.endsWith('.xiaohongshu.com');
	}

	private getRawItems(value: unknown): unknown[] {
		const root = value as { data?: { items?: unknown[] } };
		return Array.isArray(root?.data?.items) ? root.data.items : [];
	}

	private async closeStream(key: string): Promise<void> {
		const stream = this.streams.get(key);
		if (!stream) {
			return;
		}
		this.streams.delete(key);
		stream.closed = true;
		await stream.page.close().catch(() => undefined);
	}
}
