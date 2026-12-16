import { Controller, Delete, Get, NotFoundException, UseGuards } from '@nestjs/common';
import { maskPhone } from '@paramkirana/shared';
import { appLogger } from '../logger';
import { PrismaService } from '../prisma.service';
import { CurrentUser, JwtAuthGuard } from './auth.guard';
import type { AccessTokenPayload } from './jwt.service';

@Controller('api/v1/me')
@UseGuards(JwtAuthGuard)
export class MeController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('data-export')
  async exportPersonalData(@CurrentUser() actor: AccessTokenPayload) {
    const exportedAtUtc = new Date().toISOString();

    const payload = await this.prisma.withSystem(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: actor.sub },
        select: {
          id: true,
          phone: true,
          name: true,
          role: true,
          isAgeVerified18: true,
          createdAt: true,
          deletedAt: true,
        },
      });

      if (!user || user.deletedAt !== null) {
        return null;
      }

      const [consents, addresses, ownedStores, customerOrders] = await Promise.all([
        tx.consentRecord.findMany({
          where: { userId: user.id },
          orderBy: { recordedAt: 'desc' },
          select: {
            id: true,
            purpose: true,
            version: true,
            language: true,
            granted: true,
            recordedAt: true,
          },
        }),
        tx.customerAddress.findMany({
          where: { userId: user.id },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            label: true,
            addressLine: true,
            landmark: true,
            pincode: true,
            isDefault: true,
            createdAt: true,
          },
        }),
        tx.store.findMany({
          where: { ownerUserId: user.id },
          select: {
            id: true,
            slug: true,
            name: true,
            vertical: true,
            status: true,
            addressLine: true,
            city: true,
            pincode: true,
            upiId: true,
            fssaiNumber: true,
            createdAt: true,
          },
        }),
        tx.order.findMany({
          where: { customerUserId: user.id },
          orderBy: { placedAt: 'desc' },
          take: 100,
          select: {
            id: true,
            orderNumber: true,
            status: true,
            totalPaise: true,
            fulfillmentType: true,
            placedAt: true,
          },
        }),
      ]);

      return {
        exportedAtUtc,
        user: {
          id: user.id,
          role: user.role,
          name: user.name,
          phoneMasked: maskPhone(user.phone),
          isAgeVerified18: user.isAgeVerified18,
          createdAt: user.createdAt.toISOString(),
        },
        consents: consents.map((c) => ({
          ...c,
          recordedAt: c.recordedAt.toISOString(),
        })),
        addresses: addresses.map((a) => ({
          ...a,
          createdAt: a.createdAt.toISOString(),
        })),
        ownedStores: ownedStores.map((s) => ({
          ...s,
          createdAt: s.createdAt.toISOString(),
        })),
        customerOrders: customerOrders.map((o) => ({
          ...o,
          placedAt: o.placedAt.toISOString(),
        })),
      };
    });

    if (!payload) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Account not found.' });
    }

    appLogger.info({ event: 'dpdp_data_exported', userId: actor.sub }, 'Exported DPDP user data');
    return payload;
  }

  @Delete('account')
  async deleteAccount(@CurrentUser() actor: AccessTokenPayload) {
    const now = new Date();

    const result = await this.prisma.withSystem(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: actor.sub },
        select: { id: true, deletedAt: true },
      });

      if (!user) {
        return null;
      }

      if (user.deletedAt !== null) {
        return {
          deleted: true,
          deletedAt: user.deletedAt.toISOString(),
          anonymized: true,
          sessionsRevoked: true,
        };
      }

      // Anonymize personal identifiers while preserving referential integrity for historical orders.
      await tx.user.update({
        where: { id: user.id },
        data: {
          deletedAt: now,
          name: null,
          phone: `deleted:${user.id}`,
        },
      });

      await tx.customerAddress.deleteMany({
        where: { userId: user.id },
      });

      await tx.refreshSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now, fcmToken: null },
      });

      const ownedStores = await tx.store.findMany({
        where: { ownerUserId: user.id },
        select: { id: true, status: true },
      });

      for (const store of ownedStores) {
        await tx.store.update({
          where: { id: store.id },
          data: {
            isOpenNow: false,
            status: 'SUSPENDED',
          },
        });
        await tx.auditLog.create({
          data: {
            storeId: store.id,
            actorUserId: user.id,
            actorType: 'OWNER',
            action: 'DPDP_ACCOUNT_DELETED',
            entityType: 'Store',
            entityId: store.id,
            beforeJson: { status: store.status },
            afterJson: { status: 'SUSPENDED', isOpenNow: false },
          },
        });
      }

      return {
        deleted: true,
        deletedAt: now.toISOString(),
        anonymized: true,
        sessionsRevoked: true,
      };
    });

    if (!result) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Account not found.' });
    }

    appLogger.info(
      { event: 'dpdp_account_deleted', userId: actor.sub },
      'Processed DPDP account deletion and session revocation',
    );
    return result;
  }
}
