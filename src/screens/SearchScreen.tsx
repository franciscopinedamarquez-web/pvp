import React, { useState, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, TextInput, FlatList, TouchableOpacity, ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform } from 'react-native';
import { Colors, Spacing, BorderRadius } from '../utils/theme';
import { searchByText } from '../services/productService';
import type { Product } from '../services/productService';
import ProductCard from '../components/ProductCard';
import ProductDetail from '../components/ProductDetail';

export default function SearchScreen() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const inputRef = useRef<TextInput>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();

  const abortRef = useRef<AbortController>();
  const handleQueryChange = (text: string) => {
    setQuery(text);
    clearTimeout(debounceRef.current);
    abortRef.current?.abort();
    if (!text.trim()) { setResults([]); setSearched(false); setLoading(false); return; }
    debounceRef.current = setTimeout(async () => {
      const ctrl = new AbortController(); abortRef.current = ctrl;
      setLoading(true);
      try {
        const products = await searchByText(text, ctrl.signal);
        setResults(products); setSearched(true); setLoading(false);
      } catch (e: any) { if (e?.name !== 'AbortError') setLoading(false); }
    }, 250);
  };
  const handleClear = () => { setQuery(''); setResults([]); setSearched(false); inputRef.current?.focus(); };

  if (selectedProduct) return <ProductDetail product={selectedProduct} onClose={() => setSelectedProduct(null)} />;

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.searchContainer}>
        <View style={styles.inputWrapper}>
          <Text style={styles.searchIcon}>🔍</Text>
          <TextInput ref={inputRef} style={styles.input} value={query} onChangeText={handleQueryChange} placeholder="Buscar por nombre, SKU, editorial..." placeholderTextColor={Colors.textMuted} returnKeyType="search" autoCorrect={false} autoCapitalize="none" />
          {query.length > 0 && <TouchableOpacity onPress={handleClear} style={styles.clearButton}><Text style={styles.clearText}>✕</Text></TouchableOpacity>}
        </View>
      </View>
      {loading ? (
        <View style={styles.centerState}><ActivityIndicator color={Colors.primary} size="large" /><Text style={styles.loadingText}>Buscando...</Text></View>
      ) : !searched ? (
        <View style={styles.centerState}>
          <Text style={styles.emptyIcon}>🗂</Text>
          <Text style={styles.emptyTitle}>Consulta de Productos</Text>
          <Text style={styles.emptySubtitle}>Escribe el nombre, SKU o editorial para buscar.</Text>
        </View>
      ) : results.length === 0 ? (
        <View style={styles.centerState}>
          <Text style={styles.emptyIcon}>😕</Text>
          <Text style={styles.emptyTitle}>Sin resultados</Text>
          <Text style={styles.emptySubtitle}>No se encontró ningún producto con "{query}".</Text>
        </View>
      ) : (
        <FlatList data={results} keyExtractor={item => item.id.toString()}
          renderItem={({ item }) => <ProductCard product={item} onPress={() => { Keyboard.dismiss(); setSelectedProduct(item); }} />}
          contentContainerStyle={styles.listContent} keyboardShouldPersistTaps="handled"
          ListHeaderComponent={<Text style={styles.resultCount}>{results.length} producto{results.length !== 1 ? 's' : ''} encontrado{results.length !== 1 ? 's' : ''}</Text>}
        />
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  searchContainer: { backgroundColor: Colors.surface, paddingTop: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.border },
  inputWrapper: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.surfaceElevated, borderRadius: BorderRadius.md, marginHorizontal: Spacing.md, marginBottom: Spacing.sm, paddingHorizontal: Spacing.sm, borderWidth: 1, borderColor: Colors.border },
  searchIcon: { fontSize: 16, marginRight: 6 },
  input: { flex: 1, color: Colors.textPrimary, fontSize: 15, paddingVertical: 12 },
  clearButton: { padding: 6 },
  clearText: { color: Colors.textMuted, fontSize: 14, fontWeight: '700' },
  categoryList: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm, gap: 8 },
  categoryChip: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: BorderRadius.full, backgroundColor: Colors.surfaceElevated, borderWidth: 1, borderColor: Colors.border },
  categoryChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  categoryChipText: { color: Colors.textSecondary, fontSize: 12, fontWeight: '600' },
  categoryChipTextActive: { color: Colors.textOnPrimary },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl },
  emptyIcon: { fontSize: 48, marginBottom: Spacing.md },
  emptyTitle: { color: Colors.textPrimary, fontSize: 18, fontWeight: '700', marginBottom: 8 },
  emptySubtitle: { color: Colors.textMuted, fontSize: 14, textAlign: 'center', lineHeight: 22 },
  loadingText: { color: Colors.textSecondary, marginTop: 12, fontSize: 15 },
  listContent: { paddingTop: Spacing.sm, paddingBottom: Spacing.xl },
  resultCount: { color: Colors.textMuted, fontSize: 12, paddingHorizontal: Spacing.lg, paddingBottom: 4 },
});
