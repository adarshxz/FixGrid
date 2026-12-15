/** Regenerate with node --import tsx scripts/openapi.ts from the repository root. */
import { writeFile } from 'node:fs/promises';
import { z } from 'zod';
import {
  Decision,
  RepairStatus,
  QuoteStatus,
  ReviewStatus,
  ShopStatus,
} from '@fixgrid/database';
import { credentials, signup, deviceType, role } from '@fixgrid/shared';
import {
  submission,
  edit,
  dispute,
} from '../apps/api/src/modules/requests/inputs.js';
import {
  partInput,
  partPatch,
  money,
} from '../apps/api/src/modules/inventory/service.js';
import { quoteInput } from '../apps/api/src/modules/quotes/service.js';
import { progress } from '../apps/api/src/modules/repairs/service.js';
import { reviewInput } from '../apps/api/src/modules/reviews/service.js';
import { evaluation } from '../apps/api/src/modules/intelligence/service.js';

type Schema = Record<string, unknown>;
const schemas: Record<string, Schema> = {};
const paths: Record<string, Record<string, unknown>> = {};
function ref(name: string) {
  return { $ref: '#/components/schemas/' + name };
}
function fromZod(schema: z.ZodType) {
  const json = z.toJSONSchema(schema, { io: 'input' });
  delete json.$schema;
  return json;
}
function define(name: string, schema: Schema) {
  schemas[name] = schema;
  return ref(name);
}
function input(name: string, schema: z.ZodType, constraints: Schema = {}) {
  return define(name, { ...fromZod(schema), ...constraints });
}
// Cross-field checks and database-dependent constraints go beyond what Zod
// can export for an individual scalar or a custom refinement.
const requiresTerms = {
  if: {
    required: ['warrantyDays'],
    properties: { warrantyDays: { minimum: 1 } },
  },
  then: {
    required: ['warrantyTerms'],
    properties: { warrantyTerms: { type: 'string', pattern: '\\S' } },
  },
};
const distinct = (name: string) => ({
  properties: { [name]: { uniqueItems: true } },
});
const object = (props: Record<string, Schema>) => ({
  type: 'object',
  properties: props,
  required: Object.keys(props),
});
const array = (items: Schema) => ({ type: 'array', items });
const nullable = (schema: Schema) => ({ anyOf: [schema, { type: 'null' }] });
const uuid = { type: 'string', format: 'uuid' },
  date = { type: 'string', format: 'date-time' };
const text = { type: 'string' },
  num = { type: 'number' },
  bool = { type: 'boolean' },
  int = { type: 'integer' },
  count = { ...int, minimum: 0 };
const type = fromZod(deviceType),
  userRole = fromZod(role),
  state = fromZod(z.enum(RepairStatus)),
  status = fromZod(z.enum(ShopStatus));
const amount = define('Paise', {
  ...fromZod(money),
  description: 'Indian rupees in integer paise. 100 paise equals ₹1.',
});
const reason = z.string().trim().min(1).max(2000),
  label = reason.max(100);
const id = { id: uuid };
const identity = { ...id, email: { ...text, format: 'email' }, role: userRole };
const profile = input(
  'Profile',
  z.object({
    name: label,
    phone: z.union([z.literal(''), z.string().min(7).max(20)]).nullish(),
    location: z.string().max(120).nullish(),
  }),
);
const session = define(
  'LocalSession',
  object({ token: text, user: object(identity) }),
);
const me = define(
  'Account',
  object({
    ...identity,
    shopId: nullable(uuid),
    profile: nullable(profile),
    demo: bool,
  }),
);
const login = input('Credentials', credentials);
const registration = input('LocalRegistration', signup);
const fileKey = { ...text, pattern: '^[0-9a-f-]{36}_[0-9a-f-]{36}\\.jpg$' };
const deviceCategory = define(
  'DeviceCategory',
  object({ ...id, type, active: bool }),
);
const category = define(
  'RepairCategory',
  object({ ...id, name: text, active: bool }),
);
const modelBody = z.strictObject({
  type: deviceType,
  brand: label,
  model: label,
});
const model = define(
  'DeviceModel',
  object({ ...id, type, brand: text, model: text }),
);
const deviceBody = modelBody.extend({
  purchaseDate: z.iso.date(),
  condition: reason.max(500),
  serial: z.string().max(150).optional(),
  imageKey: z.string().regex(new RegExp(fileKey.pattern)).nullish(),
});
const deviceSummary = {
  ...id,
  modelId: uuid,
  model,
  condition: text,
  purchaseDate: date,
  imageKey: nullable(fileKey),
};
const device = define(
  'Device',
  object({
    ...deviceSummary,
    userId: uuid,
    hasSerial: bool,
    archivedAt: nullable(date),
  }),
);
const shopBody = input(
  'ShopInput',
  z.strictObject({
    name: reason.max(150),
    location: reason.max(150),
    address: reason.max(300),
    description: reason,
    phone: reason.min(7).max(20),
    deviceTypes: z.array(deviceType).min(1).max(2),
    categoryIds: z.array(z.uuid()).min(1).max(100),
    details: z.string().trim().min(1).max(3000),
  }),
  { allOf: [distinct('deviceTypes'), distinct('categoryIds')] },
);
const shopHeader = {
  ...id,
  name: text,
  address: text,
  location: text,
  phone: text,
};
const shopProps = {
  ...shopHeader,
  description: text,
  deviceTypes: array(type),
  status,
  createdAt: date,
};
const shopBase = define('ShopRecord', object(shopProps));
const rated = {
  ...shopProps,
  categories: array(category),
  reviewCount: count,
  rating: nullable(num),
};
const shop = define('PublicShop', object(rated));
const verification = object({
  ...id,
  details: text,
  status,
  reason: nullable(text),
  createdAt: date,
});
const shopPrivate = define(
  'PrivateShop',
  object({ ...rated, verifications: array(verification) }),
);
const shopSaved = define(
  'ShopSubmission',
  object({
    ...shopProps,
    categories: array(category),
    verifications: array(verification),
  }),
);
const publicReviewFields = {
  ...id,
  rating: { ...int, minimum: 1, maximum: 5 },
  comment: text,
  status: fromZod(z.enum(ReviewStatus)),
  createdAt: date,
};
const publicReview = define('PublicReview', object(publicReviewFields));
const reviewFields = {
  ...publicReviewFields,
  userId: uuid,
  jobId: uuid,
  shopId: uuid,
};
const review = define('Review', object(reviewFields));
const history = define(
  'RepairTransition',
  object({
    ...id,
    requestId: uuid,
    actorId: uuid,
    fromStatus: nullable(state),
    toStatus: state,
    createdAt: date,
  }),
);
const quote = define(
  'Quote',
  object({
    ...id,
    requestId: uuid,
    technicianId: uuid,
    status: fromZod(z.enum(QuoteStatus)),
    laborCost: amount,
    partsCost: amount,
    additionalCost: amount,
    totalCost: amount,
    estimatedDays: count,
    warrantyDays: count,
    warrantyTerms: nullable(text),
    expectedLifeMonths: nullable(count),
    notes: nullable(text),
    expiresAt: date,
    createdAt: date,
    items: array(
      object({ partId: uuid, name: text, quantity: count, unitCost: amount }),
    ),
  }),
);
const disputeRecord = define(
  'Dispute',
  object({
    ...id,
    requestId: uuid,
    userId: uuid,
    description: text,
    resolution: nullable(text),
    resolvedAt: nullable(date),
    createdAt: date,
  }),
);
const part = define(
  'InventoryPart',
  object({
    ...id,
    shopId: uuid,
    name: text,
    sku: text,
    onHand: count,
    reserved: count,
    available: count,
    consumed: count,
    unitCost: amount,
    supplierRef: nullable(text),
    status: { enum: ['IN_STOCK', 'LOW', 'OUT_OF_STOCK'] },
    compatibility: array(object({ modelId: uuid, model })),
    updatedAt: date,
  }),
);
const movement = define(
  'StockMovement',
  object({
    ...id,
    partId: uuid,
    jobId: nullable(uuid),
    actorId: uuid,
    type: { enum: ['ADJUST', 'RESERVE', 'RELEASE', 'CONSUME'] },
    quantity: int,
    createdAt: date,
  }),
);
const jobPart = {
  partId: uuid,
  quantity: count,
  part: object({ name: text, sku: text }),
};
const issued = {
  ...id,
  serviceRecordId: uuid,
  durationDays: count,
  startDate: date,
  endDate: date,
  terms: text,
  status: { enum: ['ACTIVE', 'EXPIRED'] },
};
const record = {
  ...id,
  jobId: uuid,
  workPerformed: text,
  finalCost: amount,
  completedAt: date,
};
const jobBase = {
  ...id,
  requestId: uuid,
  quoteId: uuid,
  partsUsed: array(object(jobPart)),
};
const job = define(
  'RepairJob',
  object({
    ...jobBase,
    reservations: array(
      object({
        ...jobPart,
        status: { enum: ['RESERVED', 'RELEASED', 'CONSUMED'] },
      }),
    ),
    serviceRecord: nullable(
      object({ ...record, warranty: nullable(object(issued)) }),
    ),
    review: nullable(review),
  }),
);
const requestSummary = {
  ...id,
  userId: uuid,
  deviceId: uuid,
  shopId: uuid,
  categoryId: uuid,
  symptoms: text,
  status: state,
  version: count,
  createdAt: date,
  updatedAt: date,
  device: object(deviceSummary),
  shop: object(shopHeader),
  category: object({ ...id, name: text }),
};
const request = define(
  'RepairRequest',
  object({
    ...requestSummary,
    images: array(object({ ...id, key: fileKey })),
    diagnosis: nullable(object({ findings: text, createdAt: date })),
    history: array(history),
    quotes: array(quote),
    job: nullable(job),
    disputes: array(disputeRecord),
  }),
);
const warranty = define(
  'Warranty',
  object({
    ...issued,
    serviceRecord: object({
      ...record,
      job: object({ ...jobBase, request: object(requestSummary) }),
    }),
  }),
);
const notification = define(
  'Notification',
  object({
    ...id,
    userId: uuid,
    requestId: nullable(uuid),
    title: text,
    message: text,
    readAt: nullable(date),
    createdAt: date,
  }),
);
const recommendation = define(
  'Recommendation',
  object({
    ...id,
    quoteId: uuid,
    version: text,
    decision: fromZod(z.enum(Decision)),
    ratio: nullable(num),
    explanation: text,
    factors: array(text),
    createdAt: date,
    snapshot: object({
      deviceType: type,
      brand: text,
      model: text,
      ageMonths: count,
      condition: text,
      diagnosis: nullable(text),
      repairCost: amount,
      replacementCost: nullable(amount),
      warrantyDays: count,
      warrantyTerms: nullable(text),
      expectedLifeMonths: nullable(count),
      currentQuote: bool,
      feasible: bool,
      partsAvailable: bool,
      evaluatedAt: date,
      policy: { type: 'object' },
      explanationSource: { enum: ['rules', 'model-assisted'] },
    }),
  }),
);
const audit = define(
  'AuditLog',
  object({
    ...id,
    actorId: uuid,
    action: text,
    entity: text,
    entityId: uuid,
    reason: nullable(text),
    createdAt: date,
  }),
);
const error = define(
  'Error',
  object({ error: object({ message: text, code: text }) }),
);

type Options = {
  body?: Schema;
  list?: boolean;
  created?: boolean;
  local?: boolean;
  query?: Record<string, Schema>;
  upload?: boolean;
  preview?: boolean;
};
const pub = 'Public',
  any = 'Signed in',
  customer = 'Customer',
  tech = 'Technician',
  admin = 'Admin';
const json = (schema: Schema) => ({ 'application/json': { schema } });
function route(
  method: string,
  path: string,
  role: string,
  title: string,
  output: Schema,
  options: Options = {},
) {
  const { body, list, created, local, upload, preview, query = {} } = options;
  const endpoint = path === '/health' ? path : '/api/v1' + path;
  const parameters: Schema[] = [];
  for (const [, name] of path.matchAll(/\{(\w+)\}/g))
    parameters.push({
      name,
      in: 'path',
      required: true,
      schema: name === 'id' ? uuid : fileKey,
    });
  if (list)
    parameters.push(
      { $ref: '#/components/parameters/Page' },
      { $ref: '#/components/parameters/Limit' },
    );
  for (const [name, schema] of Object.entries(query))
    parameters.push({ name, in: 'query', required: !!preview, schema });
  const payload = list
    ? object({ data: array(output), total: count })
    : object({ data: output });
  const content = preview
    ? { 'image/jpeg': { schema: output } }
    : json(payload);
  const responses: Record<string, unknown> = {
    [created ? 201 : 200]: {
      description: created ? 'Created' : 'Success',
      content,
    },
    default: { $ref: '#/components/responses/Error' },
  };
  const operation = {
    tags: [path.split('/')[1]],
    operationId:
      method +
      path
        .replace(/[{}]/g, '')
        .replace(/[-/]([a-z])/g, (_, c: string) => c.toUpperCase()),
    summary: title,
    description:
      role + ' access.' + (local ? ' Local development mode only.' : ''),
    ...(role === pub && { security: [] }),
    ...(parameters.length && { parameters }),
    responses,
    ...(body && {
      requestBody: {
        required: true,
        content: upload
          ? { 'multipart/form-data': { schema: body } }
          : json(body),
      },
    }),
  };
  paths[endpoint] ??= {};
  paths[endpoint][method] = operation;
}
function get(
  path: string,
  role: string,
  title: string,
  output: Schema,
  options?: Options,
) {
  route('get', path, role, title, output, options);
}
const post = (
  path: string,
  role: string,
  title: string,
  output: Schema,
  options?: Options,
) => route('post', path, role, title, output, options);
const patch = (
  path: string,
  role: string,
  title: string,
  output: Schema,
  body?: Schema,
) => route('patch', path, role, title, output, { body });

get(
  '/health',
  pub,
  'Check API and database connectivity',
  object({ status: { const: 'ok' } }),
);
post(
  '/auth/register',
  pub,
  'Create a local customer or technician account',
  session,
  { body: registration, local: true, created: true },
);
post('/auth/login', pub, 'Sign in locally', session, {
  body: login,
  local: true,
});
post(
  '/auth/logout',
  any,
  'Invalidate local sessions for this account',
  object({ signedOut: bool }),
  { local: true },
);
get(
  '/auth/me',
  any,
  'Resolve an authenticated identity and application role',
  me,
);
get('/users/me', any, 'Read the signed-in profile', me);
patch(
  '/users/me',
  any,
  'Update the signed-in profile',
  profile,
  input(
    'ProfileInput',
    z.strictObject({
      name: label,
      phone: z.union([z.literal(''), z.string().min(7).max(20)]).nullish(),
      location: z.string().max(120).nullish(),
    }),
  ),
);
get(
  '/overview',
  any,
  'Count dashboard activity in the current role',
  object({
    devices: count,
    activeRequests: count,
    pendingQuotes: count,
    ongoingRepairs: count,
    completedRepairs: count,
    lowStock: count,
    unread: count,
  }),
);
get(
  '/categories',
  pub,
  'List categories. Admins also see disabled categories.',
  object({ devices: array(deviceCategory), repairs: array(category) }),
);
get('/models', any, 'Search the model catalogue', model, {
  list: true,
  query: { q: { ...text, minLength: 1, maxLength: 100 } },
});
post('/models', tech, 'Register a model for compatibility checks', model, {
  body: input('ModelInput', modelBody),
  created: true,
});
get('/devices', customer, 'List active devices', device, { list: true });
post('/devices', customer, 'Register a device', device, {
  body: input('DeviceInput', deviceBody),
  created: true,
});
get('/devices/{id}', customer, 'Retrieve an owned device', device);
patch(
  '/devices/{id}',
  customer,
  'Update a device. Models with repair history are locked.',
  device,
  input('DevicePatch', deviceBody.partial()),
);
route(
  'delete',
  '/devices/{id}',
  customer,
  'Archive a device',
  object({ archived: bool }),
);
post(
  '/files',
  customer,
  'Upload one private JPEG, PNG or WebP image up to 5 MiB',
  object({ key: fileKey }),
  {
    body: object({ file: { type: 'string', format: 'binary' } }),
    upload: true,
    created: true,
  },
);
get(
  '/files/{key}',
  any,
  'Issue a five-minute link for an authorized image',
  object({ url: text }),
);
get(
  '/files/{key}/preview',
  pub,
  'Redeem a signed image link',
  { type: 'string', format: 'binary' },
  {
    local: true,
    preview: true,
    query: {
      signature: { ...text, pattern: '^[0-9a-f]{64}$' },
      expires: { ...int, description: 'Expiry in Unix milliseconds.' },
    },
  },
);
get('/shops', pub, 'Search verified shops with active members', shop, {
  list: true,
  query: {
    q: { ...text, maxLength: 150 },
    type,
    categoryId: uuid,
    location: { ...text, maxLength: 150 },
  },
});
get(
  '/shops/mine',
  tech,
  'Retrieve membership and verification history',
  nullable(shopPrivate),
);
get(
  '/shops/{id}',
  pub,
  'View a verified shop. Admin and shop members can also inspect verification history.',
  { anyOf: [shop, shopPrivate] },
);
post('/shops', tech, 'Submit a shop for verification', shopSaved, {
  body: shopBody,
  created: true,
});
patch(
  '/shops/{id}',
  tech,
  'Replace shop details and resubmit for verification',
  shopSaved,
  shopBody,
);
get(
  '/shops/{id}/reviews',
  pub,
  'Read published reviews from completed jobs',
  publicReview,
  { list: true },
);
const requestQuery = { status: state, deviceId: uuid, hasQuotes: bool };
get('/repair-requests', any, 'List authorized requests', request, {
  list: true,
  query: requestQuery,
});
post(
  '/repair-requests',
  customer,
  'Submit a request with a new idempotency key',
  request,
  {
    body: input('RequestInput', submission, {
      allOf: [
        { properties: { imageKeys: { uniqueItems: true, items: fileKey } } },
      ],
      description:
        'Upload each image first. A repeated customer and idempotency key returns HTTP 409.',
    }),
    created: true,
  },
);
get(
  '/repair-requests/{id}',
  any,
  'Retrieve a scoped request, quotes and history',
  request,
);
patch(
  '/repair-requests/{id}',
  customer,
  'Edit symptoms before review',
  request,
  input('RequestEdit', edit),
);
post(
  '/repair-requests/{id}/cancel',
  'Customer or technician',
  'Cancel before repair starts and release any stock',
  request,
);
post(
  '/repair-requests/{id}/disputes',
  customer,
  'Open one dispute for admin investigation',
  disputeRecord,
  { body: input('DisputeInput', dispute), created: true },
);
get('/repair-requests/{id}/quotes', any, 'List quotes for a request', quote, {
  list: true,
});
post(
  '/repair-requests/{id}/quotes',
  tech,
  'Quote after diagnosis. Supply future expiry and terms for any positive warranty.',
  quote,
  {
    body: input('QuoteInput', quoteInput, {
      ...requiresTerms,
      description:
        'List each compatible part once. Use an empty array for labour-only work. The server prices parts and checks the future expiry.',
    }),
    created: true,
  },
);
post(
  '/quotes/{id}/accept',
  customer,
  'Accept one valid quote. If stock is short, the request enters AWAITING_PARTS with zero holds.',
  request,
);
post('/quotes/{id}/reject', customer, 'Reject a pending quote', request);
get('/repairs', any, 'List authorized requests with jobs', request, {
  list: true,
  query: requestQuery,
});
get(
  '/repairs/{id}',
  any,
  'Retrieve a repair using a request ID or job ID',
  request,
);
post(
  '/repairs/{id}/transition',
  tech,
  'Advance a scoped repair or record a diagnosis or handover',
  request,
  {
    body: input('TransitionInput', progress, {
      ...requiresTerms,
      description:
        'QUOTE_ACCEPTED retries an existing approval after restocking. QUALITY_CHECK consumes all holds. COMPLETED records handover and any issued warranty.',
    }),
  },
);
get(
  '/repairs/{id}/history',
  any,
  'Read status history in chronological order',
  history,
  { list: true },
);
post(
  '/repairs/{id}/review',
  customer,
  'Review a completed repair once',
  review,
  { body: input('ReviewInput', reviewInput), created: true },
);
get('/inventory', tech, 'List shop stock and model compatibility', part, {
  list: true,
  query: { modelId: uuid },
});
post('/inventory', tech, 'Register stock and record opening balance', part, {
  body: input('PartInput', partInput, { allOf: [distinct('modelIds')] }),
  created: true,
});
patch(
  '/inventory/{id}',
  tech,
  'Adjust part details or on-hand stock',
  part,
  input('PartPatch', partPatch, {
    minProperties: 1,
    allOf: [distinct('modelIds')],
  }),
);
get('/inventory/{id}/movements', tech, 'Inspect the stock ledger', movement, {
  list: true,
});
post(
  '/intelligence/evaluate',
  customer,
  'Calculate a decision from a stored quote',
  recommendation,
  { body: input('EvaluationInput', evaluation), created: true },
);
get(
  '/repair-requests/{id}/recommendation',
  customer,
  'Read the most recent stored evaluation or null',
  nullable(recommendation),
);
get('/warranties', any, 'List scoped issued warranties', warranty, {
  list: true,
});
get('/warranties/{id}', any, 'Read coverage and service details', warranty);
get('/notifications', any, 'List personal notifications', notification, {
  list: true,
});
patch(
  '/notifications/{id}/read',
  any,
  'Mark one notification as read',
  notification,
);
get(
  '/admin/overview',
  admin,
  'Read platform metrics and six monthly completion counts',
  object({
    users: count,
    verifiedShops: count,
    pendingShops: count,
    activeRepairs: count,
    completedRepairs: count,
    acceptanceRate: nullable(num),
    lowStock: count,
    trends: array(object({ month: text, count })),
  }),
);
get('/admin/shops', admin, 'List shops and verification history', shopPrivate, {
  list: true,
});
get(
  '/admin/shops/pending',
  admin,
  'Review pending registrations',
  shopPrivate,
  { list: true },
);
const decisionReason = input('DecisionReason', z.strictObject({ reason }));
post(
  '/admin/shops/{id}/approve',
  admin,
  'Approve a shop and record the decision',
  shopBase,
  { body: decisionReason },
);
post(
  '/admin/shops/{id}/reject',
  admin,
  'Reject a shop or revoke its verification',
  shopBase,
  { body: decisionReason },
);
get(
  '/admin/users',
  admin,
  'List account state without authentication secrets',
  object({ ...identity, active: bool, profile: nullable(profile) }),
  { list: true },
);
patch(
  '/admin/users/{id}',
  admin,
  'Suspend or reactivate another account',
  object({ ...id, active: bool, role: userRole }),
  input('AccountStatusInput', z.strictObject({ active: z.boolean(), reason })),
);
get(
  '/admin/reviews',
  admin,
  'List reviews and moderation decisions',
  object({
    ...reviewFields,
    shop: object({ name: text }),
    reason: nullable(text),
  }),
  { list: true },
);
patch(
  '/admin/reviews/{id}',
  admin,
  'Publish or hide a review and audit the reason',
  review,
  input(
    'ModerationInput',
    z.strictObject({ status: z.enum(ReviewStatus), reason }),
  ),
);
get('/admin/disputes', admin, 'Inspect reported disputes', disputeRecord, {
  list: true,
});
patch(
  '/admin/disputes/{id}',
  admin,
  'Resolve an open dispute',
  disputeRecord,
  input('ResolutionInput', z.strictObject({ resolution: reason })),
);
post('/admin/categories', admin, 'Create a repair category', category, {
  body: input('CategoryInput', z.strictObject({ name: label })),
  created: true,
});
patch(
  '/admin/categories/{id}',
  admin,
  'Enable or disable a category',
  { oneOf: [category, deviceCategory] },
  input(
    'CategoryPatch',
    z.strictObject({
      kind: z.enum(['devices', 'repairs']),
      active: z.boolean(),
    }),
  ),
);
get('/admin/audit-logs', admin, 'Read administrator actions', audit, {
  list: true,
});

const document = {
  openapi: '3.1.0',
  info: {
    title: 'FixoWise REST API',
    version: '1.0.0',
    description:
      'Server-enforced ownership and role checks. Money is integer paise. Use a Supabase access token, or a local session only in development.',
  },
  servers: [{ url: 'http://localhost:4000', description: 'Local development' }],
  security: [{ Bearer: [] }],
  paths,
  components: {
    schemas,
    securitySchemes: {
      Bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    parameters: {
      Page: {
        name: 'page',
        in: 'query',
        schema: { ...int, minimum: 1, maximum: 1000000, default: 1 },
      },
      Limit: {
        name: 'limit',
        in: 'query',
        schema: { ...int, minimum: 1, maximum: 100, default: 20 },
      },
    },
    responses: {
      Error: {
        description:
          'Invalid input, access denied, not found, conflict, rate limit, storage or server error.',
        content: json(error),
      },
    },
  },
};
await writeFile(
  new URL('../docs/openapi.json', import.meta.url),
  JSON.stringify(document, null, 2) + '\n',
);
