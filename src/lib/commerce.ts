import type { Order, Product } from '@/types';

/** Only captured, non-refunded payments count as collected sales. */
export function isPaidOrder(order: Pick<Order, 'payment_status'>): boolean {
  return order.payment_status === 'paid';
}

export function matchesProduct(product: Product, query: string): boolean {
  const text = [product.name, product.description, product.garment_type, product.collection?.name]
    .filter(Boolean).join(' ').toLowerCase();
  return query.trim().toLowerCase().split(/\s+/).every(term => text.includes(term));
}

/** Neutralizes spreadsheet formulas as well as escaping CSV delimiters. */
export function csvCell(value: unknown): string {
  let text = String(value ?? '');
  if (/^[\s]*[=+\-@]|^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

export function downloadCsv(filename: string, rows: unknown[][]): void {
  const url = URL.createObjectURL(new Blob(['\uFEFF', rows.map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function allowedFulfilmentStatuses(order: Pick<Order, 'status' | 'payment_status'>): Order['status'][] {
  // Refunds and captured-payment exceptions must be resolved in the payment workflow.
  if (!isPaidOrder(order)) return [order.status];
  const next: Partial<Record<Order['status'], Order['status']>> = {
    pending: 'processing', processing: 'shipped', shipped: 'delivered',
  };
  const following = next[order.status];
  return following ? [order.status, following] : [order.status];
}
