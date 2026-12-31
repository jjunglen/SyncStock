import { LuArrowUp, LuArrowDown, LuArrowUpDown } from "react-icons/lu";

// The parts Pricing's two tables share (ListingsVsSales.jsx,
// PriceCheckPage.jsx): the numbers on top, the filters and the headings.

export function Stat({ label, value, tone = "" }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <p className="text-xs text-text-muted">{label}</p>
      <p className={`text-xl font-bold mt-1 ${tone}`}>{value}</p>
    </div>
  );
}

// filters: [{ key, label }]
export function FilterPills({ filters, value, onChange, className = "" }) {
  return (
    <div className={`flex gap-2 flex-wrap ${className}`} role="tablist" aria-label="Filter">
      {filters.map((f) => (
        <button
          key={f.key}
          role="tab"
          aria-selected={value === f.key}
          onClick={() => onChange(f.key)}
          className={`text-sm px-3 py-1.5 rounded-full border transition-colors ${
            value === f.key ? "bg-primary text-primary-text border-primary" : "border-border text-text hover:bg-text/5"
          }`}
        >
          {f.label}
        </button>
      ))}
    </div>
  );
}

// The column headings; tap one to sort (lib/useSortedRows.js)
export function SortHeadings({ columns, sort, sortBy, grid }) {
  return (
    <div className={`hidden md:grid ${grid} gap-3 px-4 py-2.5 text-xs text-text-muted border-b border-border`}>
      {columns.map((col) => {
        const active = sort.key === col.key;
        const Icon = !active ? LuArrowUpDown : sort.dir === "asc" ? LuArrowUp : LuArrowDown;
        return (
          <button
            key={col.key}
            type="button"
            onClick={() => sortBy(col)}
            aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
            className={`flex items-center gap-1 text-left hover:text-text transition-colors ${active ? "text-text font-medium" : ""}`}
          >
            {col.label}
            <Icon size={12} className={active ? "" : "opacity-40"} aria-hidden="true" />
          </button>
        );
      })}
      <span className="sr-only">Open</span>
    </div>
  );
}
