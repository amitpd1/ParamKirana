import { notFound } from 'next/navigation';
import { StorefrontClient } from '@/components/storefront/StorefrontClient';
import {
  getCachedStorefrontCatalog,
  getCachedStorefrontProfile,
} from '@/lib/storefront-data';

interface StoreHomePageProps {
  params: Promise<{ store: string }>;
}

export default async function StoreHomePage({ params }: StoreHomePageProps) {
  const { store: slug } = await params;
  const [profile, initialCatalog] = await Promise.all([
    getCachedStorefrontProfile(slug),
    getCachedStorefrontCatalog(slug),
  ]);

  if (!profile) {
    notFound();
  }

  return <StorefrontClient profile={profile} initialCatalog={initialCatalog} />;
}
