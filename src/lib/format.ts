/** "12 m ago", "3 h ago", "2 d ago" */
export function ago(iso: string, now = Date.now()): string {
	const s = Math.max(0, (now - Date.parse(iso)) / 1000);
	if (s < 90) return 'just now';
	const m = Math.round(s / 60);
	if (m < 60) return `${m} m ago`;
	const h = Math.round(m / 60);
	if (h < 48) return `${h} h ago`;
	return `${Math.round(h / 24)} d ago`;
}

export function stars(n: number | null | undefined): string {
	if (!n) return '';
	return '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n));
}
