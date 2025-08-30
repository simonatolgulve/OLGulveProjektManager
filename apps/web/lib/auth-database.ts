import NextAuth from "next-auth"
import CredentialsProvider from "next-auth/providers/credentials"
import * as bcrypt from "bcryptjs"
import type { JWT } from "next-auth/jwt"

interface User {
  id: string;
  email: string;
  name: string;
  role: string;
}

// Production-ready authentication with database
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
          console.error('[AUTH] Missing credentials');
          return null;
        }

        try {
          // Call the backend API to validate credentials
          const response = await fetch(`${process.env.API_BASE_URL || 'http://localhost:3001'}/api/auth/validate`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              email: credentials.email,
              password: credentials.password,
            }),
          });

          if (!response.ok) {
            console.error('[AUTH] Invalid credentials');
            return null;
          }

          const data = await response.json();
          
          if (!data.user) {
            console.error('[AUTH] No user data returned');
            return null;
          }

          // Return user object for JWT
          return {
            id: data.user.id,
            email: data.user.email,
            name: data.user.name,
            role: data.user.role || 'USER'
          };
        } catch (error) {
          console.error('[AUTH] Authentication error:', error);
          return null;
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
  secret: process.env.NEXTAUTH_SECRET,
  debug: process.env.NEXTAUTH_DEBUG === 'true', // Explicitly control via env var
}

// Validate that required environment variables are set
if (!process.env.NEXTAUTH_SECRET) {
  throw new Error('NEXTAUTH_SECRET is not configured. Please set it in your environment variables.');
}

export default NextAuth(authOptions)
export { authOptions }