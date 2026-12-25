/** Missing Clerk configuration enables only the local, public discovery experience, never account APIs. */
export const authConfigured = () => Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY);
export const pollsConfigured = () => Boolean(process.env.DATABASE_URL && process.env.TMDB_API_KEY);
export const watchClubsConfigured = () => Boolean(process.env.DATABASE_URL);
