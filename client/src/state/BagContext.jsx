import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAccountResource } from '../hooks/useAccountResource.js';
import {
  carryCartDisplay,
  commerceApi as defaultCommerceApi,
} from '../services/commerce/commerceApi.js';
import {
  applyBagAcknowledgements,
  bagMergePayload,
  describeMerge,
} from '../services/commerce/guestMerge.js';

import { AUTH_STATUS, useOptionalAuth } from './authStore.js';
import {
  addLine,
  BAG_STORAGE_KEY,
  BagContext,
  countItems,
  isValidIdentity,
  isValidQuantity,
  LEGACY_BAG_STORAGE_KEY,
  MAX_LINE_QUANTITY,
  parseStoredBag,
  removeLine,
  serializeBag,
  setLineQuantity,
} from './bagStore.js';
import {
  projectAddLine,
  projectRemoveLine,
  projectSetQuantity,
  reconcileWithDesires,
} from './optimisticCart.js';
import { readWithMigration, writeStored } from './storage.js';
import { useAccountMerge } from './useAccountMerge.js';

const QUANTITY_COALESCE_MS = 200;

function readInitialLines() {
  const { raw } = readWithMigration(BAG_STORAGE_KEY, {
    key: LEGACY_BAG_STORAGE_KEY,
    kind: 'sessionStorage',
  });
  return parseStoredBag(raw);
}

const toLine = ({ productId, variantId, quantity }) => ({
  productId,
  variantId,
  quantity,
  options: {},
  addedAt: 0,
});

/**
 * Storefront-wide bag, mounted once in StorefrontLayout. Two sources, never mixed:
 *
 * - **Guest** (signed out): the device bag in localStorage (`ayra:bag:v2`) — identity and
 *   quantity only, validated on read, followed across tabs. Unchanged from Phase 11.
 * - **Account** (customer signed in): the Phase 17 server bag (`/me/cart`) is the source of
 *   truth, shown through an optimistic local projection so add/remove/quantity updates paint
 *   immediately. Network sync runs in the background (quantity changes coalesce ~200ms);
 *   authoritative responses reconcile without letting a slower reply overwrite a newer desire.
 *
 * The guest bag stays on the device while signed in. After a sign-in in this tab it is merged
 * once with the retry-safe merge contract; only acknowledged quantities leave the device.
 */
export function BagProvider({ children, commerceApi = defaultCommerceApi }) {
  const [lines, setLines] = useState(readInitialLines);
  // Latest lines, updated synchronously by every mutation so rapid calls never read stale state.
  const linesRef = useRef(lines);
  const lastWrittenRef = useRef(null);

  useEffect(() => {
    const serialized = serializeBag(lines);
    if (serialized === lastWrittenRef.current) return;
    lastWrittenRef.current = serialized;
    writeStored(BAG_STORAGE_KEY, serialized);
  }, [lines]);

  const commit = useCallback((next) => {
    if (next === linesRef.current) return false;
    linesRef.current = next;
    setLines(next);
    return true;
  }, []);

  // Cross-tab updates: another tab changed (or cleared) the bag.
  useEffect(() => {
    const onStorage = (event) => {
      if (event.key !== BAG_STORAGE_KEY && event.key !== null) return;
      const raw = event.key === null ? null : event.newValue;
      const next = parseStoredBag(raw);
      lastWrittenRef.current = raw;
      linesRef.current = next;
      setLines(next);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  /* ------------------------------------------------------------------- guest actions */

  const addGuest = useCallback(
    (item) => {
      const { lines: next, result } = addLine(linesRef.current, item, Date.now());
      commit(next);
      return { ...result, count: countItems(next) };
    },
    [commit],
  );
  const removeGuest = useCallback(
    (variantId) => commit(removeLine(linesRef.current, variantId)),
    [commit],
  );
  const updateGuest = useCallback(
    (variantId, quantity) => commit(setLineQuantity(linesRef.current, variantId, quantity)),
    [commit],
  );
  const clearBag = useCallback(() => commit([]), [commit]);

  /* ----------------------------------------------------------------- account source */

  const auth = useOptionalAuth();
  const customerId =
    auth?.status === AUTH_STATUS.SIGNED_IN && typeof auth.customer?.id === 'string'
      ? auth.customer.id
      : null;
  const withSession = auth?.withSession;
  const call = useCallback(
    (request) => (withSession ? withSession(request) : request()),
    [withSession],
  );
  const loadCart = useCallback(
    (options) => call(() => commerceApi.getCart(options)),
    [call, commerceApi],
  );
  const desiresRef = useRef(new Map());
  const reconcileCart = useCallback((previous, next) => {
    const carried = carryCartDisplay(previous, next);
    return reconcileWithDesires(carried, desiresRef.current);
  }, []);
  const account = useAccountResource(customerId, loadCart, reconcileCart);
  const [busy, setBusy] = useState(() => new Set());
  const accountRef = useRef(account);
  const qtyCoalesceRef = useRef(new Map());
  const customerIdRef = useRef(customerId);
  useEffect(() => {
    accountRef.current = account;
  });
  useEffect(() => {
    customerIdRef.current = customerId;
    if (!customerId) {
      desiresRef.current.clear();
      for (const entry of qtyCoalesceRef.current.values()) {
        window.clearTimeout(entry.timer);
      }
      qtyCoalesceRef.current.clear();
    }
  }, [customerId]);

  const track = useCallback(async (variantId, task) => {
    setBusy((previous) => new Set(previous).add(variantId));
    try {
      return await task();
    } finally {
      setBusy((previous) => {
        const next = new Set(previous);
        next.delete(variantId);
        return next;
      });
    }
  }, []);

  const paintOptimistic = useCallback((projected) => {
    const owner = customerIdRef.current;
    if (!owner || !projected) return;
    accountRef.current.apply(owner, projected);
  }, []);

  const clearDesire = useCallback((variantId, quantity) => {
    const current = desiresRef.current.get(variantId);
    if (!current) return;
    if (current.quantity === quantity) desiresRef.current.delete(variantId);
  }, []);

  const serverQuantity = useCallback(
    (variantId) =>
      accountRef.current.data?.lines.find((line) => line.variantId === variantId)?.quantity ?? 0,
    [],
  );
  const countOf = useCallback(() => countItems(accountRef.current.data?.lines ?? []), []);

  const addAccount = useCallback(
    async (item) => {
      const { productId, variantId, quantity = 1, preview = null } = item;
      if (!isValidIdentity(productId, variantId) || !isValidQuantity(quantity)) {
        return { status: 'invalid' };
      }
      const before = serverQuantity(variantId);
      if (before >= MAX_LINE_QUANTITY) return { status: 'limit', count: countOf() };
      const addQty = Math.min(quantity, MAX_LINE_QUANTITY - before);
      const { cart: projected, status: projectedStatus } = projectAddLine(
        accountRef.current.data,
        { productId, variantId, quantity: addQty },
        preview,
      );
      if (projectedStatus === 'limit' || projectedStatus === 'invalid') {
        return { status: projectedStatus, count: countOf() };
      }
      const desireQty = before + addQty;
      const projectedLine = projected.lines.find((entry) => entry.variantId === variantId);
      desiresRef.current.set(variantId, { quantity: desireQty, line: projectedLine });
      paintOptimistic(projected);

      const sync = track(variantId, () =>
        accountRef.current.mutate(() =>
          call(() =>
            commerceApi.addCartLine({
              productId,
              variantId,
              quantity: addQty,
            }),
          ),
        ),
      ).then((outcome) => {
        if (!outcome.ok) {
          clearDesire(variantId, desireQty);
          accountRef.current.retry();
          return { status: 'error', error: outcome.error };
        }
        clearDesire(variantId, desireQty);
        accountRef.current.apply(customerIdRef.current, outcome.data);
        return { status: 'ok', data: outcome.data };
      });

      return {
        status: before ? 'incremented' : 'added',
        line: projectedLine && toLine(projectedLine),
        count: countItems(projected.lines),
        sync,
      };
    },
    [call, commerceApi, track, serverQuantity, countOf, paintOptimistic, clearDesire],
  );

  const flushQuantity = useCallback(
    (variantId) => {
      const pending = qtyCoalesceRef.current.get(variantId);
      if (!pending) return Promise.resolve(true);
      window.clearTimeout(pending.timer);
      qtyCoalesceRef.current.delete(variantId);
      const target = pending.quantity;
      const resolvers = pending.resolvers;
      const run = track(variantId, () =>
        accountRef.current.mutate(() => call(() => commerceApi.setCartQuantity(variantId, target))),
      ).then((outcome) => {
        const result = outcome.ok ? true : { ok: false, error: outcome.error };
        if (outcome.ok) {
          clearDesire(variantId, target);
          accountRef.current.apply(customerIdRef.current, outcome.data);
        } else {
          clearDesire(variantId, target);
          accountRef.current.retry();
        }
        for (const resolve of resolvers) resolve(result);
        return result;
      });
      return run;
    },
    [call, commerceApi, track, clearDesire],
  );

  const updateAccount = useCallback(
    async (variantId, quantity) => {
      if (!isValidQuantity(quantity)) return false;
      const amount = Math.min(MAX_LINE_QUANTITY, quantity);
      if (serverQuantity(variantId) === amount && !desiresRef.current.has(variantId)) {
        return false;
      }
      desiresRef.current.set(variantId, { quantity: amount });
      paintOptimistic(projectSetQuantity(accountRef.current.data, variantId, amount));

      return new Promise((resolve) => {
        const existing = qtyCoalesceRef.current.get(variantId);
        if (existing) {
          window.clearTimeout(existing.timer);
          existing.quantity = amount;
          existing.resolvers.push(resolve);
          existing.timer = window.setTimeout(() => {
            void flushQuantity(variantId);
          }, QUANTITY_COALESCE_MS);
          return;
        }
        const entry = {
          quantity: amount,
          resolvers: [resolve],
          timer: window.setTimeout(() => {
            void flushQuantity(variantId);
          }, QUANTITY_COALESCE_MS),
        };
        qtyCoalesceRef.current.set(variantId, entry);
      });
    },
    [serverQuantity, paintOptimistic, flushQuantity],
  );

  const removeAccount = useCallback(
    async (variantId) => {
      const coalesced = qtyCoalesceRef.current.get(variantId);
      if (coalesced) {
        window.clearTimeout(coalesced.timer);
        qtyCoalesceRef.current.delete(variantId);
        for (const resolve of coalesced.resolvers) resolve(true);
      }
      desiresRef.current.set(variantId, { quantity: 0 });
      paintOptimistic(projectRemoveLine(accountRef.current.data, variantId));

      const outcome = await track(variantId, () =>
        accountRef.current.mutate(() => call(() => commerceApi.removeCartLine(variantId))),
      );
      if (!outcome.ok) {
        desiresRef.current.delete(variantId);
        accountRef.current.retry();
        return { ok: false, error: outcome.error };
      }
      desiresRef.current.delete(variantId);
      accountRef.current.apply(customerIdRef.current, outcome.data);
      return true;
    },
    [call, commerceApi, track, paintOptimistic],
  );

  const flushPending = useCallback(async () => {
    const variants = [...qtyCoalesceRef.current.keys()];
    const results = await Promise.all(variants.map((variantId) => flushQuantity(variantId)));
    await accountRef.current.whenIdle();
    const failed = results.find((result) => result && result.ok === false);
    if (failed) return failed;
    return { ok: true };
  }, [flushQuantity]);

  /** After a placed order, drop only the submitted variant lines and refresh server truth. */
  const removeOrderedLines = useCallback(
    async (variantIds) => {
      const ids = [...new Set((variantIds ?? []).filter((id) => typeof id === 'string' && id))];
      if (!ids.length) return { ok: true };
      if (!customerIdRef.current) {
        let next = linesRef.current;
        for (const variantId of ids) next = removeLine(next, variantId);
        commit(next);
        return { ok: true };
      }
      for (const variantId of ids) {
        desiresRef.current.set(variantId, { quantity: 0 });
        paintOptimistic(projectRemoveLine(accountRef.current.data, variantId));
      }
      let lastCart = null;
      for (const variantId of ids) {
        const outcome = await track(variantId, () =>
          accountRef.current.mutate(() => call(() => commerceApi.removeCartLine(variantId))),
        );
        if (!outcome.ok) {
          accountRef.current.retry();
          return { ok: false, error: outcome.error };
        }
        lastCart = outcome.data;
        desiresRef.current.delete(variantId);
      }
      if (lastCart) accountRef.current.apply(customerIdRef.current, lastCart);
      return { ok: true };
    },
    [call, commerceApi, track, paintOptimistic, commit],
  );

  /* ------------------------------------------------------------------- guest merge */

  const merge = useAccountMerge({
    kind: 'bag',
    customerId,
    signInSerial: auth?.signInSerial ?? 0,
    snapshot: () => bagMergePayload(linesRef.current),
    send: (payload, key) => call(() => commerceApi.mergeCart(payload, key)),
    acknowledge: (result, record) => {
      const { remaining, outcomes } = applyBagAcknowledgements(
        linesRef.current,
        record.payload,
        result.acknowledgements,
      );
      commit(remaining);
      // The acknowledgement's state may be a replay that predates later changes: re-read.
      accountRef.current.retry();
      return describeMerge({ bagOutcomes: outcomes });
    },
  });

  /* ------------------------------------------------------------------------ value */

  const isAccount = Boolean(customerId);
  // While the session is being restored it is not yet known whose bag to show: report loading
  // (never a guest "empty bag" flash for a signed-in customer).
  const restoring = auth?.status === AUTH_STATUS.UNKNOWN;
  const value = useMemo(() => {
    if (!isAccount) {
      return {
        mode: 'guest',
        status: restoring ? 'loading' : 'ready',
        lines,
        count: countItems(lines),
        addItem: addGuest,
        removeItem: removeGuest,
        updateQuantity: updateGuest,
        clearBag,
        removeOrderedLines,
        flushPending: async () => ({ ok: true }),
        busy,
        serverCart: null,
        merge: null,
      };
    }
    const serverLines = account.data?.lines ?? [];
    return {
      mode: 'account',
      status: account.status,
      error: account.error,
      retry: account.retry,
      lines: serverLines.map(toLine),
      count: countItems(serverLines),
      serverCart: account.data,
      addItem: addAccount,
      removeItem: removeAccount,
      updateQuantity: updateAccount,
      // Clearing the account bag is not offered by the storefront design.
      clearBag: () => false,
      removeOrderedLines,
      flushPending,
      busy,
      deviceLineCount: lines.length,
      merge,
    };
  }, [
    isAccount,
    restoring,
    lines,
    account,
    addGuest,
    removeGuest,
    updateGuest,
    clearBag,
    removeOrderedLines,
    addAccount,
    removeAccount,
    updateAccount,
    flushPending,
    busy,
    merge,
  ]);

  return <BagContext.Provider value={value}>{children}</BagContext.Provider>;
}
