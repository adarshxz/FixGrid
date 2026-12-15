import { Router } from 'express';
import { db, RepairStatus } from '@fixgrid/database';
import { z } from 'zod';
import { actor, id, list, ok, page, requireRole } from '../lib/http.js';
import { findRequest, requests } from './requests/repository.js';
import { createRequest, editRequest, openDispute } from './requests/service.js';
import { submission, edit, dispute } from './requests/inputs.js';
import { cancel, history, progress, transition } from './repairs/service.js';
import { decideQuote, quoteInput, quotes, submitQuote } from './quotes/service.js';
import {
  createPart,
  inventory,
  movements,
  partInput,
  partPatch,
  updatePart,
} from './inventory/service.js';
import { evaluate, evaluation, latest } from './intelligence/service.js';
import { warranties, warranty } from './warranties/service.js';
import { publicReviews, review, reviewInput } from './reviews/service.js';

export const engineRouter = Router();
const customer = requireRole('CUSTOMER');
const technician = requireRole('TECHNICIAN');
const participant = requireRole('CUSTOMER', 'TECHNICIAN');
const empty = z.strictObject({}).optional();

for (const jobs of [false, true]) {
  const path = jobs ? '/repairs' : '/repair-requests';
  engineRouter.get(path, async (req, res) => {
    const user = actor(req);
    const { status, deviceId, hasQuotes } = z
      .object({
        status: z.enum(RepairStatus).optional(),
        deviceId: z.uuid().optional(),
        hasQuotes: z.enum(['true', 'false']).optional(),
      })
      .parse(req.query);
    const data = await requests(
      user,
      {
        status,
        deviceId,
        ...(jobs && { job: { isNot: null } }),
        ...(hasQuotes && {
          quotes: hasQuotes === 'true' ? { some: {} } : { none: {} },
        }),
      },
      page(req),
    );
    list(res, data.records, data.total);
  });
  engineRouter.get(path + '/:id', async (req, res) => {
    ok(res, await findRequest(db, actor(req), id(req), jobs));
  });
}
engineRouter.post('/repair-requests', customer, async (req, res) => {
  ok(res, await createRequest(actor(req), submission.parse(req.body)), 201);
});
engineRouter.patch('/repair-requests/:id', customer, async (req, res) => {
  ok(res, await editRequest(actor(req), id(req), edit.parse(req.body)));
});
engineRouter.post('/repair-requests/:id/cancel', participant, async (req, res) => {
  empty.parse(req.body);
  ok(res, await cancel(actor(req), id(req)));
});
engineRouter.post('/repair-requests/:id/disputes', customer, async (req, res) => {
  ok(res, await openDispute(actor(req), id(req), dispute.parse(req.body).description), 201);
});

engineRouter.get('/repair-requests/:id/quotes', async (req, res) => {
  const { items, total } = await quotes(actor(req), id(req), page(req));
  list(res, items, total);
});
engineRouter.post('/repair-requests/:id/quotes', technician, async (req, res) => {
  ok(res, await submitQuote(actor(req), id(req), quoteInput.parse(req.body)), 201);
});
for (const choice of ['accept', 'reject']) {
  engineRouter.post('/quotes/:id/' + choice, customer, async (req, res) => {
    empty.parse(req.body);
    ok(res, await decideQuote(actor(req), id(req), choice === 'accept'));
  });
}

engineRouter.post('/repairs/:id/transition', technician, async (req, res) => {
  ok(res, await transition(actor(req), id(req), progress.parse(req.body)));
});
engineRouter.get('/repairs/:id/history', async (req, res) => {
  const { items, total } = await history(actor(req), id(req), page(req));
  list(res, items, total);
});

engineRouter.get('/inventory', technician, async (req, res) => {
  const { items, total } = await inventory(
    actor(req),
    page(req),
    z.uuid().optional().parse(req.query.modelId),
  );
  list(res, items, total);
});
engineRouter.post('/inventory', technician, async (req, res) => {
  ok(res, await createPart(actor(req), partInput.parse(req.body)), 201);
});
engineRouter.patch('/inventory/:id', technician, async (req, res) => {
  ok(res, await updatePart(actor(req), id(req), partPatch.parse(req.body)));
});
engineRouter.get('/inventory/:id/movements', technician, async (req, res) => {
  const { items, total } = await movements(actor(req), id(req), page(req));
  list(res, items, total);
});

engineRouter.post('/intelligence/evaluate', customer, async (req, res) => {
  ok(res, await evaluate(actor(req), evaluation.parse(req.body)), 201);
});
engineRouter.get('/repair-requests/:id/recommendation', customer, async (req, res) => {
  ok(res, await latest(actor(req), id(req)));
});

engineRouter.get('/warranties', async (req, res) => {
  const { items, total } = await warranties(actor(req), page(req));
  list(res, items, total);
});
engineRouter.get('/warranties/:id', async (req, res) => {
  ok(res, await warranty(actor(req), id(req)));
});

engineRouter.post('/repairs/:id/review', customer, async (req, res) => {
  ok(res, await review(actor(req), id(req), reviewInput.parse(req.body)), 201);
});
engineRouter.get('/shops/:id/reviews', async (req, res) => {
  const { items, total } = await publicReviews(id(req), page(req));
  list(res, items, total);
});
