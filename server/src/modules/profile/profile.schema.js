import { z } from 'zod';

const objectIdString = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ObjectId');

const safeHttpUrl = z
  .string()
  .trim()
  .max(255)
  .refine((val) => val === '' || /^https?:\/\//i.test(val), {
    message: 'URL must start with http:// or https://',
  });

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_.-]{3,30}$/)
    .optional(),
  photoUrl: safeHttpUrl.nullable().optional(),
  headline: z.string().trim().max(160).optional(),
  bio: z.string().trim().max(600).optional(),
  skills: z
    .array(
      z.object({
        skillId: objectIdString,
        level: z.number().int().min(1).max(5),
      })
    )
    .max(30)
    .optional(),
  roles: z.array(z.string().trim().min(1).max(50)).max(10).optional(),
  lookingForRoles: z.array(z.string().trim().min(1).max(50)).max(10).optional(),
  interests: z.array(z.string().trim().min(1).max(50)).max(20).optional(),
  availability: z
    .union([
      z.object({
        slots: z.array(z.string().trim().min(1).max(60)).max(21).optional(),
        mode: z.enum(['REMOTE', 'IN_PERSON', 'HYBRID', 'FLEXIBLE']).optional(),
        timezone: z.string().trim().max(60).optional(),
      }),
      z.array(z.string().trim().min(1).max(60)).max(21),
    ])
    .optional(),
  experienceLevel: z.number().int().min(1).max(4).optional(),
  college: z.string().trim().max(140).optional(),
  city: z.string().trim().max(100).optional(),
  links: z
    .object({
      github: safeHttpUrl.optional(),
      linkedin: safeHttpUrl.optional(),
      portfolio: safeHttpUrl.optional(),
    })
    .optional(),
});
