import "next-auth/jwt"

declare module "next-auth/jwt" {
  interface JWT {
    /** GitLab OAuth access token; server-only, never exposed on the session. */
    accessToken?: string
    /** Access token expiry, in seconds since epoch. */
    expiresAt?: number
  }
}
