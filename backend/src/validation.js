import { z } from 'zod'
import { roles } from './domain.js'
export const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9_-]{0,31}$/, 'Use letters, digits, dashes or underscores.')
const quantity = z.number().int().positive().max(100000000)
const text = z.string().trim().min(1).max(100)
const { factory, mill, depot, store } = roles
const rule = (roles, fields) => ({ roles, body: z.strictObject(fields) })
export const rules = {
  lot: rule([mill], { id: code, ingredient: text, grams: quantity }),
  notice: rule([mill], { lotId: code, reason: z.string().trim().min(1).max(400) }),
  receiveLot: rule([factory], { id: code }),
  produce: rule([factory], {
    id: code,
    sku: code,
    product: text,
    units: quantity,
    inputs: z
      .array(z.strictObject({ lotId: code, grams: quantity }))
      .min(1)
      .max(40)
      .refine((items) => new Set(items.map((i) => i.lotId)).size === items.length, 'Use each lot once.'),
  }),
  dispatch: rule([factory, depot], { batchId: code, toId: code, units: quantity }),
  receive: rule([depot, store], { id: code }),
  sale: rule([store], { batchId: code, units: quantity, customerRef: code.optional() }),
  confirm: rule([factory], { id: code }),
  acknowledge: rule([factory, depot, store], { id: code }),
  hold: rule([factory, depot, store], { id: code, batchId: code, units: quantity }),
}
