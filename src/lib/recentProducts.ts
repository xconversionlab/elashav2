const KEY = 'elasha_recent_products';
export function getRecentProducts(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string').slice(0, 8) : [];
  } catch { return []; }
}
export function rememberProduct(id: string) {
  try { localStorage.setItem(KEY, JSON.stringify([id, ...getRecentProducts().filter(value => value !== id)].slice(0, 8))); } catch { /* Optional local feature. */ }
}
