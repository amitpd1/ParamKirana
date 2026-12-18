import { notFound } from 'next/navigation';
import { OrderStatusClient } from '@/components/orders/OrderStatusClient';
import { getCachedStorefrontProfile } from '@/lib/storefront-data';

interface StoreOrderTrackingPageProps {
  params: Promise<{ store: string; orderId: string }>;
}

export default async function StoreOrderTrackingPage({ params }: StoreOrderTrackingPageProps) {
  const { store: slug, orderId } = await params;
  const profile = await getCachedStorefrontProfile(slug);

  if (!profile) {
    notFound();
  }

  return <OrderStatusClient profile={profile} orderId={orderId} />;
}
