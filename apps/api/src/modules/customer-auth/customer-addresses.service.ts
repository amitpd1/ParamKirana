import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { CreateCustomerAddressInput } from '@paramkirana/shared';
import type { AccessTokenPayload } from '../../common/auth/jwt.service';
import { appLogger } from '../../common/logger';
import { PrismaService } from '../../common/prisma.service';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_ADDRESSES_PER_USER = 20;

export interface CustomerAddressView {
  id: string;
  label: string;
  addressLine: string;
  landmark: string;
  pincode: string;
  lat: number | null;
  lng: number | null;
  isDefault: boolean;
  createdAt: string;
}

@Injectable()
export class CustomerAddressesService {
  constructor(private readonly prisma: PrismaService) {}

  async listAddresses(actor: AccessTokenPayload): Promise<{ addresses: CustomerAddressView[] }> {
    const rows = await this.prisma.withSystem(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: actor.sub },
        select: { id: true, deletedAt: true },
      });
      if (!user || user.deletedAt !== null) {
        throw new UnauthorizedException({
          code: 'ACCOUNT_NOT_ACTIVE',
          message: 'Account is not active.',
        });
      }

      return tx.customerAddress.findMany({
        where: { userId: actor.sub },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
        select: {
          id: true,
          label: true,
          addressLine: true,
          landmark: true,
          pincode: true,
          lat: true,
          lng: true,
          isDefault: true,
          createdAt: true,
        },
      });
    });

    return {
      addresses: rows.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  async createAddress(
    actor: AccessTokenPayload,
    input: CreateCustomerAddressInput,
  ): Promise<{ address: CustomerAddressView }> {
    const created = await this.prisma.withSystem(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: actor.sub },
        select: { id: true, deletedAt: true },
      });
      if (!user || user.deletedAt !== null) {
        throw new UnauthorizedException({
          code: 'ACCOUNT_NOT_ACTIVE',
          message: 'Account is not active.',
        });
      }

      const existingCount = await tx.customerAddress.count({
        where: { userId: actor.sub },
      });
      if (existingCount >= MAX_ADDRESSES_PER_USER) {
        throw new BadRequestException({
          code: 'ADDRESS_LIMIT_REACHED',
          message: `You can save up to ${MAX_ADDRESSES_PER_USER} addresses.`,
        });
      }

      const shouldBeDefault = input.isDefault || existingCount === 0;
      if (shouldBeDefault) {
        await tx.customerAddress.updateMany({
          where: { userId: actor.sub, isDefault: true },
          data: { isDefault: false },
        });
      }

      return tx.customerAddress.create({
        data: {
          userId: actor.sub,
          label: input.label,
          addressLine: input.addressLine,
          landmark: input.landmark,
          pincode: input.pincode,
          lat: input.lat ?? null,
          lng: input.lng ?? null,
          isDefault: shouldBeDefault,
        },
        select: {
          id: true,
          label: true,
          addressLine: true,
          landmark: true,
          pincode: true,
          lat: true,
          lng: true,
          isDefault: true,
          createdAt: true,
        },
      });
    });

    appLogger.info(
      { event: 'customer_address_created', userId: actor.sub, addressId: created.id },
      'Customer address saved',
    );

    return {
      address: {
        ...created,
        createdAt: created.createdAt.toISOString(),
      },
    };
  }

  async deleteAddress(
    actor: AccessTokenPayload,
    addressId: string,
  ): Promise<{ deleted: true; addressId: string }> {
    if (!UUID_REGEX.test(addressId)) {
      throw new BadRequestException({
        code: 'INVALID_ADDRESS_ID',
        message: 'Invalid address identifier.',
      });
    }

    await this.prisma.withSystem(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: actor.sub },
        select: { id: true, deletedAt: true },
      });
      if (!user || user.deletedAt !== null) {
        throw new UnauthorizedException({
          code: 'ACCOUNT_NOT_ACTIVE',
          message: 'Account is not active.',
        });
      }

      const target = await tx.customerAddress.findFirst({
        where: { id: addressId, userId: actor.sub },
        select: { id: true, isDefault: true },
      });

      if (!target) {
        throw new NotFoundException({
          code: 'ADDRESS_NOT_FOUND',
          message: 'Address not found.',
        });
      }

      await tx.customerAddress.delete({
        where: { id: target.id },
      });

      if (target.isDefault) {
        const nextDefault = await tx.customerAddress.findFirst({
          where: { userId: actor.sub },
          orderBy: { createdAt: 'desc' },
          select: { id: true },
        });
        if (nextDefault) {
          await tx.customerAddress.update({
            where: { id: nextDefault.id },
            data: { isDefault: true },
          });
        }
      }
    });

    appLogger.info(
      { event: 'customer_address_deleted', userId: actor.sub, addressId },
      'Customer address deleted',
    );

    return { deleted: true, addressId };
  }
}
