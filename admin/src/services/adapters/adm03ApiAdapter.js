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
function createUnavailableAdapter() {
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

const resource = (path, id) => '/admin/' + path + '/' + encodeURIComponent(id);
const withQuery = (path, values) => {
  const query = new URLSearchParams(
    Object.entries(values).filter(
      ([, value]) => value !== '' && value !== null && value !== undefined,
    ),
  );
  return '/admin/' + path + '?' + query;
};
const utcDate = (date) =>
  date ? new Date(date.endsWith('Z') ? date : date + 'Z').toISOString() : undefined;

function customer(row) {
  return {
    ...row,
    orderCount: row.ordersCount,
    ...(row.orders
      ? { orders: row.orders.map((order) => ({ ...order, id: order.publicId })) }
      : {}),
  };
}

function discount(row) {
  const { scope, targetIds } = row.applicability;
  return {
    ...row,
    enabled: row.isActive,
    minOrderPaise: row.minPurchasePaise,
    applicabilityScope: scope,
    productIds: scope === 'products' ? targetIds : [],
    categorySlugs: scope === 'categories' ? targetIds : [],
    collectionSlugs: scope === 'collections' ? targetIds : [],
    customerEligibility: row.eligibility.mode,
    selectedCustomerIds: row.eligibility.customerIds,
    usageLimit: row.usageLimits.totalLimit,
    perCustomerLimit: row.usageLimits.perCustomerLimit,
    usageCount: row.redemptionTelemetryAvailable ? row.redemptionCount : null,
  };
}

export function createAdm03ApiAdapter(client) {
  if (!client) return createUnavailableAdapter();

  const readCustomers = (filters = {}, options) => {
    const { q, status, dateWindow, registeredFrom, registeredTo, sort, dir, page, pageSize } =
      filters;
    const from =
      registeredFrom && dateWindow === 'custom' ? utcDate(registeredFrom + 'T00:00') : undefined;
    const through =
      registeredTo && dateWindow === 'custom'
        ? new Date(Date.parse(registeredTo + 'T00:00Z') + 86400000).toISOString()
        : undefined;
    return client.get(
      withQuery('customers', {
        q: q?.trim(),
        status,
        registeredWindow: dateWindow === 'custom' ? undefined : dateWindow,
        registeredFrom: from,
        registeredTo: through,
        sortBy: sort === 'name' ? 'fullName' : 'registeredAt',
        sortDir: dir,
        page,
        pageSize,
      }),
      options,
    );
  };
  const readDiscounts = (filters = {}, options) => {
    const { q, status, discountType, sort, page, pageSize } = filters;
    return client.get(
      withQuery('discounts', {
        q: q?.trim(),
        status,
        type: discountType,
        sortBy: sort === 'code' ? 'code' : sort === 'startsAt' ? 'startsAt' : 'createdAt',
        sortDir: sort === 'code' || sort === 'startsAt' ? 'asc' : 'desc',
        page,
        pageSize,
      }),
      options,
    );
  };

  return {
    ...createUnavailableAdapter(),
    isIntegrated: true,
    capabilities: {
      customersDirectory: true,
      discountsDirectory: true,
      staffDirectory: true,
    },
    async discoverNavigation(options) {
      const results = await Promise.allSettled([
        readCustomers({ pageSize: 1 }, options),
        readDiscounts({ pageSize: 1 }, options),
        client.get('/admin/access?pageSize=1', options),
      ]);
      return {
        customers:
          results[0].status === 'fulfilled' && Boolean(results[0].value.data?.capabilities),
        discounts:
          results[1].status === 'fulfilled' && Boolean(results[1].value.data?.capabilities),
        access:
          results[2].status === 'fulfilled' &&
          results[2].value.data?.capabilities?.staffDirectory === true,
      };
    },
    async listCustomers(filters, options) {
      const { data, meta } = await readCustomers(filters, options);
      return { ...data, items: data.items.map(customer), meta };
    },
    async getCustomer(id, options) {
      const [record, access] = await Promise.all([
        client.get(resource('customers', id), options),
        readCustomers({ pageSize: 1 }, options),
      ]);
      return { customer: customer(record.data.customer), capabilities: access.data.capabilities };
    },
    async updateCustomerAccount(id, input) {
      const path = resource('customers', id);
      if ('notes' in input) return (await client.post(path + '/notes', { body: input.notes })).data;
      return (await client.patch(path + '/status', input)).data;
    },
    async listDiscounts(filters, options) {
      const { data, meta } = await readDiscounts(filters, options);
      return { ...data, items: data.items.map(discount), meta };
    },
    async getDiscount(id, options) {
      const { data } = await client.get(resource('discounts', id), options);
      return { discount: discount(data.discount) };
    },
    async saveDiscount(input, { isNew, existingId, revision }) {
      const {
        name,
        code,
        description,
        discountType,
        discountValue,
        maxDiscountPaise,
        minOrderPaise,
        applicabilityScope: scope,
        customerEligibility: mode,
        selectedCustomerIds,
        usageLimit,
        perCustomerLimit,
        startsAt,
        endsAt,
      } = input;
      const targets = {
        products: input.productIds,
        categories: input.categorySlugs,
        collections: input.collectionSlugs,
      };
      const payload = {
        name,
        code,
        description,
        discountType,
        discountValue,
        maxDiscountPaise,
        minPurchasePaise: minOrderPaise,
        applicability: { scope, targetIds: targets[scope] ?? [] },
        eligibility: { mode, customerIds: selectedCustomerIds },
        usageLimits: { totalLimit: usageLimit, perCustomerLimit },
        startsAt: utcDate(startsAt),
        endsAt: utcDate(endsAt) ?? null,
      };
      const { data } = isNew
        ? await client.post('/admin/discounts', payload)
        : await client.patch(resource('discounts', existingId), { ...payload, revision });
      return { discount: discount(data.discount) };
    },
    async toggleDiscountEnabled(id, isActive, revision) {
      const { data } = await client.patch(resource('discounts', id) + '/status', {
        isActive,
        revision,
      });
      return { discount: discount(data.discount) };
    },
    async archiveDiscount(id, revision) {
      const { data } = await client.request(resource('discounts', id), {
        method: 'DELETE',
        body: { revision },
      });
      return { discount: discount(data.discount) };
    },
    async listAccessData({ signal, operatorId, staffPage = 1, auditPage = 1 } = {}) {
      const [access, audit] = await Promise.all([
        client.get(withQuery('access', { page: staffPage }), { signal }),
        client.get(withQuery('access/audit', { page: auditPage }), { signal }),
      ]);
      return {
        ...access.data,
        staffMeta: access.meta,
        auditMeta: audit.meta,
        staff: access.data.staff.map((row) => ({
          ...row,
          identifier: row.username,
          isCurrentOperator: row.id === operatorId,
        })),
        audit: audit.data.items.map((row) => ({
          ...row,
          actor: row.actorId,
          target: row.resourceId,
          occurredAt: row.createdAt,
          summary: row.changedFields?.join(', ') || '—',
        })),
      };
    },
  };
}
