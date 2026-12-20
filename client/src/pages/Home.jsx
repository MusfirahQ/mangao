import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CATEGORIES } from '../lib/data.js';
import { rs, fmtDate } from '../lib/format.js';
import { useCatalog } from '../context/CatalogContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import ModeToggle from '../components/ModeToggle.jsx';
import DeliveryArt from '../components/DeliveryArt.jsx';
import { useOrders } from '../context/OrdersContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { useUI } from '../context/UIContext.jsx';
import Mangi from '../components/Mangi.jsx';
import StoreCard from '../components/StoreCard.jsx';
import { ProductCard } from '../components/ProductParts.jsx';
import { VendorLogo, Loading, EmptyState } from '../components/Common.jsx';
import useTitle from '../lib/useTitle.js';
import { reorderInto } from '../lib/reorder.js';
import { itemsSummary } from '../components/OrderBits.jsx';

const sortV = (a, b) => Number(b.isOpen) - Number(a.isOpen) || Number(b.featured) - Number(a.featured) || b.rating - a.rating;

export default function Home() {
  useTitle('Mangao — Order it. Get it.');
  const navigate = useNavigate();
  const { stores, products, status, reload, vendorById, productById } = useCatalog();
  const cart = useCart();
  const { orders } = useOrders();
  const { settings } = useSettings();
  const { toast, openCart } = useUI();
  const [q, setQ] = useState('');
  const [popCat, setPopCat] = useState('all');

  const past = orders.filter((o) => ['delivered', 'collected'].includes(o.status)).slice(0, 4);
  const popular = products.filter((p) => p.featured && p.available && (popCat === 'all' || p.category === popCat)).slice(0, 8);

  return (
    <section aria-labelledby="homeTitle">
      <div className="container-xl">
        <div className="hero">
          <ModeToggle />
          <h1 id="homeTitle" className="hero-title">Order it. <span>Get it.</span></h1>
          <p className="hero-sub">Food, groceries and everyday essentials from across Lahore.</p>
          <DeliveryArt />
          <form className="hero-search" role="search" onSubmit={(e) => { e.preventDefault(); navigate(`/browse?q=${encodeURIComponent(q)}`); }}>
            <label htmlFor="heroSearch" className="visually-hidden">What do you need today?</label>
            <i className="bi bi-search" aria-hidden="true" />
            <input type="search" id="heroSearch" placeholder="Search food and shops" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
            <button type="submit" className="btn btn-dark" aria-label="Search"><span>Search</span><i className="bi bi-arrow-right" aria-hidden="true" /></button>
          </form>
        </div>
        {status === 'loading' && <Loading text="Loading restaurants and shops…" />}
        {status === 'error' && (
          <EmptyState mood="sad" title="Could not load the stores" text="Check your connection and try again.">
            <button type="button" className="btn btn-mango" onClick={reload}>Try again</button>
          </EmptyState>
        )}
        {status === 'ready' && (
          <>
            <section className="home-block" aria-labelledby="catTitle">
              <div className="block-head"><h2 id="catTitle">Shop by category</h2><Link to="/map" className="see-all"><i className="bi bi-map me-2" aria-hidden="true" />View map</Link></div>
              <div className="category-tiles">
                {CATEGORIES.map((c) => (
                  <Link key={c.value} className="cat-tile" data-cat={c.value} to={`/browse?cat=${c.value}`}>
                    <img className="cat-art" src={`/categories/${c.value}.svg`} width="240" height="180" alt="" />
                    <h3>{c.value === 'essentials' ? 'Essentials' : c.label}</h3>
                    <span className="cat-count">{products.filter((p) => p.category === c.value).length} items</span>
                    <i className="bi bi-arrow-right cat-arrow" aria-hidden="true" />
                  </Link>
                ))}
              </div>
            </section>

            {past.length > 0 && (
              <section className="home-block" aria-labelledby="orderAgainTitle">
                <div className="block-head"><h2 id="orderAgainTitle">Order again</h2><Link to="/orders" className="see-all">All orders</Link></div>
                <div className="h-scroll">
                  {past.map((o) => (
                    <article className="order-card mb-0" key={o.id}>
                      <div className="order-vendors">
                        <span className="logo-stack">{vendorById(o.storeId) && <VendorLogo vendor={vendorById(o.storeId)} />}</span>
                        <div><p className="order-title">{o.storeName}</p><span className="order-meta">{fmtDate(o.createdAt)}</span></div>
                      </div>
                      <p className="order-items">{itemsSummary(o)}</p>
                      <div className="order-actions">
                        <span className="order-total">{rs(o.total)}</span>
                        <button type="button" className="btn btn-sm btn-dark" onClick={() => reorderInto(o, { cart, productById, vendorById, toast, openCart })}>
                          <i className="bi bi-arrow-repeat" aria-hidden="true" />Reorder
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            <section className="home-block" aria-labelledby="nearRestTitle">
              <div className="block-head"><h2 id="nearRestTitle">Restaurants near you</h2><Link to="/restaurants" className="see-all">See all</Link></div>
              <div className="h-scroll">{stores.filter((v) => v.type === 'restaurant').sort(sortV).slice(0, 8).map((v) => <StoreCard key={v.id} vendor={v} />)}</div>
            </section>

            <section className="home-block" aria-labelledby="nearShopTitle">
              <div className="block-head"><h2 id="nearShopTitle">Shops and supermarkets</h2><Link to="/shops" className="see-all">See all</Link></div>
              <div className="h-scroll">{stores.filter((v) => v.type === 'shop').sort(sortV).slice(0, 8).map((v) => <StoreCard key={v.id} vendor={v} />)}</div>
            </section>

            {settings.notifPromo && (
              <section className="promo-banner" aria-labelledby="promoTitle">
                <div className="promo-mangi" aria-hidden="true"><Mangi mood="wave" /></div>
                <div className="promo-copy">
                  <h2 id="promoTitle">Got a promo code?</h2>
                  <p>Apply it in your basket or at checkout.</p>
                </div>
                <button type="button" className="btn btn-dark promo-copy-btn" onClick={openCart}><i className="bi bi-basket me-1" aria-hidden="true" />Open basket</button>
              </section>
            )}

            <section className="home-block" aria-labelledby="popularTitle">
              <div className="block-head"><h2 id="popularTitle">Popular right now</h2><Link to="/browse" className="see-all">Browse everything</Link></div>
              <div className="chip-row category-filters" role="group" aria-label="Filter popular items by category">
                {[{ value: 'all', label: 'All' }, ...CATEGORIES].map((c) => (
                  <button key={c.value} type="button" className="chip" aria-pressed={popCat === c.value} onClick={() => setPopCat(c.value)}>{c.value === 'essentials' ? 'Essentials' : c.label}</button>
                ))}
              </div>
              <div className="product-grid">{popular.map((p) => <ProductCard key={p.id} product={p} />)}</div>
            </section>
          </>
        )}

        <section className="value-strip" aria-label="Why Mangao">
          <div className="value-item"><i className="bi bi-receipt-cutoff" aria-hidden="true" /><div><h3>Every rupee itemised</h3><p>Subtotal, delivery fee, tip and discounts shown separately before you pay.</p></div></div>
          <div className="value-item"><i className="bi bi-basket3" aria-hidden="true" /><div><h3>One basket, many places</h3><p>Add a burger from one place and milk from a shop to the same checkout.</p></div></div>
          <div className="value-item"><i className="bi bi-geo-alt" aria-hidden="true" /><div><h3>Live rider tracking</h3><p>Watch your rider move on a real map once your order is on the way.</p></div></div>
        </section>
      </div>
    </section>
  );
}
