import * as assert from 'assert';
import * as vscode from 'vscode';
import { mock } from 'node:test';
import { deactivate, hostActions } from '../extension';
import { XiaohongshuPageSource } from '../sources/xiaohongshu-page-source';

const commandIds = [
	'xiaohongshu-fisher.refreshHomeFeed',
	'xiaohongshu-fisher.refreshExploreFeed',
	'xiaohongshu-fisher.searchNotes',
	'xiaohongshu-fisher.refreshSearchResults',
	'xiaohongshu-fisher.loadMore',
	'xiaohongshu-fisher.openNote',
	'xiaohongshu-fisher.openInBrowser',
	'xiaohongshu-fisher.copyNoteLink',
	'xiaohongshu-fisher.openLogin',
	'xiaohongshu-fisher.refreshLoginQr',
	'xiaohongshu-fisher.installBrowserRuntime',
	'xiaohongshu-fisher.clearSession',
];

suite('Extension Test Suite', () => {
	const extension = vscode.extensions.getExtension('smiling-pixel.xiaohongshu-fisher');
	assert.ok(extension);

	test('activates and registers each contributed command', async () => {
		await extension.activate();
		const registered = new Set(await vscode.commands.getCommands(true));
		const contributed = extension.packageJSON.contributes.commands.map(
			(command: { command: string }) => command.command,
		);

		assert.deepStrictEqual(contributed, commandIds);
		for (const commandId of commandIds) {
			assert.ok(registered.has(commandId), `${commandId} should be registered`);
		}
	});

	test('contributes the expected Activity Bar views', () => {
		const manifest = extension.packageJSON.contributes;
		assert.strictEqual(manifest.viewsContainers.activitybar[0].id, 'xiaohongshuFisher');
		assert.deepStrictEqual(
			manifest.views.xiaohongshuFisher.map((view: { id: string }) => view.id),
			[
				'xiaohongshuFisher.homeFeed',
				'xiaohongshuFisher.exploreFeed',
				'xiaohongshuFisher.searchResults',
			],
		);
	});

	test('contributes note item inline and context actions', () => {
		const itemMenus = extension.packageJSON.contributes.menus['view/item/context'] as Array<{
			command: string;
			group: string;
			when: string;
		}>;
		assert.ok(
			itemMenus.some(
				(entry) =>
					entry.command === 'xiaohongshu-fisher.openInBrowser' &&
					entry.group.startsWith('inline') &&
					entry.when.includes('viewItem == note'),
			),
		);
		assert.ok(
			itemMenus.some(
				(entry) =>
					entry.command === 'xiaohongshu-fisher.copyNoteLink' &&
					entry.group.startsWith('inline') &&
					entry.when.includes('viewItem == note'),
			),
		);
	});

	test('resolves host-only access parameters for browser and clipboard commands without opening a browser', async () => {
		await extension.activate();
		const noteUrl = 'https://www.xiaohongshu.com/explore/fixture-note';
		const resolvedUrl = `${noteUrl}?xsec_token=fixture-token&xsec_source=pc_feed`;
		const resolver = mock.method(XiaohongshuPageSource.prototype, 'getNoteUrl', (id: string) => {
			assert.strictEqual(id, 'fixture-note');
			return resolvedUrl;
		});
		const opened: string[] = [];
		const opener = mock.method(hostActions, 'openExternal', async (uri: vscode.Uri) => {
			opened.push(uri.toString(true));
			return true;
		});
		const copied: string[] = [];
		const clipboard = mock.method(hostActions, 'writeClipboardText', async (text: string) => {
			copied.push(text);
		});
		try {
			const openCommand = 'xiaohongshu-fisher.openInBrowser';
			await vscode.commands.executeCommand(openCommand, { id: 'fixture-note', noteUrl });
			await vscode.commands.executeCommand(openCommand, {
				note: { id: 'fixture-note', noteUrl },
			});
			await vscode.commands.executeCommand(openCommand, noteUrl);
			const suppliedUrl = `${noteUrl}?xsec_token=supplied-fixture&xsec_source=pc_search`;
			await vscode.commands.executeCommand(openCommand, suppliedUrl);
			assert.deepStrictEqual(opened, [resolvedUrl, resolvedUrl, resolvedUrl, suppliedUrl]);

			const copyCommand = 'xiaohongshu-fisher.copyNoteLink';
			await vscode.commands.executeCommand(copyCommand, {
				note: { id: 'fixture-note', noteUrl },
			});
			assert.deepStrictEqual(copied, [resolvedUrl]);
			assert.strictEqual(resolver.mock.callCount(), 4);
		} finally {
			clipboard.mock.restore();
			opener.mock.restore();
			resolver.mock.restore();
		}
	});

	test('awaits asynchronous page-source cleanup once on deactivate', async () => {
		await extension.activate();
		let finished = false;
		const disposeMock = mock.method(XiaohongshuPageSource.prototype, 'dispose', async () => {
			await new Promise((resolve) => setTimeout(resolve, 10));
			finished = true;
		});
		try {
			await deactivate();
			assert.strictEqual(finished, true);
			await deactivate();
			assert.strictEqual(disposeMock.mock.callCount(), 1);
		} finally {
			disposeMock.mock.restore();
		}
	});
});
