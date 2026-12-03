import { z } from 'zod';

const objectIdString = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ObjectId');

export const createTeamSchema = z.object({
  eventId: objectIdString,
  name: z.string().trim().min(2).max(100),
  maxSize: z.number().int().min(2).max(10).optional(),
  openRoles: z.array(z.string().trim().min(1).max(50)).max(10).optional().default([]),
});

export const createInviteSchema = z
  .object({
    toUserId: z.string().trim().min(1).optional(),
    target: z.string().trim().min(1).optional(),
    role: z.string().trim().max(50).optional().default(''),
  })
  .refine((data) => Boolean(data.toUserId || data.target), {
    message: 'toUserId or username target is required',
    path: ['toUserId'],
  });

export const respondSchema = z.object({
  action: z.enum(['ACCEPT', 'DECLINE']),
});

export const createJoinRequestSchema = z.object({
  role: z.string().trim().max(50).optional().default(''),
  message: z.string().trim().max(400).optional().default(''),
});

export const transferCaptainSchema = z.object({
  newCaptainId: objectIdString,
});
