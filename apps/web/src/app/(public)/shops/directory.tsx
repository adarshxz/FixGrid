'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  MapPin,
  Search,
  ArrowRight,
  ArrowLeft,
  BadgeCheck,
  Star,
  Laptop,
  Smartphone,
  Phone,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { api, paged, local } from '@/lib/api';
import { Button } from '@/components/ui/button';
import type { Shop } from '@fixgrid/shared';
type Catalog = { devices: { type: string }[]; repairs: { id: string; name: string }[] };
type Review = { id: string; rating: number; comment: string; createdAt: string };
function Pager({
  page,
  total,
  change,
}: {
  page: number;
  total: number;
  change: (page: number) => void;
}) {
  if (total <= 20) return null;
  return (
    <div className="fg-pages">
      <Button disabled={page === 1} onClick={() => change(page - 1)} variant="outline">
        <ChevronLeft size={16} /> Previous
      </Button>{' '}
      {page} of {Math.ceil(total / 20)}{' '}
      <Button disabled={page * 20 >= total} onClick={() => change(page + 1)} variant="outline">
        Next <ChevronRight size={16} />
      </Button>
    </div>
  );
}
function ShopInfo({ shop }: { shop: Shop }) {
  return (
    <div className="fg-shop-info">
      <span>
        <BadgeCheck size={17} />
        {shop.status === 'APPROVED' ? 'Verified repair shop' : shop.status}
      </span>
      <h2>{shop.name}</h2>
      <div>
        <p>
          <MapPin size={16} />
          {shop.location}
        </p>
        <div className="fg-rating">
          <Star size={15} />
          {shop.rating
            ? shop.rating.toFixed(1) +
              ' (' +
              shop.reviewCount +
              ' verified ' +
              (shop.reviewCount === 1 ? 'review' : 'reviews') +
              ')'
            : 'No reviews yet'}
        </div>
      </div>
    </div>
  );
}
function Categories({ shop }: { shop: Shop }) {
  return (
    <div className="fg-chips">
      {shop.deviceTypes.map((v) => (
        <b key={v}>
          {v === 'LAPTOP' ? (
            <>
              <Laptop size={16} /> Laptops
            </>
          ) : (
            <>
              <Smartphone size={16} /> Smartphones
            </>
          )}
        </b>
      ))}
      {shop.categories.map((c) => (
        <span key={c.id}>{c.name}</span>
      ))}
    </div>
  );
}
function Loading() {
  return (
    <div role="status" className="animate-pulse rounded-2xl bg-[var(--surface)] h-56 p-6">
      Loading…
    </div>
  );
}
function Demo() {
  return local ? (
    <p>Local demonstration · Shop details, ratings and prices in the seed data are fictional.</p>
  ) : null;
}
export function Directory({ type }: { type: string }) {
  const [filter, apply] = useState(type ? 'type=' + type : ''),
    [page, change] = useState(1);
  const catalog = useQuery({ queryKey: ['catalog'], queryFn: () => api<Catalog>('/categories') });
  const shops = useQuery({
    queryKey: ['shops', filter, page],
    queryFn: () => paged<Shop>('/shops?' + filter, page),
  });
  return (
    <section className="fg-wrap fg-directory">
      <h1 className="fg-heading">Find a verified repair shop</h1>
      <form
        className="fg-filters"
        id="filters"
        key={filter}
        onSubmit={(e) => {
          e.preventDefault();
          const query = new URLSearchParams();
          new FormData(e.currentTarget).forEach((value, key) => {
            if (String(value).trim()) query.set(key, String(value).trim());
          });
          change(1);
          apply(query.toString());
        }}
      >
        <label>
          Shop name
          <input
            name="q"
            maxLength={150}
            defaultValue={new URLSearchParams(filter).get('q') ?? ''}
            placeholder="Search shops"
          />
        </label>
        <label>
          Location
          <input
            name="location"
            maxLength={150}
            defaultValue={new URLSearchParams(filter).get('location') ?? ''}
            placeholder="City or area"
          />
        </label>
        <label>
          Device
          <select name="type" defaultValue={new URLSearchParams(filter).get('type') ?? ''}>
            <option value="">All devices</option>
            {catalog.data?.devices.map((c) => (
              <option key={c.type} value={c.type}>
                {c.type === 'LAPTOP' ? 'Laptop' : 'Smartphone'}
              </option>
            ))}
          </select>
        </label>
        <label>
          Service
          <select
            name="categoryId"
            defaultValue={new URLSearchParams(filter).get('categoryId') ?? ''}
          >
            <option value="">All services</option>
            {catalog.data?.repairs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit">
          <Search size={17} /> Search
        </Button>
      </form>
      {shops.isPending ? (
        <Loading />
      ) : shops.error ? (
        <p role="alert">Could not load shops. {shops.error.message}</p>
      ) : (
        <>
          {(filter || shops.data.total > 0) && (
            <div className="fg-result">
              {shops.data.total} {shops.data.total === 1 ? 'shop' : 'shops'} found
              <button
                onClick={() => {
                  apply('');
                  change(1);
                  (document.getElementById('filters') as HTMLFormElement).reset();
                }}
              >
                Clear filters
              </button>
            </div>
          )}
          <div className="fg-shop-grid">
            {shops.data.data.map((shop) => (
              <Link className="fg-shop-card" key={shop.id} href={'/shops/' + shop.id}>
                <ShopInfo shop={shop} />
                <p>{shop.description}</p>
                <Categories shop={shop} />
                <span>
                  View shop <ArrowRight size={16} />
                </span>
              </Link>
            ))}
          </div>
          {!shops.data.total &&
            (filter ? (
              <p>No verified shops match these filters. Try a different area or service.</p>
            ) : (
              <p>
                No shops have been verified yet.{' '}
                <Link className="fg-text-link" href="/signup?role=technician">
                  Register your repair shop
                </Link>
              </p>
            ))}
          <Pager page={page} change={change} total={shops.data.total} />
        </>
      )}
      <Demo />
    </section>
  );
}
export function Details({ id }: { id: string }) {
  const [page, change] = useState(1);
  const { data: shop, error } = useQuery({
    queryKey: ['shop', id],
    queryFn: () => api<Shop>('/shops/' + id),
  });
  const reviews = useQuery({
    queryKey: ['reviews', id, page],
    queryFn: () => paged<Review>('/shops/' + id + '/reviews', page),
  });
  return (
    <section className="fg-wrap fg-directory">
      <Link href="/shops" className="fg-back">
        <ArrowLeft size={16} /> Back to directory
      </Link>
      {error ? (
        <p role="alert">{error.message}</p>
      ) : !shop ? (
        <Loading />
      ) : (
        <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr]">
          <div className="fg-shop-card">
            <ShopInfo shop={shop} />
            <p>{shop.description}</p>
            <Categories shop={shop} />
            <p className="flex gap-2 items-center">
              <MapPin size={16} />
              {shop.address}, {shop.location}
            </p>
            <p className="flex gap-2 items-center">
              <Phone size={16} />
              {shop.phone}
            </p>
            {shop.status === 'APPROVED' && (
              <Button asChild className="mt-4">
                <Link href={'/dashboard/requests/new?shopId=' + shop.id}>
                  Request an estimate <ArrowRight size={16} />
                </Link>
              </Button>
            )}
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight mb-4">Verified reviews</h1>
            {reviews.error ? (
              <p role="alert">{reviews.error.message}</p>
            ) : reviews.isPending ? (
              <Loading />
            ) : reviews.data.total === 0 ? (
              <p>No reviews from completed repairs yet.</p>
            ) : (
              <>
                {reviews.data.data.map((r) => (
                  <article key={r.id} className="border-t border-[var(--border)] py-4 break-words">
                    <div className="fg-rating mb-2">
                      <Star size={14} />
                      {r.rating} / 5 · {new Date(r.createdAt).toLocaleDateString('en-IN')}
                    </div>
                    <p>{r.comment}</p>
                  </article>
                ))}
                <Pager page={page} total={reviews.data.total} change={change} />
              </>
            )}
          </div>
        </div>
      )}
      <Demo />
    </section>
  );
}
