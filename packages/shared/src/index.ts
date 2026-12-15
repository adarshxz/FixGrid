import { z } from 'zod';
export const credentials = z.strictObject({
  email: z
    .email()
    .max(254)
    .transform((s) => s.toLowerCase()),
  password: z.string().min(10, 'Use at least 10 characters').max(128),
});
export const signup = credentials.extend({
  name: z.string().trim().min(1).max(100),
  technician: z.boolean().optional(),
});
export const deviceType = z.enum(['LAPTOP', 'SMARTPHONE']);
export const role = z.enum(['CUSTOMER', 'TECHNICIAN', 'ADMIN']);
export type Actor = {
  id: string;
  role: z.infer<typeof role>;
  shopId: string | null;
  email: string;
};
export type Shop = {
  id: string;
  name: string;
  location: string;
  address: string;
  phone: string;
  description: string;
  rating: number | null;
  reviewCount: number;
  deviceTypes: string[];
  categories: { id: string; name: string }[];
  status: string;
};
