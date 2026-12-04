// Reselling module: inventory with costs, listing drafts and sold prices; profit per item and overall.
import { z } from 'zod';
export const profit = (d) => (d.soldPrice == null ? null : +(d.soldPrice - (d.cost ?? 0) - (d.fees ?? 0) - (d.shipping ?? 0)).toFixed(2));
export const tools = (v) => [
  { name: 'inventory_add', description: 'Add an item to the reselling inventory (brand, item, size, condition, cost paid, quantity).',
    parameters: z.object({ brand: z.string().max(60), item: z.string().max(120), size: z.string().max(20).optional(), condition: z.string().max(40).optional(), cost: z.number().min(0), qty: z.number().int().min(1).max(500).optional() }),
    execute: async (d) => { const r = v.recordAdd('reselling', 'item', { qty: 1, status: 'in stock', ...d }); return `Added ${r.id}: ${d.brand} ${d.item}${d.size ? ` (${d.size})` : ''}, cost $${d.cost}.`; } },
  { name: 'inventory_update', description: 'Update an inventory item: status (in stock, listed, sold), listing title/description/price draft, sold price, fees, shipping.',
    parameters: z.object({ id: z.string(), status: z.enum(['in stock', 'listed', 'sold']).optional(), listingTitle: z.string().max(120).optional(), listingText: z.string().max(3000).optional(), listPrice: z.number().min(0).optional(), soldPrice: z.number().min(0).optional(), fees: z.number().min(0).optional(), shipping: z.number().min(0).optional() }),
    execute: async ({ id, ...p }) => { const r = v.recordUpdate('reselling', id, Object.fromEntries(Object.entries(p).filter(([, x]) => x != null))); if (!r) throw new Error(`No item ${id}.`); const pr = profit(r.data); return `${id} updated (${r.data.status})${pr != null ? `, profit $${pr}` : ''}.`; } },
  { name: 'inventory_report', description: 'Reselling inventory: items by status, money tied up in stock, sales and profit.',
    parameters: z.object({}),
    execute: async () => { const items = v.recordList('reselling', 'item', { limit: 1000 });
      if (!items.length) return 'Inventory is empty.';
      const by = (s) => items.filter((i) => i.data.status === s), sold = by('sold');
      const tied = [...by('in stock'), ...by('listed')].reduce((a, i) => a + (i.data.cost ?? 0) * (i.data.qty ?? 1), 0);
      const prof = sold.reduce((a, i) => a + (profit(i.data) ?? 0), 0);
      return `${by('in stock').length} in stock, ${by('listed').length} listed, ${sold.length} sold. Stock cost $${tied.toFixed(2)}; profit on sold $${prof.toFixed(2)}.\n${items.slice(0, 15).map((i) => `- ${i.id} ${i.data.brand} ${i.data.item}${i.data.size ? ` ${i.data.size}` : ''} — ${i.data.status}${i.data.listPrice != null ? `, listed $${i.data.listPrice}` : ''}`).join('\n')}`; } },
];
