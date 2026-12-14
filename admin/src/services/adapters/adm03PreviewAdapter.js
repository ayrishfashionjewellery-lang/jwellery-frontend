import { ApiClientError } from '@jewellery/shared/api';
import { ERROR_CODES } from '@jewellery/shared/constants';

import {
  PREVIEW_ACCESS_AUDIT,
  PREVIEW_CUSTOMERS,
  PREVIEW_DISCOUNTS,
  PREVIEW_INVITATIONS,
  PREVIEW_STAFF,
} from '../../data/adm03PreviewFixtures.js';
import { getProposedRoleLabel, PROPOSED_ROLES, sanitizeCustomerRecord } from './adm03Roles.js';

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function derivePreviewDiscountStatus(d, now = Date.now()) {
  if (d.archived) return 'archived';
  if (!d.enabled) return 'disabled';
  const startMs = d.startsAt ? new Date(d.startsAt).getTime() : 0;
  const endMs = d.endsAt ? new Date(d.endsAt).getTime() : Infinity;
  if (Number.isFinite(startMs) && now < startMs) return 'scheduled';
  if (Number.isFinite(endMs) && now > endMs) return 'expired';
  return 'active';
}

/**
 * Development & visual-review preview adapter for ADM-03 Business Management.
 *
 * Uses local synthetic fixtures only. Never marks mutations as persisted to MongoDB.
 */
export function createAdm03PreviewAdapter() {
  const customers = clone(PREVIEW_CUSTOMERS);
  const discounts = clone(PREVIEW_DISCOUNTS);
  const staff = clone(PREVIEW_STAFF);
  const invitations = clone(PREVIEW_INVITATIONS);
  const audit = clone(PREVIEW_ACCESS_AUDIT);

  return {
    mode: 'preview',
    isPreview: true,
    capabilities: Object.freeze({
      customersDirectory: true,
      customerAccountLifecycle: false,
      customerNotes: false,
      discountsDirectory: true,
      discountsWrite: true,
      staffDirectory: true,
      staffMutations: false,
    }),

    async listCustomers({
      q = '',
      status = '',
      dateWindow = '',
      registeredFrom = '',
      registeredTo = '',
      sort = 'spent',
      dir = 'desc',
      page = 1,
      pageSize = 10,
    } = {}) {
      const now = Date.now();
      const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;
      const summary = {
        totalCustomers: customers.length,
        newCustomers30d: customers.filter(
          (c) => new Date(c.registeredAt).getTime() >= thirtyDaysAgo,
        ).length,
        activeCustomers: customers.filter((c) => c.status === 'active').length,
        returningCustomers: customers.filter((c) => c.orderCount >= 2).length,
      };

      const query = String(q).trim().toLowerCase();
      let minMs = null;
      let maxMs = null;
      if (dateWindow === '7d') minMs = now - 7 * 24 * 60 * 60 * 1000;
      else if (dateWindow === '30d') minMs = thirtyDaysAgo;
      else if (dateWindow === '90d') minMs = now - 90 * 24 * 60 * 60 * 1000;
      else if (dateWindow === 'custom') {
        if (registeredFrom) minMs = new Date(`${registeredFrom}T00:00:00`).getTime();
        if (registeredTo) maxMs = new Date(`${registeredTo}T23:59:59.999`).getTime();
      }

      const filtered = customers
        .filter((c) => {
          if (status && c.status !== status) return false;
          const regMs = new Date(c.registeredAt).getTime();
          if (minMs !== null && Number.isFinite(minMs) && regMs < minMs) return false;
          if (maxMs !== null && Number.isFinite(maxMs) && regMs > maxMs) return false;
          if (query) {
            const hay = `${c.fullName} ${c.email} ${c.phone} ${c.id}`.toLowerCase();
            if (!hay.includes(query)) return false;
          }
          return true;
        })
        .sort((a, b) => {
          const mod = dir === 'asc' ? 1 : -1;
          if (sort === 'name') return a.fullName.localeCompare(b.fullName) * mod;
          if (sort === 'orders') return (a.orderCount - b.orderCount) * mod;
          if (sort === 'registered') {
            return (new Date(a.registeredAt).getTime() - new Date(b.registeredAt).getTime()) * mod;
          }
          return (a.totalSpentPaise - b.totalSpentPaise) * mod;
        });

      const boundedSize = Math.min(48, Math.max(1, Number(pageSize) || 10));
      const totalItems = filtered.length;
      const totalPages = Math.max(1, Math.ceil(totalItems / boundedSize));
      const safePage = Math.min(totalPages, Math.max(1, Number(page) || 1));
      const start = (safePage - 1) * boundedSize;

      return {
        items: filtered.slice(start, start + boundedSize).map((c) =>
          sanitizeCustomerRecord({
            id: c.id,
            fullName: c.fullName,
            email: c.email,
            phone: c.phone,
            status: c.status,
            emailVerified: c.emailVerified,
            registeredAt: c.registeredAt,
            orderCount: c.orderCount,
            totalSpentPaise: c.totalSpentPaise,
            lastOrderAt: c.lastOrderAt,
          }),
        ),
        summary,
        meta: {
          page: safePage,
          pageSize: boundedSize,
          totalItems,
          totalPages,
          hasNextPage: safePage < totalPages,
        },
        isPreview: true,
      };
    },

    async getCustomer(customerId) {
      const found = customers.find((c) => c.id === customerId);
      if (!found) {
        throw new ApiClientError({
          message: 'Customer account not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      }
      return {
        customer: sanitizeCustomerRecord(clone(found)),
        isPreview: true,
      };
    },

    async updateCustomerAccount(customerId, { status, notes } = {}) {
      const idx = customers.findIndex((c) => c.id === customerId);
      if (idx === -1) {
        throw new ApiClientError({
          message: 'Customer account not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      }
      if (status !== undefined) customers[idx].status = status;
      if (notes !== undefined) customers[idx].notes = String(notes).trim();
      return {
        customer: sanitizeCustomerRecord(clone(customers[idx])),
        isPreviewMutation: true,
      };
    },

    async listDiscounts({
      q = '',
      status = '',
      discountType = '',
      sort = 'updated',
      page = 1,
      pageSize = 10,
    } = {}) {
      const normalized = discounts.map((d) => ({
        ...d,
        status: derivePreviewDiscountStatus(d),
      }));

      const summary = {
        totalPromotions: normalized.filter((d) => d.status !== 'archived').length,
        activePromotions: normalized.filter((d) => d.status === 'active').length,
        scheduledPromotions: normalized.filter((d) => d.status === 'scheduled').length,
        expiredPromotions: normalized.filter((d) => d.status === 'expired').length,
      };

      const query = String(q).trim().toLowerCase();
      const filtered = normalized
        .filter((d) => {
          if (status && d.status !== status) return false;
          if (!status && d.status === 'archived') return false;
          if (discountType && d.discountType !== discountType) return false;
          if (
            query &&
            !`${d.code} ${d.name} ${d.description || ''}`.toLowerCase().includes(query)
          ) {
            return false;
          }
          return true;
        })
        .sort((a, b) => {
          if (sort === 'code') return a.code.localeCompare(b.code);
          if (sort === 'usage') return (b.usageCount || 0) - (a.usageCount || 0);
          if (sort === 'expiry') {
            return new Date(a.endsAt || 0).getTime() - new Date(b.endsAt || 0).getTime();
          }
          return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
        });

      const boundedSize = Math.min(48, Math.max(1, Number(pageSize) || 10));
      const totalItems = filtered.length;
      const totalPages = Math.max(1, Math.ceil(totalItems / boundedSize));
      const safePage = Math.min(totalPages, Math.max(1, Number(page) || 1));
      const start = (safePage - 1) * boundedSize;

      return {
        items: clone(filtered.slice(start, start + boundedSize)),
        summary,
        meta: {
          page: safePage,
          pageSize: boundedSize,
          totalItems,
          totalPages,
          hasNextPage: safePage < totalPages,
        },
        isPreview: true,
      };
    },

    async getDiscount(discountId) {
      const found = discounts.find((d) => d.id === discountId);
      if (!found) {
        throw new ApiClientError({
          message: 'Discount promotion not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      }
      return {
        discount: clone({ ...found, status: derivePreviewDiscountStatus(found) }),
        isPreview: true,
      };
    },

    async saveDiscount(input, { isNew = false, existingId = null } = {}) {
      const cleanCode = String(input.code || '')
        .trim()
        .toUpperCase();
      const duplicate = discounts.find(
        (d) => d.code === cleanCode && !d.archived && d.id !== existingId,
      );
      if (duplicate) {
        throw new ApiClientError({
          message: `Coupon code "${cleanCode}" is already used by another promotion.`,
          status: 409,
          code: 'DUPLICATE_COUPON_CODE',
        });
      }

      const nowIso = new Date().toISOString();
      if (isNew) {
        const record = {
          id: `disc-${Date.now().toString(36)}`,
          name: String(input.name || '').trim(),
          code: cleanCode,
          description: String(input.description || '').trim(),
          discountType: input.discountType,
          discountValue: Number(input.discountValue),
          maxDiscountPaise: input.maxDiscountPaise ?? null,
          minOrderPaise: Number(input.minOrderPaise) || 0,
          applicabilityScope: input.applicabilityScope || 'all',
          productIds: input.productIds || [],
          categorySlugs: input.categorySlugs || [],
          collectionSlugs: input.collectionSlugs || [],
          customerEligibility: input.customerEligibility || 'all',
          selectedCustomerIds: input.selectedCustomerIds || [],
          usageLimit: input.usageLimit ?? null,
          perCustomerLimit: input.perCustomerLimit ?? null,
          usageCount: 0,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          enabled: input.enabled !== false,
          archived: false,
          updatedAt: nowIso,
        };
        record.status = derivePreviewDiscountStatus(record);
        discounts.unshift(record);
        return { discount: clone(record), isPreviewMutation: true };
      }

      const idx = discounts.findIndex((d) => d.id === existingId);
      if (idx === -1) {
        throw new ApiClientError({
          message: 'Discount promotion not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      }
      if (discounts[idx].archived) {
        throw new ApiClientError({
          message: 'Archived promotions are read-only.',
          status: 409,
          code: 'ARCHIVED_RECORD',
        });
      }
      const next = {
        ...discounts[idx],
        ...input,
        code: cleanCode,
        updatedAt: nowIso,
      };
      next.status = derivePreviewDiscountStatus(next);
      discounts[idx] = next;
      return { discount: clone(next), isPreviewMutation: true };
    },

    async toggleDiscountEnabled(discountId, enabled) {
      const idx = discounts.findIndex((d) => d.id === discountId);
      if (idx === -1) {
        throw new ApiClientError({
          message: 'Discount promotion not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      }
      discounts[idx].enabled = Boolean(enabled);
      discounts[idx].updatedAt = new Date().toISOString();
      discounts[idx].status = derivePreviewDiscountStatus(discounts[idx]);
      return { discount: clone(discounts[idx]), isPreviewMutation: true };
    },

    async archiveDiscount(discountId) {
      const idx = discounts.findIndex((d) => d.id === discountId);
      if (idx === -1) {
        throw new ApiClientError({
          message: 'Discount promotion not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      }
      discounts[idx].archived = true;
      discounts[idx].enabled = false;
      discounts[idx].updatedAt = new Date().toISOString();
      discounts[idx].status = 'archived';
      return { discount: clone(discounts[idx]), isPreviewMutation: true };
    },

    async listAccessData() {
      return {
        staff: clone(staff),
        invitations: clone(invitations),
        audit: clone(audit),
        isPreview: true,
      };
    },

    async inviteStaff({ fullName, identifier, role }) {
      const cleanId = String(identifier || '')
        .trim()
        .toLowerCase();
      const cleanName = String(fullName || '').trim();
      if (!cleanName || !cleanId || !PROPOSED_ROLES.some((r) => r.id === role)) {
        throw new ApiClientError({
          message: 'Provide staff full name, email/username, and a valid proposed role.',
          status: 400,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }
      if (staff.some((s) => s.identifier.toLowerCase() === cleanId && s.status === 'active')) {
        throw new ApiClientError({
          message: 'An active staff account already exists for this identifier.',
          status: 409,
          code: 'STAFF_EXISTS',
        });
      }
      const now = Date.now();
      const inv = {
        id: `inv-${now.toString(36)}`,
        fullName: cleanName,
        identifier: cleanId,
        role,
        status: 'pending',
        createdAt: new Date(now).toISOString(),
        expiresAt: new Date(now + 72 * 60 * 60 * 1000).toISOString(),
      };
      invitations.unshift(inv);
      audit.unshift({
        id: `aud-${now.toString(36)}`,
        action: 'STAFF_INVITED',
        summary: `Preview: Invited ${cleanName} as ${getProposedRoleLabel(role)}`,
        actor: 'operator@ayra.test',
        target: cleanId,
        occurredAt: new Date(now).toISOString(),
        outcome: 'success',
      });
      return { invitation: clone(inv), isPreviewMutation: true };
    },

    async updateStaffMember(staffId, { role, status, confirmSelfChange = false } = {}) {
      const idx = staff.findIndex((s) => s.id === staffId);
      if (idx === -1) {
        throw new ApiClientError({
          message: 'Staff account not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      }
      const target = staff[idx];
      const activeOwners = staff.filter((s) => s.role === 'store_owner' && s.status === 'active');
      const isLastOwner =
        target.role === 'store_owner' && target.status === 'active' && activeOwners.length <= 1;

      if (role && role !== target.role) {
        if (isLastOwner && role !== 'store_owner') {
          throw new ApiClientError({
            message: 'Cannot demote the last active Store Owner. Assign another Store Owner first.',
            status: 409,
            code: 'LAST_OWNER_PROTECTED',
          });
        }
        if (target.isCurrentOperator && !confirmSelfChange) {
          throw new ApiClientError({
            message: 'Confirm changing your own Store Owner role before applying.',
            status: 400,
            code: 'CONFIRM_SELF_CHANGE',
          });
        }
        target.role = role;
        audit.unshift({
          id: `aud-${Date.now().toString(36)}`,
          action: 'ROLE_UPDATED',
          summary: `Preview: Changed ${target.fullName} role to ${getProposedRoleLabel(role)}`,
          actor: 'operator@ayra.test',
          target: target.identifier,
          occurredAt: new Date().toISOString(),
          outcome: 'success',
        });
      }

      if (status && status !== target.status) {
        if (isLastOwner && status === 'inactive') {
          throw new ApiClientError({
            message: 'Cannot deactivate the last active Store Owner.',
            status: 409,
            code: 'LAST_OWNER_PROTECTED',
          });
        }
        if (target.isCurrentOperator && status === 'inactive' && !confirmSelfChange) {
          throw new ApiClientError({
            message:
              'The current administrator account cannot be deactivated without another active owner.',
            status: 409,
            code: 'SELF_LOCKOUT_PREVENTED',
          });
        }
        target.status = status;
        audit.unshift({
          id: `aud-${Date.now().toString(36)}`,
          action: status === 'inactive' ? 'ACCOUNT_DEACTIVATED' : 'ACCOUNT_REACTIVATED',
          summary: `Preview: ${status === 'inactive' ? 'Deactivated' : 'Reactivated'} ${target.fullName}`,
          actor: 'operator@ayra.test',
          target: target.identifier,
          occurredAt: new Date().toISOString(),
          outcome: 'success',
        });
      }

      return { member: clone(target), isPreviewMutation: true };
    },

    async resendStaffInvitation(invId) {
      const idx = invitations.findIndex((i) => i.id === invId);
      if (idx === -1) {
        throw new ApiClientError({
          message: 'Invitation not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      }
      const now = Date.now();
      invitations[idx].createdAt = new Date(now).toISOString();
      invitations[idx].expiresAt = new Date(now + 72 * 60 * 60 * 1000).toISOString();
      audit.unshift({
        id: `aud-${now.toString(36)}`,
        action: 'INVITATION_RESENT',
        summary: `Preview: Resent invitation to ${invitations[idx].fullName}`,
        actor: 'operator@ayra.test',
        target: invitations[idx].identifier,
        occurredAt: new Date(now).toISOString(),
        outcome: 'success',
      });
      return { invitation: clone(invitations[idx]), isPreviewMutation: true };
    },

    async revokeStaffInvitation(invId) {
      const idx = invitations.findIndex((i) => i.id === invId);
      if (idx === -1) {
        throw new ApiClientError({
          message: 'Invitation not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      }
      const [removed] = invitations.splice(idx, 1);
      audit.unshift({
        id: `aud-${Date.now().toString(36)}`,
        action: 'INVITATION_REVOKED',
        summary: `Preview: Revoked invitation for ${removed.fullName}`,
        actor: 'operator@ayra.test',
        target: removed.identifier,
        occurredAt: new Date().toISOString(),
        outcome: 'success',
      });
      return { invitation: clone(removed), isPreviewMutation: true };
    },
  };
}
