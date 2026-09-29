import { prisma } from "../../store/db.js";

export type UpsertUserInput = {
  provider: string;
  providerAccountId: string;
  username?: string | null;
  name?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
};

// Creates the user on first sign-in, refreshes profile fields and last_login_at after that.
export function upsertUser({ provider, providerAccountId, ...fields }: UpsertUserInput) {
  return prisma.user.upsert({
    where: { provider_providerAccountId: { provider, providerAccountId } },
    create: { provider, providerAccountId, ...fields },
    update: { ...fields, lastLoginAt: new Date() },
  });
}
