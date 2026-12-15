export type Role = 'CUSTOMER' | 'TECHNICIAN' | 'ADMIN';
export type DeviceType = 'SMARTPHONE' | 'LAPTOP';
export interface Identified {
  id: string;
}
export interface DeviceModel extends Identified {
  type: DeviceType;
  brand: string;
  model: string;
}
export interface Device extends Identified {
  modelId: string;
  model: DeviceModel;
  condition: string;
  purchaseDate: string;
  imageKey?: string | null;
  hasSerial?: boolean;
}
export interface Category extends Identified {
  name: string;
}
export interface Part extends Identified {
  name: string;
  sku: string;
  onHand: number;
  reserved: number;
  available: number;
  consumed: number;
  unitCost: number;
  supplierRef?: string | null;
  status: string;
  updatedAt: string;
  compatibility: { modelId: string; model: DeviceModel }[];
}
export interface Warranty extends Identified {
  startDate: string;
  endDate: string;
  durationDays: number;
  terms: string;
  status: string;
}
export interface Quote extends Identified {
  requestId: string;
  status: string;
  createdAt: string;
  laborCost: number;
  partsCost: number;
  additionalCost: number;
  totalCost: number;
  estimatedDays: number;
  warrantyDays: number;
  warrantyTerms?: string | null;
  notes?: string | null;
  expiresAt: string;
  expectedLifeMonths?: number | null;
  items: { partId: string; quantity: number; unitCost: number; name: string }[];
}
export interface Review extends Identified {
  userId: string;
  shopId: string;
  jobId: string;
  rating: number;
  comment: string;
  status: string;
  createdAt: string;
}
export interface JobPart {
  partId: string;
  quantity: number;
  part: { name: string; sku: string };
}
export interface Repair extends Identified {
  userId: string;
  deviceId: string;
  shopId: string;
  categoryId: string;
  symptoms: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  device: Device;
  category: Category;
  shop: { id: string; name: string; location: string; address: string; phone: string };
  images: { id: string; key: string }[];
  diagnosis?: { findings: string; createdAt: string } | null;
  history: {
    id: string;
    fromStatus?: string;
    toStatus: string;
    actorId: string;
    createdAt: string;
  }[];
  quotes: Quote[];
  job?: {
    id: string;
    quoteId: string;
    reservations: (JobPart & { status: string })[];
    partsUsed: JobPart[];
    serviceRecord?: {
      workPerformed: string;
      finalCost: number;
      completedAt: string;
      warranty?: Warranty | null;
    } | null;
    review?: Review | null;
  } | null;
  disputes: { description: string; resolution?: string | null; createdAt: string }[];
}
export interface Recommendation {
  quoteId: string;
  decision: string;
  ratio: number | null;
  explanation: string;
  factors: string[];
  snapshot: {
    evaluatedAt: string;
    repairCost: number;
    replacementCost?: number | null;
    partsAvailable: boolean;
    expectedLifeMonths?: number | null;
    warrantyDays: number;
    warrantyTerms?: string | null;
  };
  version: string;
}
export interface Profile {
  name: string;
  phone?: string | null;
  location?: string | null;
}
export interface User extends Identified {
  email: string;
  role: Role;
  shopId: string | null;
  profile: Profile;
  demo: boolean;
}
export interface Overview {
  devices: number;
  activeRequests: number;
  pendingQuotes: number;
  ongoingRepairs: number;
  completedRepairs: number;
  lowStock: number;
  unread: number;
}
export interface Notification extends Identified {
  title: string;
  message: string;
  requestId?: string | null;
  readAt?: string | null;
  createdAt: string;
}
export interface Catalog {
  devices: { id: string; type: DeviceType; active: boolean }[];
  repairs: (Category & { active: boolean })[];
}
export interface Shop extends Identified {
  name: string;
  location: string;
  address: string;
  phone: string;
  description: string;
  deviceTypes: DeviceType[];
  categories: Category[];
  status: string;
  rating: number | null;
  reviewCount: number;
  createdAt: string;
  verifications?: {
    id: string;
    details: string;
    status: string;
    reason?: string | null;
    createdAt: string;
  }[];
}
