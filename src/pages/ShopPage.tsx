import { getRecentProducts } from '@/lib/recentProducts';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { matchesProduct } from '@/lib/commerce';
import { useProducts } from '@/hooks/useCatalog';
import { ProductCard } from '@/components/product/ProductCard';
import { Select } from '@/components/ui/Input';
import { EmptyState } from '@/components/ui/EmptyState';
import { Package } from 'lucide-react';
import { Reveal } from '@/components/motion/Reveal';
import { cn, isTShirtProduct } from '@/lib/utils';

export function ShopPage() {
  const { products, loading, error, retry } = useProducts();
  const [recentIds] = useState(getRecentProducts);
  const recent = recentIds.flatMap(id => products.filter(product => product.id === id)).slice(0, 4);
  const [params, setParams] = useSearchParams();
  const sort = params.get('sort') || 'featured';
  const collection = params.get('collection') || 'all';
  const category = params.get('category') || 'tees';
  const query = params.get('q') || '';
  const size = params.get('size') || 'all';
  const inStock = params.get('available') === '1';
  const budget = params.get('budget') || 'all';
  function filter(key: string, value: string) {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      if (!value || (value === 'all' && key !== 'category')) next.delete(key);
      else next.set(key, value);
      return next;
    }, { replace: true });
  }
  const sizes = useMemo(() => Array.from(new Set(products.flatMap(product => (product.availability ?? []).map(variant => variant.size?.label).filter((label): label is string => !!label && label !== 'XS')))), [products]);

  const collections = useMemo(() => {
    const set = new Map<string, string>();
    products.forEach(p => {
      if (p.collection) set.set(p.collection.slug, p.collection.name);
    });
    return Array.from(set.entries());
  }, [products]);

  const filtered = useMemo(() => {
    let result = products.filter(product => matchesProduct(product, query)
      && (budget === 'all' || product.price <= Number(budget))
      && (!(inStock || size !== 'all') || product.availability?.some(v => v.stock > 0 && v.size?.label !== 'XS' && (size === 'all' || v.size?.label === size))));
    if (category === 'tees') result = result.filter(isTShirtProduct);
    if (collection !== 'all') {
      result = result.filter(p => p.collection?.slug === collection);
    }
    switch (sort) {
      case 'price-low':
        result.sort((a, b) => a.price - b.price);
        break;
      case 'price-high':
        result.sort((a, b) => b.price - a.price);
        break;
      case 'newest':
        result.sort((a, b) => b.created_at.localeCompare(a.created_at));
        break;
      case 'name':
        result.sort((a, b) => a.name.localeCompare(b.name));
        break;
      default:
        result.sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0));
    }
    return result;
  }, [products, sort, collection, category, query, size, inStock, budget]);

  return (
    <div className="bg-dark min-h-screen text-bone">
      <header className="border-b border-charcoal-border/80 bg-charcoal/40">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-16 sm:px-6 lg:flex-row lg:items-end lg:justify-between lg:px-8 lg:py-20">
          <div>
            <Reveal>
              <span className="text-[11px] font-semibold uppercase tracking-[0.35em] text-crimson-light">
                The ELASHA Collection
              </span>
            </Reveal>
            <Reveal delay={100}>
              <h1 className="mt-4 font-display text-5xl font-bold tracking-tight text-bone sm:text-6xl lg:text-7xl">
                T-Shirts & Essentials
              </h1>
            </Reveal>
          </div>
          <Reveal delay={200}>
            <p className="max-w-xs text-xs leading-relaxed text-bone-muted">
              Graphic tees, oversized fits and everyday essentials. Original Elasha artwork, considered details. {loading ? 'Loading collection…' : `${filtered.length} pieces available.`}
            </p>
          </Reveal>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-4 flex flex-wrap items-center gap-3 border-b border-charcoal-border pb-4">
          <input aria-label="Search catalogue" placeholder="Search pieces, artwork or collection" value={query} onChange={e => filter('q', e.target.value)} className="min-w-0 flex-1 border border-charcoal-border bg-charcoal px-4 py-3 text-sm" />
          <Select aria-label="Size in stock" value={size} onChange={e => filter('size', e.target.value)}><option value="all">Any size</option>{sizes.map(label => <option key={label}>{label}</option>)}</Select>
          <Select aria-label="Maximum price" value={budget} onChange={e => filter('budget', e.target.value)}><option value="all">Any price</option><option value="999">Up to ₹999</option><option value="1499">Up to ₹1,499</option><option value="2499">Up to ₹2,499</option></Select>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={inStock} onChange={e => filter('available', e.target.checked ? '1' : '')} /> In stock only</label>
          <button className="text-xs underline" onClick={() => setParams({})}>Reset filters</button>
        </div>
        <div className="mb-10 lg:sticky lg:top-16 lg:z-30 flex flex-wrap items-center justify-between gap-4 border-b border-charcoal-border/80 bg-dark/95 py-4 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-4 w-full sm:w-auto">
            <div className="w-full sm:w-48">
              <Select aria-label="Product category" value={category} onChange={e => filter('category', e.target.value)} className="bg-charcoal text-bone border-charcoal-border">
                <option value="tees">T-Shirts First</option>
                <option value="all">All Pieces</option>
              </Select>
            </div>
            <div className="w-full sm:w-56">
              <Select aria-label="Collection" value={collection} onChange={e => filter('collection', e.target.value)} className="bg-charcoal text-bone border-charcoal-border">
                <option value="all">All Collections</option>
                {collections.map(([slug, name]) => (
                  <option key={slug} value={slug}>
                    {name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="w-full sm:w-56">
              <Select aria-label="Sort products" value={sort} onChange={e => filter('sort', e.target.value)} className="bg-charcoal text-bone border-charcoal-border">
                <option value="featured">Featured / Limited</option>
                <option value="price-low">Price: Low to High</option>
                <option value="price-high">Price: High to Low</option>
                <option value="name">Name A–Z</option>
                <option value="newest">Newest arrivals</option>
              </Select>
            </div>
          </div>
          <div className="text-xs font-mono text-bone-muted hidden md:block">
            SHOWING <span className="text-crimson-light font-bold">{filtered.length}</span> PIECES
          </div>
        </div>

        {error ? <div role="alert" className="border border-charcoal-border p-6 text-sm">{error} <button className="underline" onClick={retry}>Retry</button></div> : loading ? (
          <div className="grid grid-cols-2 gap-x-6 gap-y-14 md:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="space-y-4">
                <div className="skeleton aspect-[4/5] w-full" />
                <div className="skeleton h-3 w-2/3" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={<Package className="h-12 w-12" />} title="No products found" description="Try adjusting your filters." />
        ) : (
          <div className="grid grid-cols-2 gap-x-6 gap-y-14 md:grid-cols-3 lg:grid-cols-4">
            {filtered.map((product, i) => (
              <Reveal key={product.id} delay={(i % 4) * 80} className={cn(i % 4 === 1 && 'lg:mt-10', i % 4 === 3 && 'lg:mt-6')}>
                <ProductCard product={product} />
              </Reveal>
            ))}
          </div>
        )}
        {!loading && !error && recent.length > 0 && <section className="mt-16 border-t border-charcoal-border pt-8">
          <h2 className="font-display text-3xl">Recently viewed</h2>
          <p className="mt-2 text-sm text-bone-muted">Pick up where you left off.</p>
          <div className="mt-5 grid grid-cols-2 gap-4 md:grid-cols-4">{recent.map(product => <ProductCard key={product.id} product={product} />)}</div>
        </section>}
      </div>
    </div>
  );
}
