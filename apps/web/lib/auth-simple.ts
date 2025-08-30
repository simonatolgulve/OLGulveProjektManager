import NextAuth from "next-auth"
import CredentialsProvider from "next-auth/providers/credentials"
import * as bcrypt from "bcryptjs"
import type { JWT } from "next-auth/jwt"
import type { Session } from "next-auth"

interface User {
  id: string;
  email: string;
  name: string;
  role: string;
}

// Simplified authentication without dynamic imports
const authOptions = {
  providers: [
    CredentialsProvider({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" }
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null
        }

        // For testing, use hardcoded users
        const testUsers = [
          {
            id: "1",
            email: "admin@olgulve.test",
            password: "$2b$10$i/.FBpXOQEUPzEq1S/7aCuzyYub.kDAOuHD.p18Q8.ZL4nwN8.2Y2", // password123
            name: "Admin User",
            role: "ADMIN"
          },
          {
            id: "2",
            email: "manager@olgulve.test",
            password: "$2b$10$i/.FBpXOQEUPzEq1S/7aCuzyYub.kDAOuHD.p18Q8.ZL4nwN8.2Y2", // password123
            name: "Manager User",
            role: "MANAGER"
          },
          {
            id: "3",
            email: "user@olgulve.test",
            password: "$2b$10$i/.FBpXOQEUPzEq1S/7aCuzyYub.kDAOuHD.p18Q8.ZL4nwN8.2Y2", // password123
            name: "Regular User",
            role: "USER"
          }
        ]

        // Find user
        const user = testUsers.find(u => u.email === credentials.email)
        if (!user) {
          return null
        }

        // Verify password
        const isPasswordValid = await bcrypt.compare(credentials.password, user.password)
        if (!isPasswordValid) {
          return null
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role
        }
      }
    })
  ],
  pages: {
    signIn: '/auth/signin',
    signOut: '/auth/signout',
    error: '/auth/error',
  },
  session: {
    strategy: "jwt" as const,
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  callbacks: {
    async jwt({ token, user }: { token: JWT; user?: any }) {
      if (user) {
        token.id = user.id
        token.email = user.email
        token.name = user.name
        token.role = user.role
      }
      return token
    },
    async session({ session, token }: { session: any; token: JWT }) {
      if (token && session.user) {
        session.user.id = token.id
        session.user.email = token.email
        session.user.name = token.name
        session.user.role = token.role
      }
      return session
    }
  },
  secret: process.env.NEXTAUTH_SECRET || 'development-secret-change-in-production',
  debug: process.env.NODE_ENV === 'development',
}

export default NextAuth(authOptions)
export { authOptions }