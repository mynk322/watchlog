import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { ListDetailView } from "@/components/list-detail-view";
import { authConfigured } from "@/lib/app-mode";
import { getList } from "@/lib/lists";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  if (!process.env.DATABASE_URL) return { title: "Lists · Watchlog" };
  const { id } = await params;
  try {
    const list = await getList(id, null);
    if (!list) return {};
    return {
      title: `${list.name} — Watchlog`,
      description: list.description ?? `A list by ${list.owner.displayName} on Watchlog.`,
    };
  } catch {
    return { title: "Lists · Watchlog" };
  }
}

export default async function ListPage({ params }: { params: Promise<{ id: string }> }) {
  // Public, shareable page — degrades gracefully when no database is configured.
  if (!process.env.DATABASE_URL) {
    return (
      <div className="mx-auto max-w-xl px-4 pb-16 pt-24 text-center">
        <h1 className="text-2xl font-bold text-foreground">Account lists require a connected database</h1>
        <p className="mt-3 text-sm text-muted">
          You can still create, swipe, and share themed custom movie lists right in your browser without signing in.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/lists" className="rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground">
            Open custom lists
          </Link>
          <Link href="/" className="rounded-full border border-border px-5 py-2.5 text-sm font-medium text-foreground">
            Explore Discover
          </Link>
        </div>
      </div>
    );
  }

  const enabled = authConfigured();
  const { userId } = enabled ? await auth() : { userId: null };
  const { id } = await params;
  let list = null;
  try {
    list = await getList(id, userId);
  } catch {
    return (
      <div className="mx-auto max-w-xl px-4 pb-16 pt-24 text-center">
        <h1 className="text-2xl font-bold text-foreground">This list couldn’t load right now</h1>
        <p className="mt-3 text-sm text-muted">
          Database storage is temporarily unavailable. You can still build and share custom movie lists in guest mode.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/lists" className="rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground">
            Open custom lists
          </Link>
        </div>
      </div>
    );
  }
  if (!list) notFound();

  return <ListDetailView list={list} />;
}
