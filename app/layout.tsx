import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cadence Bike Works · CRM",
  description: "Single source of truth for a (fictional) Madrid bike shop and workshop. Synthetic data only.",
};

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/contacts", label: "Contacts" },
  { href: "/segments", label: "Segments" },
  { href: "/identity", label: "Identity rule" },
  { href: "/quality", label: "Data quality" },
];

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <header className="border-b border-stone-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link href="/" className="font-semibold tracking-tight">
              Cadence Bike Works <span className="text-stone-400 font-normal">· CRM</span>
            </Link>
            <nav className="flex flex-wrap gap-4 text-sm text-stone-600">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} className="hover:text-stone-900">
                  {n.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 py-6 flex-1">
          {/* Every page reads live data from Postgres at request time; the shell renders first. */}
          <Suspense fallback={<p className="text-sm text-stone-500">Loading live data…</p>}>{children}</Suspense>
        </main>
        <footer className="border-t border-stone-200 text-xs text-stone-500">
          <div className="mx-auto max-w-6xl px-4 py-3">
            Coursework project. Cadence Bike Works is fictional and every person in this CRM is invented (synthetic data, example.com emails).
          </div>
        </footer>
      </body>
    </html>
  );
}
