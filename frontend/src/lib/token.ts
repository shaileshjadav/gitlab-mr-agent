import type { JWT } from "next-auth/jwt"

// True when the session JWT holds a GitLab access token that hasn't expired yet.
export function isTokenValid(token: JWT | null): token is JWT & { accessToken: string } {
  return !!token?.accessToken && !!token.expiresAt && token.expiresAt * 1000 > Date.now()
}
