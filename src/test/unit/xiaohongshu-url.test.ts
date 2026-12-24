import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	isTrustedXiaohongshuUrl,
	isXiaohongshuHost,
	parseTrustedXiaohongshuUrl,
} from '../../models/xiaohongshu-url';

test('validates official Xiaohongshu hostnames and rejects lookalike domains', () => {
	assert.equal(isXiaohongshuHost('xiaohongshu.com'), true);
	assert.equal(isXiaohongshuHost('www.xiaohongshu.com'), true);
	assert.equal(isXiaohongshuHost('EDITH.XIAOHONGSHU.COM'), true);
	assert.equal(isXiaohongshuHost('xiaohongshu.com.evil.test'), false);
	assert.equal(isXiaohongshuHost('evilxiaohongshu.com'), false);
});

test('accepts only HTTPS Xiaohongshu URLs without credentials or custom ports', () => {
	const parsed = parseTrustedXiaohongshuUrl('https://www.xiaohongshu.com/explore/note-1');
	assert.equal(parsed?.pathname, '/explore/note-1');
	assert.equal(isTrustedXiaohongshuUrl('https://xiaohongshu.com/login'), true);

	for (const rejected of [
		'http://www.xiaohongshu.com/explore/note-1',
		'https://user:pass@www.xiaohongshu.com/explore/note-1',
		'https://www.xiaohongshu.com:8443/explore/note-1',
		'https://www.xiaohongshu.com.evil.test/explore/note-1',
		'not-a-url',
	]) {
		assert.equal(parseTrustedXiaohongshuUrl(rejected), undefined);
		assert.equal(isTrustedXiaohongshuUrl(rejected), false);
	}
});
