import { z } from 'zod';

const objectIdString = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ObjectId');

export const createSwipeSchema = z.object({
  targetType: z.enum(['USER', 'TEAM']).default('USER'),
  targetId: objectIdString,
  action: z.enum(['LIKE', 'PASS', 'SUPER']),
});

export const undoSwipeSchema = z.object({
  eventId: objectIdString.optional(),
});
