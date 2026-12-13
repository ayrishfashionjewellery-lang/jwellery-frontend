import { ApiClientError } from '@jewellery/shared/api';
import { ERROR_CODES } from '@jewellery/shared/constants';

function unsupportedError(message) {
  return new ApiClientError({
    message,
    status: 503,
    code: ERROR_CODES.SERVICE_UNAVAILABLE || 'SERVICE_UNAVAILABLE',
  });
}

/**
 * Live ADM-03 Business Management API Adapter (Fail-Closed).
 *
 * Zero synthetic fixtures are imported or bundled. Until Codex implements the approved
 * ADM-03 backend endpoints, all reads and writes fail closed and report unavailability.
 */
export function createAdm03ApiAdapter() {
  return {
    mode: 'api',
    isPreview: false,
    capabilities: Object.freeze({
      customersDirectory: false,
      customerAccountLifecycle: false,
      customerNotes: false,
      discountsDirectory: false,
      discountsWrite: false,
      staffDirectory: false,
      staffMutations: false,
    }),

    async listCustomers() {
      throw unsupportedError(
        'Customer directory endpoints are not connected yet. No customer accounts are exposed.',
      );
    },

    async getCustomer() {
      throw unsupportedError(
        'Customer detail endpoints are not connected yet. Account records remain unavailable.',
      );
    },

    async updateCustomerAccount() {
      throw unsupportedError(
        'Customer account lifecycle and notes require approved backend endpoints.',
      );
    },

    async listDiscounts() {
      throw unsupportedError(
        'Promotions and coupons endpoints are not connected yet. Discounts remain unavailable.',
      );
    },

    async getDiscount() {
      throw unsupportedError('Discount detail endpoints are not connected yet.');
    },

    async saveDiscount() {
      throw unsupportedError('Discount creation and editing require approved backend endpoints.');
    },

    async toggleDiscountEnabled() {
      throw unsupportedError('Discount status changes require approved backend endpoints.');
    },

    async archiveDiscount() {
      throw unsupportedError('Discount archival requires approved backend endpoints.');
    },

    async listAccessData() {
      throw unsupportedError(
        'Staff directory, invitations, and RBAC audit endpoints are not connected yet.',
      );
    },

    async inviteStaff() {
      throw unsupportedError(
        'Staff invitations require approved backend RBAC and lifecycle endpoints.',
      );
    },

    async updateStaffMember() {
      throw unsupportedError(
        'Staff role and account status updates require approved backend RBAC endpoints.',
      );
    },

    async resendStaffInvitation() {
      throw unsupportedError(
        'Resending staff invitations requires approved backend RBAC endpoints.',
      );
    },

    async revokeStaffInvitation() {
      throw unsupportedError(
        'Revoking staff invitations requires approved backend RBAC endpoints.',
      );
    },
  };
}
