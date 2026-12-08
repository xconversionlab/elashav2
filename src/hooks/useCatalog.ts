import { useEffect, useState } from 'react';
import { readAll } from '@/lib/pagination';
import { supabase } from '@/lib/supabase';
import type { Product, Collection, ProductVariant, Size, Colour, Garment } from '@/types';

export function useProducts() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void readAll((from, to) => supabase.from('products')
      .select('*, collection:collections(*), availability:product_variants(stock, size:sizes(label))')
      .eq('is_published', true).order('sort_order').order('id').range(from, to))
      .then(({ data, error }) => {
        if (!active) return;
        setProducts((data as Product[]) ?? []);
        setError(error ? 'The catalogue could not be loaded. Please try again.' : null);
        setLoading(false);
      });
    return () => { active = false; };
  }, [revision]);
  return { products, loading, error, retry: () => setRevision(n => n + 1) };
}

export function useProduct(slug: string) {
  const [product, setProduct] = useState<Product | null>(null);
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setProduct(null);
    setVariants([]);
    setError(null);
    void (async () => {
      const { data, error } = await supabase.from('products').select('*, collection:collections(*)')
        .eq('slug', slug).eq('is_published', true).maybeSingle();
      if (!active) return;
      if (error) setError('Unable to load this piece. Please try again.');
      if (data) {
        const result = await supabase.from('product_variants').select('*, size:sizes(*), colour:colours(*)')
          .eq('product_id', data.id).order('created_at');
        if (!active) return;
        if (result.error) setError('Unable to load size and stock information. Please try again.');
        else {
          setProduct(data as Product);
          setVariants(((result.data as ProductVariant[]) ?? []).filter(variant => variant.size?.label !== 'XS'));
        }
      }
      setLoading(false);
    })();
    return () => { active = false; };
  }, [slug]);
  return { product, variants, loading: loading || (!!product && product.slug !== slug), error };
}

export function useCollections() {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    supabase
      .from('collections')
      .select('*')
      .eq('is_published', true)
      .order('sort_order')
      .then(({ data }) => {
        setCollections((data as Collection[]) ?? []);
        setLoading(false);
      });
  }, []);
  return { collections, loading };
}

export function useCollectionProducts(collectionSlug: string) {
  const [products, setProducts] = useState<Product[]>([]);
  const [collection, setCollection] = useState<Collection | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    supabase
      .from('collections')
      .select('*')
      .eq('slug', collectionSlug)
      .eq('is_published', true)
      .maybeSingle()
      .then(({ data }) => {
        setCollection((data as Collection) ?? null);
        if (data) {
          supabase
            .from('products')
            .select('*, collection:collections(*)')
            .eq('collection_id', (data as Collection).id)
            .eq('is_published', true)
            .order('sort_order')
            .then(({ data: pData }) => {
              setProducts((pData as Product[]) ?? []);
              setLoading(false);
            });
        } else {
          setLoading(false);
        }
      });
  }, [collectionSlug]);
  return { products, collection, loading };
}

export function useGarments() {
  const [garments, setGarments] = useState<Garment[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    supabase
      .from('garments')
      .select('*')
      .eq('is_active', true)
      .order('sort_order')
      .then(({ data }) => {
        setGarments((data as Garment[]) ?? []);
        setLoading(false);
      });
  }, []);
  return { garments, loading };
}

export function useSizesAndColours() {
  const [sizes, setSizes] = useState<Size[]>([]);
  const [colours, setColours] = useState<Colour[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    Promise.all([
      supabase.from('sizes').select('*').neq('label', 'XS').order('sort_order'),
      supabase.from('colours').select('*').order('sort_order'),
    ]).then(([sRes, cRes]) => {
      setSizes(((sRes.data as Size[]) ?? []).filter(size => size.label !== 'XS'));
      setColours((cRes.data as Colour[]) ?? []);
      setLoading(false);
    });
  }, []);
  return { sizes, colours, loading };
}
