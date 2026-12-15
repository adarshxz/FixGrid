'use client';

import { ImageOff, LoaderCircle } from 'lucide-react';
import { useData } from '@/hooks/dashboard';
import { api } from '@/lib/api';

export const imageTypes = 'image/png,image/jpeg,image/webp';
export function photoError(files: File[]) {
  if (files.length > 5) return 'Choose at most five photos.';
  if (
    files.some(
      (file) =>
        !imageTypes.split(',').includes(file.type) ||
        file.size > 5 * 1024 * 1024 ||
        file.size === 0,
    )
  )
    return 'Choose a JPG, PNG or WebP image up to 5 MB each.';
}
// Leave room for multipart headers inside the serverless request limit.
async function preparePhoto(file: File) {
  if (file.size <= 4 * 1024 * 1024) return file;
  const bitmap = await createImageBitmap(file);
  try {
    const factor = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * factor));
    canvas.height = Math.max(1, Math.round(bitmap.height * factor));
    const context = canvas.getContext('2d');
    if (!context) throw Error('Could not resize the photo. Try a smaller file.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.84));
    if (!blob || blob.size > 4 * 1024 * 1024)
      throw Error('Could not resize the photo. Try a smaller file.');
    return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
  } finally {
    bitmap.close();
  }
}
const uploaded = new WeakMap<File, string>();
export async function upload(file: File) {
  const key = uploaded.get(file);
  if (key) return key;
  const error = photoError([file]);
  if (error) throw new Error(error);
  const body = new FormData();
  body.set('file', await preparePhoto(file));
  const result = await api<{ key: string }>('/files', body);
  uploaded.set(file, result.key);
  return result.key;
}
export function Photo({ fileKey, alt }: { fileKey: string; alt: string }) {
  const { data, isPending, refetch } = useData<{ url: string }>(
    '/files/' + encodeURIComponent(fileKey),
  );
  if (isPending)
    return (
      <span className="dg-icon">
        <LoaderCircle size={17} className="dg-spin" />
      </span>
    );
  if (!data)
    return (
      <button className="dg-icon" aria-label="Retry loading photo" onClick={() => refetch()}>
        <ImageOff size={17} />
      </button>
    );
  return (
    <a href={data.url} className="dg-photo" target="_blank" rel="noopener noreferrer">
      <img src={data.url} alt={alt} />
    </a>
  );
}
