import { wcGet } from './api';

export type OrderStatus = 'pending' | 'processing' | 'on-hold' | 'completed' | 'cancelled' | 'refunded' | 'failed' | 'trash' | string;

export const STATUS_INFO: Record<string, { label: string; color: string; bg: string }> = {
  pending:    { label: 'Pendiente de pago', color: '#b26a00', bg: '#fff3e0' },
  processing: { label: 'Procesando',        color: '#1565c0', bg: '#e3f2fd' },
  'on-hold':  { label: 'En espera',         color: '#6a1b9a', bg: '#f3e5f5' },
  completed:  { label: 'Completado',        color: '#2e7d32', bg: '#e8f5e9' },
  cancelled:  { label: 'Cancelado',         color: '#757575', bg: '#eeeeee' },
  refunded:   { label: 'Reembolsado',       color: '#455a64', bg: '#eceff1' },
  failed:     { label: 'Fallido',           color: '#c62828', bg: '#ffebee' },
};

export const STATUS_FILTERS: { key: string; label: string }[] = [
  { key: 'any', label: 'Todos' },
  { key: 'processing', label: 'Procesando' },
  { key: 'on-hold', label: 'En espera' },
  { key: 'pending', label: 'Pendiente' },
  { key: 'completed', label: 'Completado' },
  { key: 'cancelled', label: 'Cancelado' },
  { key: 'refunded', label: 'Reembolsado' },
  { key: 'failed', label: 'Fallido' },
];

export function statusInfo(status: string) {
  return STATUS_INFO[status] ?? { label: status, color: '#555', bg: '#eee' };
}

export interface OrderItem {
  id: number;
  name: string;
  sku: string;
  quantity: number;
  total: string;
  imageUrl?: string;
}

export interface Order {
  id: number;
  number: string;
  status: OrderStatus;
  date: string;          // ISO
  total: string;
  currency: string;
  customer: string;
  email?: string;
  phone?: string;
  address?: string;
  paymentMethod?: string;
  shippingMethod?: string;
  shippingTotal?: string;
  discountTotal?: string;
  customerNote?: string;
  items: OrderItem[];
  itemCount: number;
}

export function formatMoney(value: string | number | undefined, currency = 'EUR'): string {
  const n = Number(value ?? 0);
  if (Number.isNaN(n)) return String(value ?? '');
  return n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + (currency === 'EUR' ? ' €' : ' ' + currency);
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function mapOrder(o: any): Order {
  const b = o.billing ?? {};
  const s = o.shipping ?? {};
  const name = [b.first_name, b.last_name].filter(Boolean).join(' ') || [s.first_name, s.last_name].filter(Boolean).join(' ') || 'Cliente';
  const addrSrc = s.address_1 ? s : b;
  const address = [addrSrc.address_1, addrSrc.address_2, [addrSrc.postcode, addrSrc.city].filter(Boolean).join(' '), addrSrc.state].filter(Boolean).join(', ');
  const items: OrderItem[] = (o.line_items ?? []).map((i: any) => ({
    id: i.id, name: i.name, sku: i.sku ?? '', quantity: i.quantity ?? 1, total: i.total, imageUrl: i.image?.src || undefined,
  }));
  return {
    id: o.id,
    number: String(o.number ?? o.id),
    status: o.status,
    date: o.date_created ?? '',
    total: o.total,
    currency: o.currency ?? 'EUR',
    customer: name,
    email: b.email || undefined,
    phone: b.phone || undefined,
    address: address || undefined,
    paymentMethod: o.payment_method_title || undefined,
    shippingMethod: (o.shipping_lines ?? []).map((l: any) => l.method_title).filter(Boolean).join(', ') || undefined,
    shippingTotal: o.shipping_total,
    discountTotal: o.discount_total,
    customerNote: o.customer_note || undefined,
    items,
    itemCount: items.reduce((n, i) => n + (i.quantity || 0), 0),
  };
}

export async function getOrders(opts: { status?: string; search?: string; page?: number; perPage?: number; signal?: AbortSignal } = {}): Promise<Order[]> {
  const { status = 'any', search, page = 1, perPage = 20, signal } = opts;
  const params: Record<string, string> = { per_page: String(perPage), page: String(page), orderby: 'date', order: 'desc' };
  if (status && status !== 'any') params.status = status;
  if (search && search.trim()) params.search = search.trim();
  // Caché corta: abrir/volver a la pestaña es instantáneo y "tirar para refrescar" pide datos nuevos
  const data = await wcGet('/orders', params, { ttl: 20_000, signal });
  return Array.isArray(data) ? data.map(mapOrder) : [];
}

export async function getOrderById(id: number): Promise<Order | null> {
  const o = await wcGet('/orders/' + id, {}, { ttl: 10_000 });
  return o ? mapOrder(o) : null;
}
