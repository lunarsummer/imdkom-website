import { sortByOrder, updateOrders } from "./db.js";

export async function moveOrder(name, rows, id, direction, inScope = () => true) {
  const scoped = sortByOrder(rows.filter(inScope));
  const index = scoped.findIndex((row) => row.id === id);
  if (index === -1) return null;

  const target = direction === "up" ? index - 1 : index + 1;
  if (target < 0 || target >= scoped.length) return null;

  const reordered = [...scoped];
  const [item] = reordered.splice(index, 1);
  reordered.splice(target, 0, item);

  const updates = reordered.map((row, i) => ({ id: row.id, order: i + 1 }));
  await updateOrders(name, updates);
  return updates;
}

export function applyOrderUpdates(rows, updates) {
  const byId = new Map(updates.map(({ id, order }) => [id, order]));
  return rows.map((row) =>
    byId.has(row.id) ? { ...row, order: byId.get(row.id) } : row
  );
}
