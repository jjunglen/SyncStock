import { useState, useEffect, useCallback } from "react";
import { LuUsers, LuSearch, LuTrash2 } from "react-icons/lu";
import MerchantSidebar from "../../components/dashboard/MerchantSidebar.jsx";
import api from "../../lib/api.js";
import { joined } from "../../lib/customers.js";

// Who joined when: ?days= on the list, and its number from customer-count
const PERIODS = [
  { days: 0, label: "Total", number: "count" },
  { days: 7, label: "Last 7 days", number: "last_7_days" },
  { days: 30, label: "Last 30 days", number: "last_30_days" },
];

export default function CustomersPage() {
  const [customers, setCustomers] = useState([]);
  const [meta, setMeta] = useState(null);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [days, setDays] = useState(0);
  const [totals, setTotals] = useState(null);
  const [confirmingId, setConfirmingId] = useState(null);

  const fetchCustomers = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({ page });
    if (query) params.set("q", query);
    if (days) params.set("days", days);
    api.get(`/store/customers?${params.toString()}`)
      .then((res) => {
        setCustomers(res.data.data || []);
        setMeta(res.data.meta);
        setError("");
      })
      .catch(() => setError("Failed to load customers"))
      .finally(() => setLoading(false));
  }, [page, query, days]);

  const fetchTotals = () =>
    api.get("/analytics/customer-count").then((res) => setTotals(res.data.data)).catch(() => {});
  useEffect(() => {
    fetchTotals();
  }, []);

  useEffect(() => {
    const timeout = setTimeout(fetchCustomers, 300);
    return () => clearTimeout(timeout);
  }, [fetchCustomers]);

  const handleRemove = async (id) => {
    try {
      await api.delete(`/store/customers/${id}`);
      setCustomers((prev) => prev.filter((c) => c.id !== id));
      setConfirmingId(null);
      fetchTotals();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to remove customer");
    }
  };

  return (
    <div className="flex flex-col md:flex-row min-h-screen w-full bg-bg text-text">
      <MerchantSidebar />

      <div className="flex-1 p-4 sm:p-6 overflow-auto max-w-2xl">
        <div className="flex items-center gap-3 mb-2">
          <div className="p-2 bg-primary/10 rounded-lg">
            <LuUsers size={18} className="text-text" />
          </div>
          <h1 className="font-display text-2xl font-semibold">Customers</h1>
        </div>
        <p className="text-text-muted text-sm mb-6">Everyone who joined your store, newest first.</p>

        {/* The numbers; tap one to see who they are */}
        <div className="mb-4 grid grid-cols-3 gap-2 sm:gap-3" role="group" aria-label="When they joined">
          {PERIODS.map((p) => (
            <button
              key={p.days}
              type="button"
              aria-pressed={days === p.days}
              onClick={() => { setDays(p.days); setPage(1); }}
              className={`rounded-xl border bg-surface p-3 text-left transition-colors sm:p-4 ${days === p.days ? "border-live ring-2 ring-live/30" : "border-border hover:border-text-muted"}`}
            >
              <span className="block text-xs text-text-muted">{p.label}</span>
              <span className="mt-1 block text-2xl font-bold tracking-tight">{totals ? Number(totals[p.number]).toLocaleString() : "…"}</span>
            </button>
          ))}
        </div>

        <div className="relative mb-4">
          <LuSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={16} />
          <input
            type="text"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setPage(1); }}
            placeholder="Search by name or email"
            aria-label="Search customers"
            className="w-full pl-10 pr-4 py-2.5 bg-surface-muted border border-border rounded-xl text-base sm:text-sm text-text placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-white/10"
          />
        </div>

        {error && <p className="text-danger text-xs mb-4">{error}</p>}

        {loading ? (
          <p className="text-sm text-text-muted">Loading...</p>
        ) : customers.length === 0 ? (
          <div className="text-center py-16 rounded-xl border border-border bg-surface">
            <p className="text-sm text-text-muted">{query ? "No matches found." : days ? `Nobody joined in the last ${days} days.` : "No customers yet."}</p>
          </div>
        ) : (
          <>
            <div className="rounded-xl border border-border bg-surface overflow-hidden">
              {customers.map((c, idx) => (
                <div
                  key={c.id}
                  className={`flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5 sm:py-4 ${idx !== customers.length - 1 ? "border-b border-border" : ""}`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{c.full_name || "—"}</p>
                    <p className="text-xs text-text-muted break-all">{c.email}</p>
                    <p className="mt-0.5 text-xs text-text-muted">{joined(c)}</p>
                  </div>

                  {confirmingId === c.id ? (
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-xs text-text-muted">Remove?</span>
                      <button onClick={() => handleRemove(c.id)} className="min-h-11 px-2 text-xs text-danger font-medium">Confirm</button>
                      <button onClick={() => setConfirmingId(null)} className="min-h-11 px-2 text-xs text-text-muted">Cancel</button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirmingId(c.id)}
                      aria-label={`Remove ${c.full_name || c.email}`}
                      className="-mr-3 flex h-11 w-11 shrink-0 items-center justify-center text-text-muted hover:text-danger transition-colors"
                    >
                      <LuTrash2 size={16} />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {meta && meta.totalPages > 1 && (
              <div className="flex items-center justify-between mt-4">
                <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="min-h-11 text-sm text-text-muted hover:text-text disabled:opacity-30">
                  Previous
                </button>
                <span className="text-xs text-text-muted">Page {meta.page} of {meta.totalPages}</span>
                <button disabled={page >= meta.totalPages} onClick={() => setPage((p) => p + 1)} className="min-h-11 text-sm text-text-muted hover:text-text disabled:opacity-30">
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}