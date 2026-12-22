import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, Text, StyleSheet, TextInput, FlatList, TouchableOpacity, ActivityIndicator, RefreshControl, ScrollView, Image, SafeAreaView } from 'react-native';
import { Colors, Spacing, BorderRadius } from '../utils/theme';
import { getOrders, getOrderById, statusInfo, STATUS_FILTERS, formatMoney, formatDate } from '../services/orderService';
import type { Order } from '../services/orderService';

const PAGE = 20;

function StatusBadge({ status }: { status: string }) {
  const s = statusInfo(status);
  return <View style={[styles.badge, { backgroundColor: s.bg }]}><Text style={[styles.badgeText, { color: s.color }]}>{s.label.toUpperCase()}</Text></View>;
}

const OrderRow = React.memo(function OrderRow({ order, onPress }: { order: Order; onPress: (o: Order) => void }) {
  return (
    <TouchableOpacity style={styles.card} onPress={() => onPress(order)} activeOpacity={0.8}>
      <View style={styles.cardTop}>
        <Text style={styles.orderNum}>#{order.number}</Text>
        <StatusBadge status={order.status} />
      </View>
      <Text style={styles.customer} numberOfLines={1}>{order.customer}</Text>
      <View style={styles.cardBottom}>
        <Text style={styles.meta}>{formatDate(order.date)} · {order.itemCount} art.</Text>
        <Text style={styles.total}>{formatMoney(order.total, order.currency)}</Text>
      </View>
    </TouchableOpacity>
  );
});

function OrderDetail({ initial, onClose }: { initial: Order; onClose: () => void }) {
  const [order, setOrder] = useState<Order>(initial);
  useEffect(() => { getOrderById(initial.id).then(o => o && setOrder(o)).catch(() => {}); }, [initial.id]);
  const s = statusInfo(order.status);
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.detailHeader}>
        <TouchableOpacity onPress={onClose} style={styles.backBtn}><Text style={styles.backText}>← Volver</Text></TouchableOpacity>
        <Text style={styles.detailTitle}>Pedido #{order.number}</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: Spacing.md, paddingBottom: Spacing.xl }}>
        <View style={[styles.statusBox, { backgroundColor: s.bg }]}>
          <Text style={[styles.statusBig, { color: s.color }]}>{s.label}</Text>
          <Text style={styles.meta}>{formatDate(order.date)}</Text>
        </View>

        <Text style={styles.sectionTitle}>Artículos</Text>
        <View style={styles.box}>
          {order.items.map(i => (
            <View key={i.id} style={styles.itemRow}>
              {i.imageUrl ? <Image source={{ uri: i.imageUrl }} style={styles.itemImg} /> : <View style={[styles.itemImg, { backgroundColor: Colors.surfaceElevated }]} />}
              <View style={{ flex: 1 }}>
                <Text style={styles.itemName} numberOfLines={2}>{i.name}</Text>
                {!!i.sku && <Text style={styles.meta}>SKU {i.sku}</Text>}
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.itemQty}>x{i.quantity}</Text>
                <Text style={styles.itemTotal}>{formatMoney(i.total, order.currency)}</Text>
              </View>
            </View>
          ))}
          {!!order.shippingTotal && Number(order.shippingTotal) > 0 && (
            <View style={styles.sumRow}><Text style={styles.sumLabel}>Envío{order.shippingMethod ? ` (${order.shippingMethod})` : ''}</Text><Text style={styles.sumVal}>{formatMoney(order.shippingTotal, order.currency)}</Text></View>
          )}
          {!!order.discountTotal && Number(order.discountTotal) > 0 && (
            <View style={styles.sumRow}><Text style={styles.sumLabel}>Descuento</Text><Text style={styles.sumVal}>-{formatMoney(order.discountTotal, order.currency)}</Text></View>
          )}
          <View style={[styles.sumRow, { borderTopWidth: 1, borderTopColor: Colors.border, marginTop: 6, paddingTop: 8 }]}>
            <Text style={styles.sumTotalLabel}>Total</Text><Text style={styles.sumTotal}>{formatMoney(order.total, order.currency)}</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Cliente</Text>
        <View style={styles.box}>
          <Text style={styles.itemName}>{order.customer}</Text>
          {!!order.phone && <Text style={styles.detailLine}>📞 {order.phone}</Text>}
          {!!order.email && <Text style={styles.detailLine}>✉️ {order.email}</Text>}
          {!!order.address && <Text style={styles.detailLine}>📍 {order.address}</Text>}
        </View>

        <Text style={styles.sectionTitle}>Pago y envío</Text>
        <View style={styles.box}>
          <Text style={styles.detailLine}>Pago: {order.paymentMethod ?? '—'}</Text>
          <Text style={styles.detailLine}>Envío: {order.shippingMethod ?? '—'}</Text>
        </View>

        {!!order.customerNote && (<>
          <Text style={styles.sectionTitle}>Nota del cliente</Text>
          <View style={styles.box}><Text style={styles.detailLine}>{order.customerNote}</Text></View>
        </>)}
      </ScrollView>
    </SafeAreaView>
  );
}

export default function OrdersScreen() {
  const [status, setStatus] = useState('any');
  const [query, setQuery] = useState('');
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<Order | null>(null);
  const pageRef = useRef(1);
  const abortRef = useRef<AbortController>();
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();

  const load = useCallback(async (st: string, q: string, fresh = false) => {
    abortRef.current?.abort();
    const ctrl = new AbortController(); abortRef.current = ctrl;
    pageRef.current = 1;
    if (!fresh) setLoading(true);
    setError(false);
    try {
      const data = await getOrders({ status: st, search: q, page: 1, perPage: PAGE, signal: ctrl.signal });
      setOrders(data); setHasMore(data.length === PAGE);
    } catch (e: any) {
      if (e?.name !== 'AbortError') { setError(true); setOrders([]); }
    } finally { if (!ctrl.signal.aborted) { setLoading(false); setRefreshing(false); } }
  }, []);

  useEffect(() => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => load(status, query), query ? 250 : 0);
    return () => clearTimeout(debounceRef.current);
  }, [status, query, load]);

  const loadMore = async () => {
    if (loadingMore || loading || !hasMore) return;
    setLoadingMore(true);
    try {
      const next = pageRef.current + 1;
      const data = await getOrders({ status, search: query, page: next, perPage: PAGE });
      pageRef.current = next;
      setOrders(prev => [...prev, ...data]); setHasMore(data.length === PAGE);
    } catch { /* ignore */ } finally { setLoadingMore(false); }
  };

  if (selected) return <OrderDetail initial={selected} onClose={() => setSelected(null)} />;

  return (
    <View style={styles.container}>
      <View style={styles.top}>
        <View style={styles.inputWrapper}>
          <Text style={{ fontSize: 16, marginRight: 6 }}>🔍</Text>
          <TextInput style={styles.input} value={query} onChangeText={setQuery} placeholder="Nº de pedido o nombre del cliente" placeholderTextColor={Colors.textMuted} autoCorrect={false} autoCapitalize="none" />
          {query.length > 0 && <TouchableOpacity onPress={() => setQuery('')}><Text style={styles.clear}>✕</Text></TouchableOpacity>}
        </View>
        <FlatList horizontal data={STATUS_FILTERS} keyExtractor={i => i.key} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm, gap: 8 }}
          renderItem={({ item }) => (
            <TouchableOpacity style={[styles.chip, status === item.key && styles.chipActive]} onPress={() => setStatus(item.key)}>
              <Text style={[styles.chipText, status === item.key && styles.chipTextActive]}>{item.label}</Text>
            </TouchableOpacity>
          )} />
      </View>
      {loading ? (
        <View style={styles.center}><ActivityIndicator color={Colors.primary} size="large" /></View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.emptyTitle}>No se pudieron cargar los pedidos</Text>
          <Text style={styles.emptySub}>Comprueba la conexión y que la clave de la API tenga permiso de lectura de pedidos.</Text>
          <TouchableOpacity style={styles.retry} onPress={() => load(status, query)}><Text style={styles.retryText}>Reintentar</Text></TouchableOpacity>
        </View>
      ) : (
        <FlatList data={orders} keyExtractor={o => String(o.id)} renderItem={({ item }) => <OrderRow order={item} onPress={setSelected} />}
          contentContainerStyle={{ paddingVertical: Spacing.sm, paddingBottom: Spacing.xl }}
          initialNumToRender={10} windowSize={7} removeClippedSubviews
          onEndReached={loadMore} onEndReachedThreshold={0.6}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(status, query, true); }} tintColor={Colors.primary} />}
          ListEmptyComponent={<View style={styles.center}><Text style={styles.emptyTitle}>Sin pedidos</Text></View>}
          ListFooterComponent={loadingMore ? <ActivityIndicator color={Colors.primary} style={{ margin: 16 }} /> : null} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  top: { backgroundColor: Colors.surface, paddingTop: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.border },
  inputWrapper: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.surfaceElevated, borderRadius: BorderRadius.md, marginHorizontal: Spacing.md, marginBottom: Spacing.sm, paddingHorizontal: Spacing.sm, borderWidth: 1, borderColor: Colors.border },
  input: { flex: 1, color: Colors.textPrimary, fontSize: 15, paddingVertical: 12 },
  clear: { color: Colors.textMuted, fontSize: 14, fontWeight: '700', padding: 6 },
  chip: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: BorderRadius.full, backgroundColor: Colors.surfaceElevated, borderWidth: 1, borderColor: Colors.border },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { color: Colors.textSecondary, fontSize: 12, fontWeight: '600' },
  chipTextActive: { color: Colors.textOnPrimary },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl },
  emptyTitle: { color: Colors.textPrimary, fontSize: 16, fontWeight: '700', textAlign: 'center', marginBottom: 6 },
  emptySub: { color: Colors.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 20 },
  retry: { marginTop: 16, backgroundColor: Colors.primary, paddingHorizontal: 24, paddingVertical: 10, borderRadius: BorderRadius.md },
  retryText: { color: Colors.textOnPrimary, fontWeight: '700' },
  card: { backgroundColor: Colors.card, marginHorizontal: Spacing.md, marginVertical: 5, padding: Spacing.md, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.border },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  orderNum: { color: Colors.textPrimary, fontSize: 17, fontWeight: '800' },
  customer: { color: Colors.textSecondary, fontSize: 14, marginTop: 4 },
  cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  meta: { color: Colors.textMuted, fontSize: 12 },
  total: { color: Colors.textPrimary, fontSize: 16, fontWeight: '800' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: BorderRadius.full },
  badgeText: { fontSize: 10, fontWeight: '800' },
  detailHeader: { flexDirection: 'row', alignItems: 'center', padding: Spacing.md, backgroundColor: Colors.surface, borderBottomWidth: 1, borderBottomColor: Colors.border },
  backBtn: { paddingRight: 16 },
  backText: { color: Colors.primary, fontWeight: '700', fontSize: 15 },
  detailTitle: { color: Colors.textPrimary, fontWeight: '800', fontSize: 17 },
  statusBox: { padding: Spacing.md, borderRadius: BorderRadius.md, alignItems: 'center', marginBottom: Spacing.sm },
  statusBig: { fontSize: 20, fontWeight: '800' },
  sectionTitle: { color: Colors.textMuted, fontSize: 12, fontWeight: '800', textTransform: 'uppercase', marginTop: Spacing.md, marginBottom: 6 },
  box: { backgroundColor: Colors.card, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.border, padding: Spacing.md },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  itemImg: { width: 44, height: 56, borderRadius: 4 },
  itemName: { color: Colors.textPrimary, fontSize: 14, fontWeight: '600' },
  itemQty: { color: Colors.textSecondary, fontSize: 13, fontWeight: '700' },
  itemTotal: { color: Colors.textPrimary, fontSize: 13 },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  sumLabel: { color: Colors.textSecondary, fontSize: 13 },
  sumVal: { color: Colors.textSecondary, fontSize: 13 },
  sumTotalLabel: { color: Colors.textPrimary, fontSize: 15, fontWeight: '800' },
  sumTotal: { color: Colors.textPrimary, fontSize: 17, fontWeight: '800' },
  detailLine: { color: Colors.textSecondary, fontSize: 14, marginTop: 4, lineHeight: 20 },
});
