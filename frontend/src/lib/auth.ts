import type { NextAuthOptions } from "next-auth"
import GitlabProvider from "next-auth/providers/gitlab"

export const authOptions: NextAuthOptions = {
  providers: [
    GitlabProvider({
      clientId: process.env.GITLAB_CLIENT_ID!,
      clientSecret: process.env.GITLAB_CLIENT_SECRET!,
    }),
  ],
  pages: {
    signIn: "/login",
  },
  secret: process.env.NEXTAUTH_SECRET,
}
