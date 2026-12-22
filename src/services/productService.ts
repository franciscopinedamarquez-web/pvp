export interface Product {
  id: number;
  sku: string;
  barcode: string;
  name: string;
  price: string;
  regularPrice: string;
  salePrice?: string;
  priceHtml: string;
  stockQuantity: number;
  stockStatus: 'instock' | 'outofstock' | 'onbackorder';
  category: 'comics' | 'manga' | 'juegos' | 'merchandising' | 'libros';
  imageUrl?: string;
  images: string[];
  description?: string;
  fullDescription?: string;
  publisher?: string;
  author?: string;
  attributes: { name: string; value: string }[];
  weight?: string;
  dimensions?: { length: string; width: string; height: string };
  tags: string[];
  categories: string[];
}

import { wcGet } from './api';

// Extrae precios del price_html de WooCommerce
// price_html es exactamente lo que muestra el frontend
// Ejemplo: <del>39,50 €</del><ins>37,53 €</ins>  o simplemente  39,50 €
function parsePriceHtml(html: string): { regular: string; sale?: string; current: string } {
  if (!html) return { regular: '', current: '' };

  // Limpia el HTML dejando solo texto
  const strip = (s: string) => s
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&euro;/g, '€')
    .replace(/&#8364;/g, '€')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .trim();

  // Precio tachado (precio original) — dentro de <del>
  const delMatch = html.match(/<del[^>]*>([\s\S]*?)<\/del>/i);
  // Precio en oferta — dentro de <ins>
  const insMatch = html.match(/<ins[^>]*>([\s\S]*?)<\/ins>/i);

  if (delMatch && insMatch) {
    const regular = strip(delMatch[1]);
    const sale = strip(insMatch[1]);
    return { regular, sale, current: sale };
  }

  // Sin oferta — precio simple
  const current = strip(html);
  return { regular: current, current };
}

const LIST_FIELDS = 'id,sku,name,price_html,stock_quantity,stock_status,images,categories,attributes,short_description,tags,weight,dimensions';
const TTL_LIST = 60_000;        // 1 min
const TTL_STATIC = 10 * 60_000; // 10 min
const PUBLISHED = { status: 'publish', _fields: LIST_FIELDS };

const barcodeCache = new Map<string, Product>();

async function list(params: Record<string, string>, ttl = TTL_LIST, signal?: AbortSignal): Promise<Product[]> {
  try {
    const data = await wcGet('/products', { ...PUBLISHED, ...params }, { ttl, signal });
    return Array.isArray(data) ? data.map(mapWooProduct) : [];
  } catch (e: any) {
    if (e?.name === 'AbortError') throw e;
    console.error('[WooCommerce] Error:', e);
    return [];
  }
}

/** Escaneo: SKU exacto (1 resultado, ficha completa). Resultado cacheado en sesión. */
export async function searchByBarcode(barcode: string): Promise<Product | null> {
  const code = barcode.trim();
  const cached = barcodeCache.get(code);
  if (cached) return cached;
  try {
    // En paralelo: SKU exacto y búsqueda general (se usa el primero que acierte, prefiriendo SKU)
    const bySku = wcGet('/products', { sku: code, per_page: '1' }, { ttl: TTL_LIST, timeout: 8000 });
    const bySearch = wcGet('/products', { search: code, per_page: '1', status: 'publish' }, { ttl: TTL_LIST, timeout: 8000 }).catch(() => []);
    const a = await bySku;
    let p = Array.isArray(a) && a.length ? a[0] : null;
    if (!p) { const b = await bySearch; p = Array.isArray(b) && b.length ? b[0] : null; }
    if (!p) return null;
    const product = mapWooProduct(p);
    barcodeCache.set(code, product);
    return product;
  } catch (error) {
    console.error('[WooCommerce] Error en searchByBarcode:', error);
    return null;
  }
}

export function searchByText(query: string, signal?: AbortSignal): Promise<Product[]> {
  if (!query.trim()) return Promise.resolve([]);
  return list({ search: query.trim(), per_page: '30' }, TTL_LIST, signal);
}

export const getAllProducts = () => list({ per_page: '100', orderby: 'date', order: 'desc' });
export const getOutOfStockProducts = () => list({ stock_status: 'outofstock', per_page: '100' });
export const getBestSellers = () => list({ per_page: '20', orderby: 'popularity', order: 'desc' });

/** Ficha completa (con descripción larga) */
export async function getProductById(id: number): Promise<Product | null> {
  try {
    const p = await wcGet('/products/' + id, {}, { ttl: TTL_LIST });
    return p ? mapWooProduct(p) : null;
  } catch { return null; }
}

/** Últimos 500 productos: 5 páginas de 100 en paralelo */
export async function getLatestProducts(): Promise<Product[]> {
  const pages = await Promise.all([1, 2, 3, 4, 5].map(page =>
    list({ per_page: '100', orderby: 'date', order: 'desc', page: String(page) })));
  return pages.flat();
}

function mapWooProduct(p: any): Product {
  const cleanDescription = p.short_description
    ? p.short_description.replace(/<[^>]*>/g, '').trim()
    : undefined;

  // Usamos price_html — es exactamente el precio que muestra el frontend
  const parsed = parsePriceHtml(p.price_html ?? '');

  // Todas las imágenes del producto
  const images: string[] = (p.images ?? []).map((img: any) => img.src).filter(Boolean);

  // Todos los atributos como pares clave-valor
  const attributes: { name: string; value: string }[] = (p.attributes ?? []).map((a: any) => ({
    name: a.name,
    value: Array.isArray(a.options) ? a.options.join(', ') : (a.option ?? ''),
  })).filter((a: any) => a.value);

  // Descripción larga limpia
  const fullDescription = p.description
    ? p.description.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim()
    : undefined;

  return {
    id: p.id,
    sku: p.sku || String(p.id),
    barcode: p.sku || String(p.id),
    name: p.name,
    price: parsed.current,
    regularPrice: parsed.regular,
    salePrice: parsed.sale,
    priceHtml: p.price_html ?? '',
    stockQuantity: typeof p.stock_quantity === 'number' ? p.stock_quantity : 0,
    stockStatus: p.stock_status ?? 'outofstock',
    category: mapCategory(p.categories),
    imageUrl: images[0],
    images,
    description: cleanDescription,
    fullDescription,
    publisher: extractAttribute(p, 'editorial') ?? extractAttribute(p, 'publisher'),
    author: extractAttribute(p, 'autor') ?? extractAttribute(p, 'author'),
    attributes,
    weight: p.weight || undefined,
    dimensions: p.dimensions?.length ? p.dimensions : undefined,
    tags: (p.tags ?? []).map((t: any) => t.name).filter(Boolean),
    categories: (p.categories ?? []).map((c: any) => c.name).filter(Boolean),
  };
}

function mapCategory(categories: any[]): Product['category'] {
  if (!categories?.length) return 'comics';
  for (const cat of categories) {
    const name = (cat.name ?? '').toLowerCase();
    const slug = (cat.slug ?? '').toLowerCase();
    if (name.includes('manga') || slug.includes('manga')) return 'manga';
    if (name.includes('juego') || slug.includes('juego')) return 'juegos';
    if (name.includes('merch') || slug.includes('merch') || name.includes('figur') || name.includes('funko')) return 'merchandising';
    if (name.includes('libro') || slug.includes('libro')) return 'libros';
  }
  return 'comics';
}

function extractAttribute(p: any, attributeName: string): string | undefined {
  if (!Array.isArray(p.attributes)) return undefined;
  const attr = p.attributes.find((a: any) => (a.name ?? '').toLowerCase() === attributeName.toLowerCase());
  return attr?.options?.[0] ?? attr?.option;
}

export interface Category {
  id: number;
  name: string;
  slug: string;
  count: number;
  parent: number;
}

export async function getCategories(): Promise<Category[]> {
  try {
    const data = await wcGet('/products/categories', { per_page: '100', orderby: 'count', order: 'desc', hide_empty: 'true', _fields: 'id,name,slug,count,parent' }, { ttl: TTL_STATIC });
    if (!Array.isArray(data)) return [];
    return data.map((c: any) => ({ id: c.id, name: c.name, slug: c.slug, count: c.count, parent: c.parent }));
  } catch (error) {
    console.error('[WooCommerce] Error en getCategories:', error);
    return [];
  }
}

export const getProductsByCategory = (categoryId: number, page: number) =>
  list({ category: String(categoryId), per_page: '100', page: String(page), orderby: 'date', order: 'desc' });
