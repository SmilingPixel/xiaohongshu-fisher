import * as vscode from 'vscode';
import type { FeedItem, NoteSource } from '../models/content';
import { SourceError } from '../models/source-error';
import type { ContentApplicationService } from '../application/content-service';
import { escapeHtml, isReaderMessage, renderNoteDetail, renderReaderHtml } from './reader-security';

/** Reuses one reader panel and aborts detail requests superseded by later selections or close. */
export class NoteReader implements vscode.Disposable {
	private panel?: vscode.WebviewPanel;
	private item?: FeedItem;
	private source: NoteSource = 'external';
	private requestVersion = 0;
	private requestController?: AbortController;
	private readonly panelDisposables: vscode.Disposable[] = [];

	constructor(private readonly application: ContentApplicationService) {}

	async open(item: FeedItem, source: NoteSource = 'external'): Promise<void> {
		this.item = item;
		this.source = source;
		const panel = this.getPanel();
		panel.title = item.title;
		panel.webview.html = renderReaderHtml(
			item.title,
			`<p>${escapeHtml(vscode.l10n.t('Reading note…'))}</p>`,
			vscode.env.language,
		);
		await this.loadDetail(item, source);
	}

	dispose(): void {
		this.cancelPendingRequest();
		this.disposePanelListeners();
		this.panel?.dispose();
		this.panel = undefined;
		this.item = undefined;
		this.source = 'external';
	}

	private disposePanelListeners(): void {
		for (const disposable of this.panelDisposables.splice(0)) {
			disposable.dispose();
		}
	}

	private cancelPendingRequest(): void {
		this.requestController?.abort();
		this.requestController = undefined;
	}

	private getPanel(): vscode.WebviewPanel {
		if (this.panel) {
			this.panel.reveal(vscode.ViewColumn.Active);
			return this.panel;
		}
		const panel = vscode.window.createWebviewPanel(
			'xiaohongshuFisher.noteReader',
			vscode.l10n.t('Xiaohongshu Note'),
			vscode.ViewColumn.Active,
			{
				enableScripts: true,
				localResourceRoots: [],
			},
		);
		this.panel = panel;
		this.panelDisposables.push(
			panel.webview.onDidReceiveMessage((value: unknown) => this.onMessage(value)),
			panel.onDidDispose(() => {
				this.cancelPendingRequest();
				this.panel = undefined;
				this.item = undefined;
				this.source = 'external';
				this.disposePanelListeners();
			}),
		);
		return panel;
	}

	private async onMessage(value: unknown): Promise<void> {
		if (!isReaderMessage(value)) {
			return;
		}
		if (value.command === 'search-topic') {
			await vscode.commands.executeCommand('xiaohongshu-fisher.searchNotes', value.topic.trim());
			return;
		}
		if (!this.item) {
			return;
		}
		if (value.command === 'retry') {
			await this.loadDetail(this.item, this.source);
			return;
		}
		// Resolve access parameters in the host command, never in WebView HTML or messages.
		await vscode.commands.executeCommand('xiaohongshu-fisher.openInBrowser', this.item);
	}

	private async loadDetail(item: FeedItem, source: NoteSource): Promise<void> {
		const panel = this.panel;
		if (!panel) {
			return;
		}
		// Cancel any in-flight detail read so switching notes or closing the panel stops browser work.
		this.cancelPendingRequest();
		const controller = new AbortController();
		this.requestController = controller;
		const version = ++this.requestVersion;
		try {
			const detail = await this.application.getNoteDetail(
				item.id,
				{
					noteUrl: item.noteUrl,
					source,
				},
				controller.signal,
			);
			if (
				controller.signal.aborted ||
				this.panel !== panel ||
				this.item?.id !== item.id ||
				version !== this.requestVersion
			) {
				return;
			}
			panel.title = detail.title;
			panel.webview.html = renderReaderHtml(
				detail.title,
				renderNoteDetail(detail, vscode.env.language),
				vscode.env.language,
			);
		} catch (error) {
			if (
				controller.signal.aborted ||
				this.panel !== panel ||
				this.item?.id !== item.id ||
				version !== this.requestVersion
			) {
				return;
			}
			const message =
				error instanceof SourceError
					? error.message
					: vscode.l10n.t('Unable to read this note at the moment.');
			panel.webview.html = renderReaderHtml(
				item.title,
				`<h1>${escapeHtml(item.title)}</h1><p>${escapeHtml(message)}</p><p>${escapeHtml(vscode.l10n.t('You can continue reading on the official Xiaohongshu page.'))}</p>`,
				vscode.env.language,
			);
		} finally {
			if (this.requestController === controller) {
				this.requestController = undefined;
			}
		}
	}
}
