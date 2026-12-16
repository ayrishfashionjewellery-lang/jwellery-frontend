/**
 * Pure projections for optimistic account-cart updates. The server remains authoritative;
 * these helpers only shape the in-memory cart so the UI can update before the network returns.
 */

function sumSubtotal(lines) {
  let total = 0;
  for (const line of lines) {
    if (line.status !== 'available') continue;
    if (!Number.isSafeInteger(line.unitPricePaise)) return null;
    const lineTotal = line.unitPricePaise * line.quantity;
    if (!Number.isSafeInteger(lineTotal + total)) return null;
    total += lineTotal;
  }
  return total;
}

function withTotals(cart, lines) {
  const merchandiseSubtotalPaise = sumSubtotal(lines);
  return {
    ...cart,
    lines,
    merchandiseSubtotalPaise,
    valid: lines.length > 0 && lines.every((line) => line.status === 'available'),
  };
}

function emptyCart(previous) {
  return {
    revision: previous?.revision ?? 0,
    lines: [],
    valid: true,
    merchandiseSubtotalPaise: 0,
    currency: previous?.currency ?? 'INR',
    limits: previous?.limits ?? { lineQuantity: 10, lineCount: 50 },
  };
}

/**
 * Optional presentation from the catalogue page so a newly added line can show a name and
 * subtotal immediately. Never trusted by the server; replaced when the mutation responds.
 */
export function projectAddLine(cart, { productId, variantId, quantity }, preview = null) {
  const base = cart ?? emptyCart(null);
  const limitQty = base.limits?.lineQuantity || 10;
  const limitLines = base.limits?.lineCount || 50;
  const lines = base.lines.map((line) => ({ ...line }));
  const index = lines.findIndex((line) => line.variantId === variantId);
  if (index === -1) {
    if (lines.length >= limitLines) return { cart: base, status: 'limit' };
    lines.push({
      productId,
      variantId,
      quantity: Math.min(limitQty, quantity),
      status: 'available',
      unitPricePaise: Number.isSafeInteger(preview?.unitPricePaise) ? preview.unitPricePaise : null,
      availableQuantity: Number.isSafeInteger(preview?.availableQuantity)
        ? preview.availableQuantity
        : limitQty,
      ...(preview?.display !== undefined ? { display: preview.display } : {}),
      ...(preview?.variantDescription !== undefined
        ? { variantDescription: preview.variantDescription }
        : {}),
      ...(preview?.demonstration ? { demonstration: true } : {}),
    });
    return { cart: withTotals(base, lines), status: 'added' };
  }
  const current = lines[index];
  if (current.productId !== productId) return { cart: base, status: 'invalid' };
  if (current.quantity >= limitQty) return { cart: base, status: 'limit' };
  const nextQty = Math.min(limitQty, current.quantity + quantity);
  lines[index] = { ...current, quantity: nextQty, status: current.status || 'available' };
  return { cart: withTotals(base, lines), status: 'incremented' };
}

export function projectSetQuantity(cart, variantId, quantity) {
  if (!cart) return null;
  const lines = cart.lines.map((line) =>
    line.variantId === variantId ? { ...line, quantity } : line,
  );
  return withTotals(cart, lines);
}

export function projectRemoveLine(cart, variantId) {
  if (!cart) return emptyCart(null);
  const lines = cart.lines.filter((line) => line.variantId !== variantId);
  return withTotals(cart, lines);
}

/**
 * Reconcile an authoritative server cart with still-pending local desires so a slower response
 * for an earlier quantity cannot flash over a newer optimistic quantity or removal.
 *
 * `desires` maps variantId → `{ quantity, line? }` (quantity `0` means pending removal).
 * When a desire includes `line` and the server cart does not yet have that variant (for example
 * an add that raced ahead of the first GET), the optimistic line is kept.
 */
export function reconcileWithDesires(serverCart, desires) {
  if (!serverCart || !desires?.size) return serverCart;
  let lines = serverCart.lines.map((line) => ({ ...line }));
  let changed = false;

  for (const [variantId, desire] of desires) {
    const index = lines.findIndex((line) => line.variantId === variantId);
    if (desire.quantity === 0) {
      if (index !== -1) {
        lines.splice(index, 1);
        changed = true;
      }
      continue;
    }
    if (index === -1) {
      if (desire.line) {
        lines.push({ ...desire.line, quantity: desire.quantity });
        changed = true;
      }
      continue;
    }
    if (lines[index].quantity !== desire.quantity) {
      lines[index] = { ...lines[index], quantity: desire.quantity };
      changed = true;
    }
  }

  return changed ? withTotals(serverCart, lines) : serverCart;
}
