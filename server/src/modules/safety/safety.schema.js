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

export const resolveReportSchema = z.object({
  status: z.enum(['OPEN', 'REVIEWED', 'DISMISSED', 'ACTIONED', 'RESOLVED']),
});

export const createSkillSchema = z.object({
  name: z.string().trim().min(1).max(60),
  category: z.string().trim().min(1).max(60).optional().default('General'),
  aliases: z.array(z.string().trim().min(1).max(60)).max(15).optional().default([]),
});

export const updateSkillSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  active: z.boolean().optional(),
});
