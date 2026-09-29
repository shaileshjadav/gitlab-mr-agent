import type { NextAuthOptions } from "next-auth"
import GitlabProvider from "next-auth/providers/gitlab"

import { api } from "@/lib/api"

export const authOptions: NextAuthOptions = {
  providers: [
    GitlabProvider({
      clientId: process.env.GITLAB_CLIENT_ID!,
      clientSecret: process.env.GITLAB_CLIENT_SECRET!,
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
        // The backend verifies the token with GitLab and reads the profile from there.
        await api.post("/api/users/upsert", undefined, {
          headers: { authorization: `Bearer ${account.access_token}` },
        })
        return true
      } catch {
        // Already logged by the api interceptor.
        return false
      }
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
}
