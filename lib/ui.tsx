import type { ReactNode } from "react";

export const eur = (n: number | string | null | undefined) =>
  n == null ? "—" : new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(Number(n));
export const int = (n: number | string | null | undefined) => (n == null ? "—" : new Intl.NumberFormat("en-IE").format(Number(n)));
export const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : "—");
export const day = (d: Date | string | null | undefined) =>
  d == null ? "—" : new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
export const WEEKDAYS = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const TONES = {
  green: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  red: "bg-rose-50 text-rose-800 ring-rose-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  blue: "bg-sky-50 text-sky-800 ring-sky-200",
  grey: "bg-stone-100 text-stone-700 ring-stone-200",
} as const;

export function Badge({ tone = "grey", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone]}`}>{children}</span>;
}

export const LIFECYCLE_TONE: Record<string, keyof typeof TONES> = { prospect: "blue", customer: "green", repeat: "green", lapsed: "amber" };

export function Consent({ channel, granted, reachable }: { channel: string; granted: boolean | null; reachable?: boolean }) {
  if (granted == null) return <Badge tone="grey">{channel}: no answer</Badge>;
  if (!granted) return <Badge tone="red">{channel}: no</Badge>;
  return <Badge tone={reachable === false ? "amber" : "green"}>{channel}: yes{reachable === false ? " (no address)" : ""}</Badge>;
}

export function Card({ title, children, right }: { title?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="rounded-lg border border-stone-200 bg-white p-4">
      {(title || right) && (
        <div className="mb-3 flex items-baseline justify-between gap-4">
          {title && <h2 className="font-semibold">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-lg border border-stone-200 bg-white p-4">
      <div className="text-xs uppercase tracking-wide text-stone-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="mt-1 text-xs text-stone-500">{sub}</div>}
    </div>
  );
}

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {children && <div className="mt-1 max-w-3xl text-sm text-stone-600">{children}</div>}
    </div>
  );
}
