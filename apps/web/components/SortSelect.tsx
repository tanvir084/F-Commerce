'use client';

/** Compact buyer-facing sort dropdown — navigates via URL so SSR stays king. */
export function SortSelect({
  value,
  options,
}: {
  value: string;
  /** key → { label, url } */
  options: Array<{ key: string; label: string; url: string }>;
}) {
  return (
    <select
      value={value}
      onChange={(e) => {
        const next = options.find((o) => o.key === e.target.value);
        if (next) window.location.href = next.url;
      }}
      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 focus:outline-none"
      aria-label="Sort products"
    >
      {options.map((o) => (
        <option key={o.key} value={o.key}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
