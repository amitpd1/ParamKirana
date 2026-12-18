import { DeliveryHelperClient } from '@/components/delivery/DeliveryHelperClient';

interface DeliveryHelperPageProps {
  params: Promise<{ token: string }>;
}

export default async function DeliveryHelperPage({ params }: DeliveryHelperPageProps) {
  const { token } = await params;

  return <DeliveryHelperClient token={token} />;
}
