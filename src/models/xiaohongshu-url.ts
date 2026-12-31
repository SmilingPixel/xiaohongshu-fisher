/** Returns whether a hostname belongs to Xiaohongshu's official domain. */
export function isXiaohongshuHost(hostname: string): boolean {
	const normalized = hostname.toLowerCase();
	return normalized === 'xiaohongshu.com' || normalized.endsWith('.xiaohongshu.com');
}

/** Parses and validates a trusted HTTPS Xiaohongshu URL without credentials or custom ports. */
export function parseTrustedXiaohongshuUrl(value: string): URL | undefined {
	try {
		const url = new URL(value);
		if (
			url.protocol !== 'https:' ||
			url.username ||
			url.password ||
			url.port ||
			!isXiaohongshuHost(url.hostname)
		) {
			return undefined;
		}
		return url;
	} catch {
		return undefined;
	}
}

export function isTrustedXiaohongshuUrl(value: string): boolean {
	return parseTrustedXiaohongshuUrl(value) !== undefined;
}
