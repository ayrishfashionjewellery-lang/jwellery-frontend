import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * One private, server-authoritative account resource (bag or wishlist) for the signed-in
 * customer `owner` (their public id; `null` when signed out).
 *
 * - Read once per owner; switching or losing the owner drops the data at once, so customer A's
 *   records can never render in customer B's session. Nothing is written to Web Storage.
 * - Mutations run one at a time (`mutate`), so rapid changes reach the server in order.
 * - A response is applied only while its owner is still current and only if its `revision` is
 *   not older than what is shown, so a slow response can never overwrite newer state.
 * - A failed read is an `error` (never an empty list); `retry()` reads again.
 * - `reconcile(previous, next)` (optional, pure) may carry presentation-only fields of the
 *   previous data into a mutation response that omits them (display metadata).
 */
export function useAccountResource(owner, load, reconcile) {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState({
    owner: null,
    attempt: -1,
    data: null,
    error: null,
  });
  const ownerRef = useRef(owner);
  const updatesRef = useRef(0);
  const queueRef = useRef(Promise.resolve());
  const loadRef = useRef(load);
  const reconcileRef = useRef(reconcile);

  useEffect(() => {
    ownerRef.current = owner;
    loadRef.current = load;
    reconcileRef.current = reconcile;
  });

  useEffect(() => {
    if (!owner) return undefined;
    const controller = new AbortController();
    const updatesAtStart = updatesRef.current;
    loadRef.current({ signal: controller.signal }).then(
      (data) => {
        if (controller.signal.aborted) return;
        setSettled((previous) =>
          previous.owner === owner && previous.data?.revision > data.revision
            ? previous
            : { owner, attempt, data, error: null },
        );
      },
      (error) => {
        if (!controller.signal.aborted && error?.name !== 'AbortError') {
          setSettled((previous) =>
            previous.owner === owner && previous.data && updatesRef.current !== updatesAtStart
              ? previous
              : { owner, attempt, data: null, error },
          );
        }
      },
    );
    return () => controller.abort();
  }, [owner, attempt]);

  /** Applies an authoritative response for `forOwner` unless it is stale. */
  const apply = useCallback((forOwner, data) => {
    if (ownerRef.current !== forOwner) return false;
    updatesRef.current += 1;
    setSettled((previous) => {
      if (previous.owner !== forOwner) return { owner: forOwner, attempt: -2, data, error: null };
      if (previous.data && data.revision < previous.data.revision) return previous;
      const merged = reconcileRef.current ? reconcileRef.current(previous.data, data) : data;
      return { ...previous, data: merged, error: null };
    });
    return true;
  }, []);

  /**
   * Queues `task()` (a request returning the resource) after earlier mutations. Resolves with
   * `{ ok: true, data }` or `{ ok: false, error }`; never throws.
   */
  const mutate = useCallback(
    (task) => {
      const forOwner = ownerRef.current;
      const run = async () => {
        if (!forOwner || ownerRef.current !== forOwner) {
          return { ok: false, error: new Error('Signed out') };
        }
        try {
          const data = await task();
          apply(forOwner, data);
          return { ok: true, data };
        } catch (error) {
          return { ok: false, error };
        }
      };
      const next = queueRef.current.then(run, run);
      queueRef.current = next;
      return next;
    },
    [apply],
  );

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  /** Resolves when the mutation queue is empty (including in-flight work). */
  const whenIdle = useCallback(
    () =>
      queueRef.current.then(
        () => undefined,
        () => undefined,
      ),
    [],
  );

  let status = 'idle';
  let data = null;
  let error = null;
  if (owner) {
    if (settled.owner === owner && (settled.attempt === attempt || settled.attempt === -2)) {
      ({ data, error } = settled);
      status = error ? 'error' : 'ready';
    } else if (settled.owner === owner && settled.data) {
      // A re-read after retry keeps the last good data on screen while it loads.
      ({ data } = settled);
      status = 'ready';
    } else status = 'loading';
  }
  return { status, data, error, retry, mutate, apply, whenIdle };
}
