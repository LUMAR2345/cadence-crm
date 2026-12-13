"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { Criteria } from "@/lib/segments";
import { previewSegment, saveSegment } from "./actions";

type Preview = Awaited<ReturnType<typeof previewSegment>>;
type Meta = { id: number | null; name: string; description: string; activation: string };

const STAGES = ["prospect", "customer", "repeat", "lapsed"];
const SOURCES = ["webshop", "workshop", "rides"];

function NumPair({ label, a, b, onA, onB, unit = "days" }: { label: string; a?: number | null; b?: number | null; onA: (v: number | null) => void; onB: (v: number | null) => void; unit?: string }) {
  const parse = (s: string) => (s === "" ? null : Math.max(0, Math.floor(Number(s))));
  return (
    <label className="block text-sm">
      <span className="text-stone-600">{label}</span>
      <div className="mt-1 flex items-center gap-2">
        <input type="number" min={0} placeholder="min" value={a ?? ""} onChange={(e) => onA(parse(e.target.value))} className="w-24 rounded border border-stone-300 px-2 py-1" />
        <span className="text-stone-400">to</span>
        <input type="number" min={0} placeholder="max" value={b ?? ""} onChange={(e) => onB(parse(e.target.value))} className="w-24 rounded border border-stone-300 px-2 py-1" />
        <span className="text-stone-500 text-xs">{unit}</span>
      </div>
    </label>
  );
}

function Checks({ label, options, value, onChange }: { label: string; options: string[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset className="text-sm">
      <legend className="text-stone-600">{label}</legend>
      <div className="mt-1 flex flex-wrap gap-3">
        {options.map((o) => (
          <label key={o} className="flex items-center gap-1">
            <input type="checkbox" checked={value.includes(o)} onChange={(e) => onChange(e.target.checked ? [...value, o] : value.filter((x) => x !== o))} />
            {o}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default function Builder({ initial, meta }: { initial: Criteria; meta: Meta }) {
  const router = useRouter();
  const [c, setC] = useState<Criteria>(initial);
  const [m, setM] = useState<Meta>(meta);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [saving, startSave] = useTransition();
  const set = (patch: Partial<Criteria>) => setC((prev) => ({ ...prev, ...patch }));

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
      previewSegment(c).then((p) => !cancelled && setPreview(p));
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [c]);

  const save = () =>
    startSave(async () => {
      const r = await saveSegment({ ...m, criteria: c });
      if ("error" in r) { setMsg(r.error ?? "Error"); return; }
      setMsg("Saved: the rule is stored, not the list.");
      if (!m.id) router.push(`/segments/${r.id}`); else router.refresh();
    });

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
      <div className="space-y-5 rounded-lg border border-stone-200 bg-white p-4">
        <fieldset className="text-sm">
          <legend className="text-stone-600">Channel</legend>
          <div className="mt-1 flex gap-4">
            {(["email", "sms"] as const).map((ch) => (
              <label key={ch} className="flex items-center gap-1">
                <input type="radio" name="channel" checked={c.channel === ch} onChange={() => set({ channel: ch })} /> {ch.toUpperCase()}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-stone-500">
            Consent is not a filter you can switch off: only people who said yes on this channel and have an address for it (a
            mobile, for SMS) can ever appear.
          </p>
        </fieldset>

        <Checks label="Lifecycle stage (any of)" options={STAGES} value={c.lifecycle ?? []} onChange={(v) => set({ lifecycle: v })} />

        <div className="grid gap-4 sm:grid-cols-2">
          <NumPair label="Days since last paid purchase or service" a={c.purchase_min_days} b={c.purchase_max_days} onA={(v) => set({ purchase_min_days: v })} onB={(v) => set({ purchase_max_days: v })} />
          <NumPair label="Days since last workshop service" a={c.service_min_days} b={c.service_max_days} onA={(v) => set({ service_min_days: v })} onB={(v) => set({ service_max_days: v })} />
          <NumPair label="Days since any interaction" a={c.recency_min_days} b={c.recency_max_days} onA={(v) => set({ recency_min_days: v })} onB={(v) => set({ recency_max_days: v })} />
          <NumPair label="Number of paid transactions" a={c.paid_count_min} b={c.paid_count_max} onA={(v) => set({ paid_count_min: v })} onB={(v) => set({ paid_count_max: v })} unit="" />
          <label className="block text-sm">
            <span className="text-stone-600">Total spend at least (€)</span>
            <input type="number" min={0} value={c.spend_min_eur ?? ""} onChange={(e) => set({ spend_min_eur: e.target.value === "" ? null : Number(e.target.value) })} className="mt-1 block w-28 rounded border border-stone-300 px-2 py-1" />
          </label>
          <label className="block text-sm">
            <span className="text-stone-600">Value decile at least (10 = top 10%)</span>
            <input type="number" min={1} max={10} value={c.value_decile_min ?? ""} onChange={(e) => set({ value_decile_min: e.target.value === "" ? null : Number(e.target.value) })} className="mt-1 block w-28 rounded border border-stone-300 px-2 py-1" />
          </label>
          <label className="block text-sm">
            <span className="text-stone-600">Group rides joined at least</span>
            <input type="number" min={0} value={c.rides_min ?? ""} onChange={(e) => set({ rides_min: e.target.value === "" ? null : Number(e.target.value) })} className="mt-1 block w-28 rounded border border-stone-300 px-2 py-1" />
          </label>
          <label className="block text-sm">
            <span className="text-stone-600">Consent given more than … days ago</span>
            <input type="number" min={0} value={c.consent_older_than_days ?? ""} onChange={(e) => set({ consent_older_than_days: e.target.value === "" ? null : Number(e.target.value) })} className="mt-1 block w-28 rounded border border-stone-300 px-2 py-1" />
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Checks label="Seen in ALL of these sources" options={SOURCES} value={c.has_source ?? []} onChange={(v) => set({ has_source: v })} />
          <Checks label="Never seen in these sources" options={SOURCES} value={c.lacks_source ?? []} onChange={(v) => set({ lacks_source: v })} />
        </div>

        <div className="flex flex-wrap gap-6 text-sm">
          <label className="flex items-center gap-2">
            <span className="text-stone-600">Email on file</span>
            <select value={c.has_email == null ? "" : String(c.has_email)} onChange={(e) => set({ has_email: e.target.value === "" ? null : e.target.value === "true" })} className="rounded border border-stone-300 px-2 py-1">
              <option value="">doesn&apos;t matter</option><option value="true">yes</option><option value="false">no</option>
            </select>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={!!c.exclude_holdout} onChange={(e) => set({ exclude_holdout: e.target.checked })} />
            Hold out the 10% control group (for journeys)
          </label>
        </div>
      </div>

      <div className="space-y-4">
        <div className="rounded-lg border border-stone-200 bg-white p-4">
          <div className="text-xs uppercase tracking-wide text-stone-500">Live count</div>
          <div className="text-4xl font-semibold tabular-nums">{preview ? preview.audience : "…"}</div>
          {preview && (
            <div className="mt-1 text-sm text-stone-600">
              people, out of {preview.channelBase} reachable by {c.channel.toUpperCase()} with consent
              {c.exclude_holdout && <> · {preview.holdout} held out as control</>}
            </div>
          )}
          {preview && (
            <ul className="mt-3 list-disc pl-5 text-xs text-stone-600 space-y-0.5">
              {preview.description.map((d) => <li key={d}>{d}</li>)}
            </ul>
          )}
          {preview && preview.sample.length > 0 && (
            <div className="mt-3 text-xs">
              <div className="text-stone-500">First members:</div>
              <ul>
                {preview.sample.map((s) => (
                  <li key={s.contact_id}><Link className="underline" href={`/contacts/${s.contact_id}`}>#{s.contact_id}</Link> {s.display_name ?? "(no name)"} <span className="text-stone-400">{s.lifecycle_stage}</span></li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="rounded-lg border border-stone-200 bg-white p-4 space-y-2 text-sm">
          <input value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} placeholder="Segment name" className="w-full rounded border border-stone-300 px-2 py-1" />
          <textarea value={m.description} onChange={(e) => setM({ ...m, description: e.target.value })} placeholder="Why this audience exists" rows={2} className="w-full rounded border border-stone-300 px-2 py-1" />
          <textarea value={m.activation} onChange={(e) => setM({ ...m, activation: e.target.value })} placeholder="What we would send them" rows={2} className="w-full rounded border border-stone-300 px-2 py-1" />
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={save} disabled={saving} className="rounded bg-stone-900 px-3 py-1.5 text-white disabled:opacity-50">{saving ? "Saving…" : m.id ? "Save changes" : "Save segment"}</button>
            {m.id && <a href={`/segments/${m.id}/export`} className="rounded border border-stone-300 px-3 py-1.5">Export CSV (saved rule)</a>}
          </div>
          {msg && <p className="text-xs text-stone-600">{msg}</p>}
          {m.id && <p className="text-xs text-stone-500">Export uses the saved rule. Save first if you changed anything.</p>}
        </div>
      </div>
    </div>
  );
}
