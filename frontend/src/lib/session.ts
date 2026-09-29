import type { NextRequest } from "next/server"
import { cookies, headers } from "next/headers"
import { getToken } from "next-auth/jwt"

import { isTokenValid } from "@/lib/token"

// The signed-in user's GitLab access token, or null when signed out or the token has expired.
// Use this in Server Components / Server Actions instead of getServerSession, which can't return the token.
export async function getAccessToken() {
  const req = {
    headers: Object.fromEntries(await headers()),
    cookies: Object.fromEntries((await cookies()).getAll().map((c) => [c.name, c.value])),
  }
  const token = await getToken({ req: req as unknown as NextRequest })

  return isTokenValid(token) ? token.accessToken : null
}
