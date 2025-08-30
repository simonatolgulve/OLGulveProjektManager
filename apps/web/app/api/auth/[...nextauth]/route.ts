// NextAuth route handler for Next.js App Router
import NextAuth from "next-auth"
import { authOptions } from "@/lib/auth-database"

const handler = NextAuth(authOptions)

export { handler as GET, handler as POST }