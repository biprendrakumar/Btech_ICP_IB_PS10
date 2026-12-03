import { z } from 'zod';

const objectIdString = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ObjectId');

export const createReportSchema = z.object({
  reportedUserId: objectIdString,
  eventId: objectIdString.optional(),
  reason: z.string().trim().min(3).max(120),
  details: z.string().trim().max(1000).optional().default(''),
});

export const createBlockSchema = z.object({
  blockedId: objectIdString,
  reason: z.string().trim().max(300).optional().default(''),
});

export const banUserSchema = z.object({
  isBanned: z.boolean(),
});
