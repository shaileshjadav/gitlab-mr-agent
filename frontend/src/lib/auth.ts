import type { NextAuthOptions } from "next-auth"
import GitlabProvider from "next-auth/providers/gitlab"

import { api } from "@/lib/api"

export const authOptions: NextAuthOptions = {
  providers: [
    GitlabProvider({
      clientId: process.env.GITLAB_CLIENT_ID!,
      clientSecret: process.env.GITLAB_CLIENT_SECRET!,
      // api: list the user's projects and create webhooks on the ones they connect.
      // Both scopes must be enabled on the GitLab app.
      authorization: { params: { scope: "read_user api" } },
    }),
  ],
  pages: {
    signIn: "/login",
    error: "/login",
  },
  callbacks: {
    // Store/refresh the user in the backend; returning false sends them to /login?error=AccessDenied.
    async signIn({ account }) {
      if (!account?.access_token) return false

      try {
        // The backend verifies the token with GitLab, reads the profile and syncs the user's repositories.
        await api.post("/api/users/upsert", undefined, {
          headers: { authorization: `Bearer ${account.access_token}` },
        })
        return true
      } catch {
        // Already logged by the api interceptor.
        return false
      }
    },
    // Keep the GitLab token inside the encrypted session cookie. It is not copied into `session`,
    // so it never reaches the browser; server code reads it with getAccessToken().
    async jwt({ token, account }) {
      if (account) {
        token.accessToken = account.access_token
        token.expiresAt = account.expires_at
      }
      return token
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
}
