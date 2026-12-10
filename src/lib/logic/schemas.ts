import { z } from 'zod';
import type { ExtractResponse } from '../../types';

const extractedItemSchema = z.object({
  id: z.string(),
  category: z.enum(['deliverable', 'feature', 'constraint', 'date', 'responsibility']),
  field: z.string(),
  text: z.string(),
  quote: z.string(),
  unclear: z.boolean(),
});

const extractResponseSchema = z.object({
  projectType: z.enum(['website', 'app', 'logo', 'generic']),
  items: z.array(extractedItemSchema),
});

/**
 * Parse an ExtractResponse, validating each item individually.
 * Invalid items are dropped, not the whole response.
 */
export function parseExtract(data: unknown): ExtractResponse | null {
  // First validate the overall structure
  const parsed = extractResponseSchema.safeParse(data);
  if (!parsed.success) {
    return null;
  }

  // Re-validate each item individually to drop bad ones
  const validItems = parsed.data.items.filter((item) => {
    return extractedItemSchema.safeParse(item).success;
  });

  return {
    projectType: parsed.data.projectType,
    items: validItems,
  };
}
