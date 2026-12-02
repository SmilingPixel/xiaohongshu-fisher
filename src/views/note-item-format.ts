import * as l10n from '@vscode/l10n';
import type { FeedItem, MediaType } from '../models/content';

function getLocale(language: string): string {
	return language.toLowerCase() === 'zh-cn' ? 'zh-CN' : 'en';
}

export function getMediaTypeLabel(mediaType: MediaType): string | undefined {
	if (mediaType === 'image') {
		return l10n.t('Image');
	}
	if (mediaType === 'video') {
		return l10n.t('Video');
	}
	if (mediaType === 'mixed') {
		return l10n.t('Mixed');
	}
	return undefined;
}

export function getMediaTypeIconId(mediaType: MediaType): string {
	if (mediaType === 'video') {
		return 'device-camera-video';
	}
	if (mediaType === 'image') {
		return 'file-media';
	}
	if (mediaType === 'mixed') {
		return 'layers';
	}
	return 'note';
}

export function formatCompactCount(value: number, language = 'en'): string {
	return new Intl.NumberFormat(getLocale(language), {
		notation: 'compact',
		maximumFractionDigits: 1,
	}).format(value);
}

export function formatPublishedDate(
	publishedAt: string | undefined,
	language = 'en',
	style: 'short' | 'full' = 'short',
): string | undefined {
	if (!publishedAt || Number.isNaN(Date.parse(publishedAt))) {
		return undefined;
	}
	const date = new Date(publishedAt);
	const options: Intl.DateTimeFormatOptions =
		style === 'full' ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'short' };
	return new Intl.DateTimeFormat(getLocale(language), options).format(date);
}

/** Builds a concise single-line metadata summary for a note row in the sidebar. */
export function formatNoteDescription(item: FeedItem, language = 'en'): string {
	const parts: Array<string | undefined> = [
		item.author?.name,
		getMediaTypeLabel(item.mediaType),
		item.stats?.likes === undefined
			? undefined
			: l10n.t('Likes: {count}', { count: formatCompactCount(item.stats.likes, language) }),
		item.stats?.collects === undefined
			? undefined
			: l10n.t('Saves: {count}', { count: formatCompactCount(item.stats.collects, language) }),
		formatPublishedDate(item.publishedAt, language, 'short'),
	];
	return parts.filter((part): part is string => Boolean(part)).join(' · ');
}

/** Builds a plain-text multi-line tooltip so untrusted platform text is never parsed as Markdown. */
export function formatNoteTooltip(item: FeedItem, language = 'en'): string {
	const lines: string[] = [item.title];
	const metadata = [
		item.author?.name,
		getMediaTypeLabel(item.mediaType),
		formatPublishedDate(item.publishedAt, language, 'full'),
	]
		.filter((part): part is string => Boolean(part))
		.join(' · ');
	if (metadata) {
		lines.push(metadata);
	}

	const numbers = new Intl.NumberFormat(getLocale(language));
	const stats = [
		item.stats?.likes === undefined
			? undefined
			: l10n.t('Likes: {count}', { count: numbers.format(item.stats.likes) }),
		item.stats?.collects === undefined
			? undefined
			: l10n.t('Saves: {count}', { count: numbers.format(item.stats.collects) }),
		item.stats?.comments === undefined
			? undefined
			: l10n.t('Comments: {count}', { count: numbers.format(item.stats.comments) }),
	]
		.filter((part): part is string => Boolean(part))
		.join(' · ');
	if (stats) {
		lines.push(stats);
	}

	if (item.excerpt && item.excerpt !== item.title) {
		lines.push('', item.excerpt);
	}

	return lines.join('\n');
}
