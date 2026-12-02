import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { NoteDetail } from '../../models/content';
import {
	isReaderMessage,
	renderNoteDetail,
	renderReaderHtml,
	trustedImageUrl,
} from '../../webview/reader-security';

const detail: NoteDetail = {
	id: 'note-1',
	title: '<script>alert(1)</script>',
	body: 'safe text\n<img src=x onerror=alert(1)>',
	mediaType: 'image',
	noteUrl: 'https://www.xiaohongshu.com/explore/note-1',
	media: [
		{ type: 'image', url: 'https://sns-img.xhscdn.com/image.jpg', alt: 'cover' },
		{ type: 'image', url: 'https://attacker.example/image.jpg' },
		{ type: 'image', url: 'javascript:alert(1)' },
	],
	topics: ['topic <x>'],
};

test('accepts only the reader command message schema', () => {
	assert.equal(isReaderMessage({ command: 'retry' }), true);
	assert.equal(isReaderMessage({ command: 'open-in-browser' }), true);
	assert.equal(isReaderMessage({ command: 'search-topic', topic: 'coffee' }), true);
	assert.equal(isReaderMessage({ command: 'search-topic', topic: '   ' }), false);
	assert.equal(isReaderMessage({ command: 'search-topic', topic: 'a'.repeat(201) }), false);
	assert.equal(isReaderMessage({ command: 'search-topic', topic: 'coffee', extra: true }), false);
	assert.equal(isReaderMessage({ command: 'search-topic' }), false);
	assert.equal(isReaderMessage({ command: 'retry', url: 'https://attacker.example' }), false);
	assert.equal(isReaderMessage({ command: 'execute' }), false);
	assert.equal(isReaderMessage(null), false);
});

test('renders note fields as text, clickable topics, and only allows trusted HTTPS image hosts', () => {
	const html = renderNoteDetail(detail);
	assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
	assert.match(html, /safe text<br>&lt;img src=x onerror=alert\(1\)&gt;/);
	assert.match(
		html,
		/<button type="button" class="topic-chip" data-command="search-topic" data-topic="topic &lt;x&gt;">#topic &lt;x&gt;<\/button>/,
	);
	assert.doesNotMatch(html, /class="video-notice"/);
	assert.match(html, /https:\/\/sns-img\.xhscdn\.com\/image\.jpg/);
	assert.doesNotMatch(html, /attacker\.example|javascript:/);
	assert.equal(
		trustedImageUrl('https://sub.xiaohongshu.com/image.jpg'),
		'https://sub.xiaohongshu.com/image.jpg',
	);
	assert.equal(trustedImageUrl('https://xiaohongshu.com.attacker.example/image.jpg'), undefined);
	assert.equal(trustedImageUrl('http://sns-img.xhscdn.com/image.jpg'), undefined);
});

test('renders a browser watch notice for video notes without autoplaying media', () => {
	const videoNote: NoteDetail = {
		...detail,
		mediaType: 'video',
		media: [{ type: 'video', coverUrl: 'https://sns-img.xhscdn.com/video-cover.jpg' }],
	};
	const html = renderNoteDetail(videoNote);
	assert.match(html, /class="video-notice"/);
	assert.match(html, /This is a video note\. Open it in your browser to watch the video\./);
	assert.match(html, /data-command="open-in-browser">Watch in Browser<\/button>/);
	assert.match(html, /https:\/\/sns-img\.xhscdn\.com\/video-cover\.jpg/);
	assert.doesNotMatch(html, /<video\b/i);
});

test('uses a restrictive CSP and per-document nonces without remote scripts', () => {
	const html = renderReaderHtml('Reader', '<p>content</p>');
	const nonce = html.match(/script-src 'nonce-([^']+)'/)?.[1];
	assert.ok(nonce);
	assert.match(html, /default-src 'none'/);
	assert.match(html, /img-src https:\/\/xhscdn\.com https:\/\/\*\.xhscdn\.com/);
	assert.match(html, /https:\/\/xiaohongshu\.com https:\/\/\*\.xiaohongshu\.com/);
	assert.ok(html.includes(`<script nonce="${nonce}">`));
	assert.doesNotMatch(html, /<script[^>]+src=/);
});
