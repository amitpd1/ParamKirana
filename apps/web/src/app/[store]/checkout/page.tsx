import { notFound } from 'next/navigation';
import { CheckoutClient } from '@/components/checkout/CheckoutClient';
import { getCachedStorefrontProfile } from '@/lib/storefront-data';

interface StoreCheckoutPageProps {
  params: Promise<{ store: string }>;
}

export default async function StoreCheckoutPage({ params }: StoreCheckoutPageProps) {
  const { store: slug } = await params;
  const profile = await getCachedStorefrontProfile(slug);

  if (!profile) {
    notFound();
  }

  return <CheckoutClient profile={profile} />;
}
