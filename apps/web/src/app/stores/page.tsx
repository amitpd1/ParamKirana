import { PincodeStoresClient } from '@/components/stores/PincodeStoresClient';

interface StoresPageProps {
  searchParams: Promise<{ pincode?: string | string[] }>;
}

export default async function StoresPage({ searchParams }: StoresPageProps) {
  const resolved = await searchParams;
  const rawPincode = Array.isArray(resolved.pincode) ? resolved.pincode[0] : resolved.pincode;

  return <PincodeStoresClient initialPincode={rawPincode ?? ''} />;
}
