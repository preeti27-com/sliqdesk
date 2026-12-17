import { z } from 'zod';

/** Field rules shared by several endpoints. */
export const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email('Enter a valid email address'));
export const nameField = z.string().trim().min(1, 'Name is required').max(100);
export const organizationNameField = z.string().trim().min(2, 'Use at least 2 characters').max(100);

export const idParams = z.object({ id: z.uuid('Invalid ID') });
