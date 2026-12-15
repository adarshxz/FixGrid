/**
 * Fictional, local-only demonstration data. One transaction ensures that a
 * failed fixture never leaves behind a partially provisioned administrator.
 */
import { config } from 'dotenv';
import { db, type Device, type InventoryPart, type RepairStatus, type Role } from './src/index.js';
import { hashPassword } from '../../apps/api/src/modules/auth/password.js';

config({ quiet: true });

const day = 86_400_000;
const now = Date.now();
const daysAgo = (days: number) => new Date(now - days * day);
const email = (alias: string) => `${alias}@demo.fixgrid.test`;

async function seed() {
  const url = new URL(process.env.DATABASE_URL || 'file:///missing');
  const target = process.env.FIXGRID_TEST_DB === '1' ? '/fixgrid_test' : '/fixgrid';
  if (
    process.env.AUTH_MODE !== 'local' ||
    process.env.NODE_ENV === 'production' ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1'].includes(url.hostname) ||
    url.pathname !== target ||
    url.searchParams.has('host')
  ) {
    throw new Error('Demo data is restricted to local development databases named fixgrid.');
  }

  const password = process.env.DEMO_PASSWORD;
  const adminPassword = process.env.DEMO_ADMIN_PASSWORD;
  if (
    !password ||
    !adminPassword ||
    Math.min(password.length, adminPassword.length) < 16 ||
    Math.max(password.length, adminPassword.length) > 100 ||
    password === adminPassword
  ) {
    throw new Error(
      'Set distinct DEMO_PASSWORD and DEMO_ADMIN_PASSWORD values of 16–100 characters.',
    );
  }

  const users = [
    ['customer', 'Asha Rao', 'CUSTOMER'],
    ['customer2', 'Rishi Jain', 'CUSTOMER'],
    ['technician', 'Kavya Shah', 'TECHNICIAN'],
    ['technician2', 'Aman Joshi', 'TECHNICIAN'],
    ['admin', 'Demo administrator', 'ADMIN'],
  ] as const;

  // Do the expensive hashing before borrowing a database connection.
  const hashes = new Map(
    await Promise.all(
      users.map(
        async ([alias, , role]) =>
          [alias, await hashPassword(role === 'ADMIN' ? adminPassword : password)] as const,
      ),
    ),
  );

  await db.$transaction(
    async (tx) => {
      const existing = await tx.user.findMany({
        where: { email: { in: users.map(([alias]) => email(alias)) } },
      });
      if (existing.length) {
        if (existing.length === users.length && existing.every((user) => user.demo)) {
          console.log('Demo accounts already exist. No data or credentials changed.');
          return;
        }
        throw new Error('A demo email address is already in use. No changes made.');
      }
      const create = (alias: (typeof users)[number][0], name: string, role: Role) =>
        tx.user.create({
          data: {
            email: email(alias),
            role,
            demo: true,
            passwordHash: hashes.get(alias)!,
            profile: { create: { name, location: 'Bengaluru' } },
            createdAt: daysAgo(180),
          },
        });
      const [customer, other, tech, otherTech, admin] = await Promise.all(
        users.map(([alias, name, role]) => create(alias, name, role)),
      );
      await tx.deviceCategory.createMany({
        data: [{ type: 'LAPTOP' }, { type: 'SMARTPHONE' }],
        skipDuplicates: true,
      });
      const [battery, display] = await Promise.all(
        ['Battery', 'Display'].map((name) =>
          tx.repairCategory.upsert({ where: { name }, create: { name }, update: {} }),
        ),
      );

      async function shop(name: string, location: string, userId: string, approved: boolean) {
        const status = approved ? 'APPROVED' : 'PENDING';
        const result = await tx.repairShop.create({
          data: {
            name: `${name} (Demo)`,
            location,
            address: `Unit 12, Example Arcade, ${location}`,
            phone: '0000000000',
            description:
              'Fictional service centre for phone and laptop battery and display repairs.',
            status,
            deviceTypes: ['SMARTPHONE', 'LAPTOP'],
            categories: { connect: [{ id: battery.id }, { id: display.id }] },
            members: { create: { userId } },
            verifications: {
              create: {
                status,
                details: 'Fictional shop registration for a local demonstration.',
                ...(approved ? { reviewerId: admin.id, reason: 'Demo records reviewed.' } : {}),
                createdAt: daysAgo(160),
              },
            },
            createdAt: daysAgo(160),
          },
        });
        if (approved)
          await tx.auditLog.create({
            data: {
              actorId: admin.id,
              action: 'APPROVED',
              entity: 'RepairShop',
              entityId: result.id,
              reason: 'Demo records reviewed.',
              createdAt: daysAgo(160),
            },
          });
        return result;
      }
      const primary = await shop('Circuit House', 'Indiranagar, Bengaluru', tech.id, true);
      await shop('Kite Electronics', 'Aundh, Pune', otherTech.id, false);

      const model = (type: 'SMARTPHONE' | 'LAPTOP', brand: string, model: string) =>
        tx.deviceModel.upsert({
          where: { type_brand_model: { type, brand, model } },
          create: { type, brand, model },
          update: {},
        });
      const [redmi, galaxy, lenovo, dell] = await Promise.all([
        model('SMARTPHONE', 'Xiaomi', 'Redmi Note 12'),
        model('SMARTPHONE', 'Samsung', 'Galaxy A54'),
        model('LAPTOP', 'Lenovo', 'ThinkPad E14'),
        model('LAPTOP', 'Dell', 'Inspiron 15 3520'),
      ]);
      const device = (modelId: string, userId: string, ageDays: number) =>
        tx.device.create({
          data: {
            userId,
            modelId,
            condition: 'Good',
            purchaseDate: daysAgo(ageDays),
            createdAt: daysAgo(150),
          },
        });
      const [phone, laptop, secondPhone] = await Promise.all([
        device(redmi.id, customer.id, 740),
        device(lenovo.id, customer.id, 650),
        device(galaxy.id, other.id, 520),
      ]);

      const part = (name: string, sku: string, modelId: string, unitCost: number, onHand: number) =>
        tx.inventoryPart.create({
          data: {
            shopId: primary.id,
            sku,
            name,
            unitCost,
            onHand,
            supplierRef: 'Demo stock register',
            compatibility: { create: { modelId } },
            createdAt: daysAgo(145),
            movements: {
              create: {
                actorId: tech.id,
                type: 'ADJUST',
                quantity: onHand,
                createdAt: daysAgo(145),
              },
            },
          },
        });
      const [redmiPack, displayPanel, galaxyPack] = await Promise.all([
        part('Note 12 battery', 'XM-BAT-12', redmi.id, 125000, 7),
        part('14-inch IPS panel', 'LN-IPS-14', lenovo.id, 525000, 3),
        part('A54 battery', 'SG-BAT-54', galaxy.id, 160000, 2),
        part('41 Wh battery', 'DL-BAT-41', dell.id, 300000, 5),
      ]);

      async function scenario(
        device: Device,
        item: InventoryPart,
        days: number,
        status: 'COMPLETED' | 'QUOTE_PENDING' | 'IN_REPAIR' | 'SUBMITTED',
      ) {
        const isDisplay = item.id === displayPanel.id;
        const userId = device.userId;
        const ordered: RepairStatus[] = [
          'SUBMITTED',
          'UNDER_REVIEW',
          'DIAGNOSED',
          'QUOTE_PENDING',
          'QUOTE_ACCEPTED',
          'IN_REPAIR',
          'QUALITY_CHECK',
          'READY_FOR_HANDOVER',
          'COMPLETED',
        ];
        const history = ordered.slice(0, ordered.indexOf(status) + 1);
        const at = (step: number) => new Date(daysAgo(days).getTime() + step * 3_600_000);
        const request = await tx.repairRequest.create({
          data: {
            userId,
            deviceId: device.id,
            shopId: primary.id,
            categoryId: isDisplay ? display.id : battery.id,
            status,
            symptoms: isDisplay
              ? 'The screen flickers when I move the lid.'
              : 'Battery runs out in under an hour.',
            createdAt: at(0),
            updatedAt: at(history.length - 1),
            version: history.length - 1,
            history: {
              create: history.map((toStatus, i) => ({
                actorId: i === 0 || i === 4 ? userId : tech.id,
                fromStatus: history[i - 1],
                toStatus,
                createdAt: at(i),
              })),
            },
          },
        });
        const requestId = request.id;
        const title = {
          COMPLETED: 'Repair completed',
          QUOTE_PENDING: 'Quote received',
          IN_REPAIR: 'Repair started',
          SUBMITTED: 'Repair submitted',
        }[status];
        await tx.notification.create({
          data: {
            requestId,
            userId,
            title,
            message: `Demo · ${item.name} at ${primary.name}`,
            createdAt: at(history.length - 1),
          },
        });
        if (status === 'SUBMITTED') {
          await tx.notification.create({
            data: {
              requestId,
              userId: tech.id,
              title: 'New request',
              message: 'Demo · Review the reported battery issue.',
              createdAt: at(0),
            },
          });
          return;
        }
        const technicianId = tech.id;
        await tx.diagnosis.create({
          data: {
            requestId,
            technicianId,
            createdAt: at(2),
            findings: isDisplay
              ? 'Demo finding · Display panel failed the bench test.'
              : 'Demo finding · Battery capacity is below its rated value.',
          },
        });
        const pending = status === 'QUOTE_PENDING';
        const terms =
          'Demo terms · Covers defects in the fitted part for normal use. Excludes accidental damage.';
        const quote = (laborCost: number, warrantyDays: number, estimatedDays: number) =>
          tx.repairQuote.create({
            data: {
              requestId,
              technicianId,
              status: pending ? 'PENDING' : 'ACCEPTED',
              laborCost,
              additionalCost: 0,
              partsCost: item.unitCost,
              totalCost: item.unitCost + laborCost,
              estimatedDays,
              expectedLifeMonths: 18,
              warrantyDays,
              warrantyTerms: terms,
              notes: 'Demonstration only. All quoted prices are fictional.',
              expiresAt: new Date(at(3).getTime() + 14 * day),
              createdAt: at(3),
              items: {
                create: { partId: item.id, name: item.name, quantity: 1, unitCost: item.unitCost },
              },
            },
          });
        const offer = await quote(isDisplay ? 95000 : 45000, 90, 2);
        if (pending) {
          await quote(125000, 180, 1);
          return;
        }

        const done = status === 'COMPLETED';
        const job = await tx.repairJob.create({
          data: { requestId, quoteId: offer.id, createdAt: at(4) },
        });
        const jobId = job.id,
          partId = item.id;
        await tx.inventoryReservation.create({
          data: {
            jobId,
            partId,
            quantity: 1,
            status: done ? 'CONSUMED' : 'RESERVED',
            createdAt: at(4),
          },
        });
        await tx.inventoryMovement.create({
          data: { jobId, partId, quantity: 1, type: 'RESERVE', actorId: userId, createdAt: at(4) },
        });
        if (!done) {
          await tx.inventoryPart.update({
            where: { id: partId },
            data: { reserved: { increment: 1 } },
          });
          return;
        }
        await tx.inventoryPart.update({
          where: { id: partId },
          data: { consumed: { increment: 1 }, onHand: { decrement: 1 } },
        });
        await tx.inventoryMovement.create({
          data: { jobId, partId, quantity: 1, type: 'CONSUME', actorId: tech.id, createdAt: at(6) },
        });
        await tx.repairPartUsed.create({ data: { jobId, partId, quantity: 1, createdAt: at(6) } });
        await tx.serviceRecord.create({
          data: {
            jobId,
            technicianId,
            workPerformed: 'Demo · Replaced the battery and tested charging.',
            finalCost: offer.totalCost,
            completedAt: at(8),
            createdAt: at(8),
            warranty: {
              create: {
                durationDays: offer.warrantyDays,
                terms,
                startDate: at(8),
                endDate: new Date(at(8).getTime() + offer.warrantyDays * day),
                createdAt: at(8),
              },
            },
          },
        });
        await tx.review.create({
          data: {
            jobId,
            userId,
            shopId: primary.id,
            rating: days > 90 ? 4 : 5,
            createdAt: at(24),
            comment:
              days > 90
                ? 'Demo review · The technician explained the battery test.'
                : 'Demo review · The final cost matched the estimate.',
          },
        });
      }
      await scenario(secondPhone, galaxyPack, 120, 'COMPLETED');
      await scenario(phone, redmiPack, 84, 'COMPLETED');
      await scenario(secondPhone, galaxyPack, 3, 'IN_REPAIR');
      await scenario(laptop, displayPanel, 1, 'QUOTE_PENDING');
      await scenario(phone, redmiPack, 0, 'SUBMITTED');
      console.log(
        'Prepared fictional users, shops, requests, stock, warranties and verified reviews.',
      );
    },
    { timeout: 20_000 },
  );
}

try {
  await seed();
} catch (error) {
  // Never print ORM query parameters, password hashes, or connection URLs.
  console.error(
    error instanceof Error && error.name === 'Error'
      ? error.message
      : 'Demo seed failed. Check local database configuration and migrations.',
  );
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
