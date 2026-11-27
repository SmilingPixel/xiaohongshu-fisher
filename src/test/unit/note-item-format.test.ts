import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as path from 'node:path';
import { test } from 'node:test';
import * as l10n from '@vscode/l10n';
import type { FeedItem } from '../../models/content';
import {
	formatNoteDescription,
	formatNoteTooltip,
	getMediaTypeIconId,
	getMediaTypeLabel,
} from '../../views/note-item-format';

const sampleNote: FeedItem = {
	id: 'note-1',
	title: 'Autumn Coffee Guide',
	excerpt: 'Three cozy cafes to visit this weekend.',
	author: { name: 'Momo' },
	mediaType: 'video',
	noteUrl: 'https://www.xiaohongshu.com/explore/note-1',
	publishedAt: '2026-10-15T08:30:00.000Z',
	stats: {
		likes: 12500,
		collects: 340,
		comments: 42,
	},
};

test('maps media types to distinct Codicon icon IDs', () => {
	assert.equal(getMediaTypeIconId('image'), 'file-media');
	assert.equal(getMediaTypeIconId('video'), 'device-camera-video');
	assert.equal(getMediaTypeIconId('mixed'), 'layers');
	assert.equal(getMediaTypeIconId('unknown'), 'note');
});

test('formats localized media type, stats, and publish date for description and tooltip', async () => {
	l10n.config({ contents: {} });
	assert.equal(getMediaTypeLabel('image'), 'Image');
	assert.equal(getMediaTypeLabel('video'), 'Video');
	assert.equal(getMediaTypeLabel('mixed'), 'Mixed');
	assert.equal(getMediaTypeLabel('unknown'), undefined);

	const englishDescription = formatNoteDescription(sampleNote, 'en');
	assert.match(englishDescription, /Momo/);
	assert.match(englishDescription, /Video/);
	assert.match(englishDescription, /Likes: 12\.5K/);
	assert.match(englishDescription, /Saves: 340/);
	assert.match(englishDescription, /26/);

	const englishTooltip = formatNoteTooltip(sampleNote, 'en');
	assert.match(englishTooltip, /^Autumn Coffee Guide\n/);
	assert.match(englishTooltip, /Likes: 12,500 · Saves: 340 · Comments: 42/);
	assert.match(englishTooltip, /\n\nThree cozy cafes to visit this weekend\.$/);

	const zhBundle = JSON.parse(
		await readFile(path.resolve(__dirname, '../../../l10n/bundle.l10n.zh-cn.json'), 'utf8'),
	) as Record<string, string>;
	try {
		l10n.config({ contents: zhBundle });
		assert.equal(getMediaTypeLabel('image'), '图文');
		assert.equal(getMediaTypeLabel('video'), '视频');
		assert.equal(getMediaTypeLabel('mixed'), '图文/视频');

		const zhDescription = formatNoteDescription(sampleNote, 'zh-cn');
		assert.match(zhDescription, /Momo/);
		assert.match(zhDescription, /视频/);
		assert.match(zhDescription, /赞 1\.3万/);
		assert.match(zhDescription, /收藏 340/);
	} finally {
		l10n.config({ contents: {} });
	}
});

test('omits unknown media type, invalid dates, and duplicate excerpt from formatted output', () => {
	l10n.config({ contents: {} });
	const minimal: FeedItem = {
		id: 'note-2',
		title: 'Plain Note',
		excerpt: 'Plain Note',
		mediaType: 'unknown',
		noteUrl: 'https://www.xiaohongshu.com/explore/note-2',
		publishedAt: 'not-a-date',
	};

	assert.equal(formatNoteDescription(minimal, 'en'), '');
	assert.equal(formatNoteTooltip(minimal, 'en'), 'Plain Note');
});
