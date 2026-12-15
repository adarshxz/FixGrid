import { Directory } from './directory';
export default async function Shops({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const { type } = await searchParams;
  return <Directory type={type === 'SMARTPHONE' || type === 'LAPTOP' ? type : ''} />;
}
