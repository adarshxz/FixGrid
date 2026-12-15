import { Details } from '../directory';
import { notFound } from 'next/navigation';
import { z } from 'zod';
export default async function Shop({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  return <Details id={id} />;
}
