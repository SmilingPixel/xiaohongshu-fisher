import * as l10n from '@vscode/l10n';
import * as vscode from 'vscode';
import { ContentApplicationService, type FeedKey } from './application/content-service';
import type { FeedItem, NoteSource } from './models/content';
import { SourceError } from './models/source-error';
import { parseTrustedXiaohongshuUrl } from './models/xiaohongshu-url';
import { BrowserSession } from './session/browser-session';
import { LoginQrImageProvider } from './session/login-qr-image-provider';
import { XiaohongshuPageSource } from './sources/xiaohongshu-page-source';
import { LoginAssistant } from './webview/login-assistant';
import { NoteReader } from './webview/note-reader';
import { ExtensionLogger } from './logging';
import { SearchHistory } from './views/search-history';
import { StatusTreeProvider } from './views/status-tree-provider';

const COMMAND_PREFIX = 'xiaohongshu-fisher.';
const HAS_SEARCH_QUERY_CONTEXT = 'xiaohongshuFisher.hasSearchQuery';
type ViewKey = 'homeFeed' | 'exploreFeed' | 'searchResults';
const FEED_VIEWS: Record<FeedKey, ViewKey> = {
	home: 'homeFeed',
	explore: 'exploreFeed',
	search: 'searchResults',
};
const VIEW_IDS: Record<FeedKey, string> = {
	home: 'xiaohongshuFisher.homeFeed',
	explore: 'xiaohongshuFisher.exploreFeed',
	search: 'xiaohongshuFisher.searchResults',
};

interface SearchQuickPickItem extends vscode.QuickPickItem {
	action: 'new' | 'history' | 'clear';
	query?: string;
}

export const hostActions = {
	openExternal: (uri: vscode.Uri): Thenable<boolean> => vscode.env.openExternal(uri),
	writeClipboardText: (text: string): Thenable<void> => vscode.env.clipboard.writeText(text),
};

let pendingDeactivation: (() => Promise<void>) | undefined;

function withViewProgress<T>(key: FeedKey, task: () => Promise<T>): Thenable<T> {
	return vscode.window.withProgress({ location: { viewId: VIEW_IDS[key] } }, task);
}

function registerCommand(
	context: vscode.ExtensionContext,
	command: string,
	handler: (...args: unknown[]) => unknown,
): void {
	context.subscriptions.push(
		vscode.commands.registerCommand(`${COMMAND_PREFIX}${command}`, handler),
	);
}

function unwrapNoteCandidate(value: unknown): unknown {
	if (typeof value === 'object' && value !== null && 'note' in value) {
		return value.note;
	}
	return value;
}

function extractFeedItem(value: unknown): FeedItem | undefined {
	const unwrapped = unwrapNoteCandidate(value);
	if (
		typeof unwrapped === 'object' &&
		unwrapped !== null &&
		'id' in unwrapped &&
		'title' in unwrapped &&
		'noteUrl' in unwrapped
	) {
		const candidate = unwrapped as Partial<FeedItem>;
		if (
			typeof candidate.id === 'string' &&
			typeof candidate.title === 'string' &&
			typeof candidate.noteUrl === 'string' &&
			candidate.noteUrl.length < 4096
		) {
			return candidate as FeedItem;
		}
	}
	return undefined;
}

function extractNoteSource(value: unknown, sourceArg?: unknown): NoteSource {
	let candidate = sourceArg;
	if (
		candidate === undefined &&
		typeof value === 'object' &&
		value !== null &&
		'feedKey' in value
	) {
		candidate = value.feedKey;
	}
	if (
		candidate === 'home' ||
		candidate === 'explore' ||
		candidate === 'search' ||
		candidate === 'external'
	) {
		return candidate;
	}
	return 'external';
}

function getTrustedNoteUrl(
	value: unknown,
	resolveNoteUrl: (id: string) => string,
): vscode.Uri | undefined {
	let candidate: unknown = unwrapNoteCandidate(value);
	if (typeof candidate === 'object' && candidate !== null && 'noteUrl' in candidate) {
		candidate = candidate.noteUrl;
	}
	if (typeof candidate !== 'string') {
		return undefined;
	}

	const url = parseTrustedXiaohongshuUrl(candidate);
	if (!url) {
		return undefined;
	}
	const noteId = /^\/explore\/([a-zA-Z0-9_-]+)\/?$/.exec(url.pathname)?.[1];
	if (noteId && !url.searchParams.get('xsec_token')) {
		return vscode.Uri.parse(resolveNoteUrl(noteId));
	}
	return vscode.Uri.parse(url.toString());
}

async function promptSearchQuery(
	history: SearchHistory,
	currentQuery?: string,
): Promise<string | undefined> {
	if (history.getAll().length === 0) {
		return vscode.window.showInputBox({
			prompt: vscode.l10n.t('Search Xiaohongshu notes'),
			value: currentQuery,
			ignoreFocusOut: true,
		});
	}

	return new Promise<string | undefined>((resolve) => {
		const quickPick = vscode.window.createQuickPick<SearchQuickPickItem>();
		quickPick.placeholder = vscode.l10n.t('Search Xiaohongshu notes or select a recent search');
		quickPick.ignoreFocusOut = true;
		quickPick.matchOnDescription = false;

		const removeButton: vscode.QuickInputButton = {
			iconPath: new vscode.ThemeIcon('trash'),
			tooltip: vscode.l10n.t('Remove from search history'),
		};

		const buildItems = (rawValue: string): SearchQuickPickItem[] => {
			const entries = history.getAll();
			const trimmed = rawValue.trim();
			const items: SearchQuickPickItem[] = [];
			if (trimmed && !entries.includes(trimmed)) {
				items.push({
					label: `$(search) ${trimmed}`,
					description: vscode.l10n.t('Search'),
					alwaysShow: true,
					action: 'new',
					query: trimmed,
				});
			}
			for (const entry of entries) {
				items.push({
					label: `$(history) ${entry}`,
					buttons: [removeButton],
					action: 'history',
					query: entry,
				});
			}
			if (entries.length > 0) {
				items.push({
					label: '',
					kind: vscode.QuickPickItemKind.Separator,
					action: 'clear',
				});
				items.push({
					label: `$(clear-all) ${vscode.l10n.t('Clear Search History')}`,
					alwaysShow: true,
					action: 'clear',
				});
			}
			return items;
		};

		let settled = false;
		const finish = (value: string | undefined): void => {
			if (!settled) {
				settled = true;
				resolve(value);
			}
		};

		const disposables: vscode.Disposable[] = [
			quickPick.onDidChangeValue((value) => {
				quickPick.items = buildItems(value);
			}),
			quickPick.onDidTriggerItemButton(async (event) => {
				if (event.item.action === 'history' && event.item.query) {
					await history.remove(event.item.query);
					quickPick.items = buildItems(quickPick.value);
				}
			}),
			quickPick.onDidAccept(async () => {
				const selected = quickPick.selectedItems[0];
				if (selected?.action === 'clear') {
					await history.clear();
					quickPick.items = buildItems(quickPick.value);
					return;
				}
				const chosen = selected?.query ?? quickPick.value;
				finish(chosen);
				quickPick.hide();
			}),
			quickPick.onDidHide(() => {
				finish(undefined);
				for (const disposable of disposables) {
					disposable.dispose();
				}
				quickPick.dispose();
			}),
		];

		quickPick.items = buildItems('');
		quickPick.show();
	});
}

/** Wires services and views; browser startup remains deferred until a user command needs it. */
export function activate(context: vscode.ExtensionContext): void {
	if (vscode.l10n.bundle) {
		l10n.config({ contents: vscode.l10n.bundle });
	}
	const logger = new ExtensionLogger();
	const session = new BrowserSession(context.globalStorageUri, logger, context.globalState);
	const source = new XiaohongshuPageSource(session, logger);
	const application = new ContentApplicationService(source, logger);
	const loginQrImageProvider = new LoginQrImageProvider();
	const loginAssistant = new LoginAssistant(session, loginQrImageProvider, logger);
	const reader = new NoteReader(application);
	const searchHistory = new SearchHistory(context.globalState);
	const providers: Record<ViewKey, StatusTreeProvider> = {
		homeFeed: new StatusTreeProvider('home', `${COMMAND_PREFIX}refreshHomeFeed`),
		exploreFeed: new StatusTreeProvider('explore', `${COMMAND_PREFIX}refreshExploreFeed`),
		searchResults: new StatusTreeProvider('search', `${COMMAND_PREFIX}searchNotes`),
	};

	let runtimeDisposal: Promise<void> | undefined;
	const disposeRuntime = (): Promise<void> => {
		if (!runtimeDisposal) {
			application.dispose();
			runtimeDisposal = source.dispose();
		}
		return runtimeDisposal;
	};
	pendingDeactivation = disposeRuntime;

	// BrowserSession is disposed via source.dispose() so stream pages close before the browser context.
	context.subscriptions.push(
		logger,
		loginQrImageProvider,
		loginAssistant,
		reader,
		{
			dispose: () => {
				void disposeRuntime();
			},
		},
		...Object.values(providers),
	);
	logger.info('Extension activated (remote: %s).', Boolean(vscode.env.remoteName));
	const searchTreeView = vscode.window.createTreeView(VIEW_IDS.search, {
		treeDataProvider: providers.searchResults,
	});
	context.subscriptions.push(
		vscode.window.createTreeView(VIEW_IDS.home, {
			treeDataProvider: providers.homeFeed,
		}),
		vscode.window.createTreeView(VIEW_IDS.explore, {
			treeDataProvider: providers.exploreFeed,
		}),
		searchTreeView,
	);
	void vscode.commands.executeCommand('setContext', HAS_SEARCH_QUERY_CONTEXT, false);
	const reportedErrors: Partial<Record<FeedKey, SourceError>> = {};
	context.subscriptions.push(
		application.subscribe((key, state) => {
			providers[FEED_VIEWS[key]].setState(state);
			if (key === 'search') {
				searchTreeView.description = state.query;
				void vscode.commands.executeCommand(
					'setContext',
					HAS_SEARCH_QUERY_CONTEXT,
					Boolean(state.query),
				);
			}
			if (!state.error) {
				delete reportedErrors[key];
				return;
			}
			if (state.items.length > 0 && reportedErrors[key] !== state.error) {
				reportedErrors[key] = state.error;
				void vscode.window.showWarningMessage(state.error.message);
			}
		}),
	);

	registerCommand(context, 'refreshHomeFeed', () => {
		return withViewProgress('home', () => application.refreshHomeFeed());
	});
	registerCommand(context, 'refreshExploreFeed', () => {
		return withViewProgress('explore', () => application.refreshExploreFeed());
	});
	registerCommand(context, 'searchNotes', async (initialQuery?: unknown) => {
		const query =
			typeof initialQuery === 'string'
				? initialQuery
				: await promptSearchQuery(searchHistory, application.getState('search').query);
		if (query === undefined) {
			return;
		}
		const trimmed = query.trim();
		if (!trimmed) {
			void vscode.window.showWarningMessage(vscode.l10n.t('Enter a search keyword.'));
			return;
		}
		await searchHistory.record(trimmed);
		void Promise.resolve(vscode.commands.executeCommand(`${VIEW_IDS.search}.focus`)).catch(
			() => undefined,
		);
		return withViewProgress('search', () => application.searchNotes(trimmed));
	});
	registerCommand(context, 'refreshSearchResults', async () => {
		if (!application.getState('search').query) {
			await vscode.commands.executeCommand(`${COMMAND_PREFIX}searchNotes`);
			return;
		}
		return withViewProgress('search', () => application.refreshSearchResults());
	});
	registerCommand(context, 'loadMore', async (...args: unknown[]) => {
		const key = args[0] as FeedKey | undefined;
		const selectedView =
			key ??
			(await vscode.window.showQuickPick(
				[
					{ label: vscode.l10n.t('Home'), key: 'home' as const },
					{ label: vscode.l10n.t('Explore'), key: 'explore' as const },
					{ label: vscode.l10n.t('Search Results'), key: 'search' as const },
				],
				{ placeHolder: vscode.l10n.t('Select a list to load more items') },
			));
		const targetKey = typeof selectedView === 'string' ? selectedView : selectedView?.key;
		if (targetKey) {
			return withViewProgress(targetKey, () => application.loadMore(targetKey));
		}
	});
	registerCommand(context, 'openNote', async (value: unknown, sourceArg?: unknown) => {
		const item = extractFeedItem(value);
		if (item) {
			await reader.open(item, extractNoteSource(value, sourceArg));
			return;
		}
		void vscode.window.showWarningMessage(
			vscode.l10n.t('No Xiaohongshu note is available to read.'),
		);
	});
	registerCommand(context, 'openInBrowser', async (value: unknown) => {
		const uri = getTrustedNoteUrl(value, (id) => application.getNoteUrl(id));
		if (uri) {
			await hostActions.openExternal(uri);
			return;
		}
		void vscode.window.showWarningMessage(
			vscode.l10n.t('No Xiaohongshu note link is available to open.'),
		);
	});
	registerCommand(context, 'copyNoteLink', async (value: unknown) => {
		const uri = getTrustedNoteUrl(value, (id) => application.getNoteUrl(id));
		if (uri) {
			await hostActions.writeClipboardText(uri.toString(true));
			void vscode.window.showInformationMessage(vscode.l10n.t('Note link copied to clipboard.'));
			return;
		}
		void vscode.window.showWarningMessage(
			vscode.l10n.t('No Xiaohongshu note link is available to copy.'),
		);
	});
	registerCommand(context, 'openLogin', async () => {
		try {
			await loginAssistant.open();
		} catch (error) {
			const sourceError = error instanceof SourceError ? error : undefined;
			if (sourceError?.code === 'browser-missing' || sourceError?.code === 'browser-dependencies') {
				void vscode.window
					.showErrorMessage(sourceError.message, vscode.l10n.t('Install Playwright Chromium'))
					.then((selection) => {
						if (selection) {
							void vscode.commands.executeCommand(`${COMMAND_PREFIX}installBrowserRuntime`);
						}
					});
				return;
			}
			void vscode.window.showErrorMessage(
				sourceError?.message ?? vscode.l10n.t('Unable to start login.'),
			);
		}
	});
	registerCommand(context, 'refreshLoginQr', () => {
		return loginAssistant.refreshQr();
	});
	registerCommand(context, 'installBrowserRuntime', () => {
		const terminal = vscode.window.createTerminal({
			name: vscode.l10n.t('Xiaohongshu Fisher: Install Browser'),
			cwd: context.extensionUri.fsPath,
		});
		terminal.show();
		terminal.sendText(
			process.platform === 'linux'
				? 'npm exec --no -- playwright install --with-deps chromium'
				: 'npm exec --no -- playwright install chromium',
		);
	});
	registerCommand(context, 'clearSession', async () => {
		const clearLabel = vscode.l10n.t('Clear Session');
		const answer = await vscode.window.showWarningMessage(
			vscode.l10n.t('Clear the browser session saved by Xiaohongshu Fisher?'),
			{ modal: true },
			clearLabel,
		);
		if (answer === clearLabel) {
			await session.clear();
			void vscode.window.showInformationMessage(
				vscode.l10n.t('The extension browser session has been cleared.'),
			);
		}
	});
}

/** Awaits asynchronous browser and page-stream cleanup when the extension host shuts down. */
export async function deactivate(): Promise<void> {
	const cleanup = pendingDeactivation;
	pendingDeactivation = undefined;
	if (cleanup) {
		await cleanup();
	}
}
