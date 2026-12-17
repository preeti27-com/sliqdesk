import { Prisma } from '@prisma/client';
import { conflict, unauthorized, badRequest } from '../../lib/errors';
import { hashPassword, verifyPassword } from '../../lib/password';
import { inTransaction, prisma } from '../../lib/prisma';
import { issueToken, type AuthContext } from '../../lib/session';
import { disconnectUser } from '../../realtime/publisher';

/** Explicit allow-list: password_hash is never selected for a response. */
const profileSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  createdAt: true,
  organization: { select: { id: true, name: true, createdAt: true } },
} satisfies Prisma.UserSelect;

export const getProfile = (userId: string) =>
  prisma.user.findUniqueOrThrow({ where: { id: userId }, select: profileSelect });

export async function signup(input: {
  name: string;
  email: string;
  password: string;
  organizationName: string;
}) {
  const passwordHash = await hashPassword(input.password);
  try {
    // Organization and first admin exist together or not at all.
    const user = await inTransaction(async (tx) => {
      const organization = await tx.organization.create({ data: { name: input.organizationName } });
      return tx.user.create({
        data: {
          name: input.name,
          email: input.email,
          passwordHash,
          role: 'ADMIN',
          organizationId: organization.id,
        },
        select: { ...profileSelect, tokenVersion: true },
      });
    });
    const { tokenVersion, ...profile } = user;
    return { user: profile, token: issueToken({ id: user.id, tokenVersion }) };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw conflict('An account with this email already exists', 'EMAIL_IN_USE');
    }
    throw error;
  }
}

export async function login(input: { email: string; password: string }) {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true, passwordHash: true, tokenVersion: true, removedAt: true },
  });
  const valid = await verifyPassword(input.password, user?.passwordHash);
  // One message for every failure, so the response does not confirm an account exists.
  if (!user || !valid || user.removedAt) {
    throw unauthorized('Incorrect email or password', 'INVALID_CREDENTIALS');
  }
  return { user: await getProfile(user.id), token: issueToken(user) };
}

export async function updateProfile(auth: AuthContext, input: { name: string }) {
  await prisma.user.update({ where: { id: auth.userId }, data: { name: input.name } });
  return getProfile(auth.userId);
}

/** Signs out every other device and returns a fresh token for this one. */
export async function changePassword(
  auth: AuthContext,
  input: { currentPassword: string; newPassword: string },
) {
  const { passwordHash } = await prisma.user.findUniqueOrThrow({
    where: { id: auth.userId },
    select: { passwordHash: true },
  });
  if (!(await verifyPassword(input.currentPassword, passwordHash))) {
    throw badRequest('Your current password is incorrect', 'INCORRECT_PASSWORD');
  }
  const user = await prisma.user.update({
    where: { id: auth.userId },
    data: { passwordHash: await hashPassword(input.newPassword), tokenVersion: { increment: 1 } },
    select: { id: true, tokenVersion: true },
  });
  disconnectUser(auth.userId);
  return issueToken(user);
}
