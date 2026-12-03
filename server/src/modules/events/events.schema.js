import { z } from 'zod';

export const createEventSchema = z
  .object({
    name: z.string().trim().min(3).max(140),
    description: z.string().trim().max(2000).optional().default(''),
    startAt: z.coerce.date(),
    endAt: z.coerce.date(),
    teamMin: z.number().int().min(1).max(10).default(2),
    teamMax: z.number().int().min(1).max(10).default(4),
    themes: z.array(z.string().trim().min(1).max(60)).max(20).optional().default([]),
    teamDeadline: z.coerce.date(),
  })
  .refine((data) => data.endAt > data.startAt, {
    message: 'endAt must be after startAt',
    path: ['endAt'],
  })
  .refine((data) => data.teamMax >= data.teamMin, {
    message: 'teamMax must be greater than or equal to teamMin',
    path: ['teamMax'],
  })
  .refine((data) => data.teamDeadline <= data.endAt, {
    message: 'teamDeadline must be on or before endAt',
    path: ['teamDeadline'],
  });
