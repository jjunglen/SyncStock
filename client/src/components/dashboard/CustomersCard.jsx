import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LuChevronRight, LuUsers } from "react-icons/lu";
import api from "../../lib/api.js";
import { joined } from "../../lib/customers.js";

const count = (n) => Number(n || 0).toLocaleString();

// The dashboard's customers: how many have joined, how many lately, and
// the latest few (GET /analytics/customer-count). Everyone is on the
// Customers page.
export default function CustomersCard() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    api
      .get("/analytics/customer-count")
      .then((res) => setData(res.data.data))
      .catch(() => setFailed(true));
  }, []);
  if (failed) return null; // the rest of the dashboard still helps

  return (
    <section aria-labelledby="customers-title" className="min-w-0 flex-1 rounded-xl border border-border bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 id="customers-title" className="flex items-center gap-2 text-sm font-semibold">
          <LuUsers size={16} aria-hidden="true" /> Customers
        </h2>
        <Link to="/customers" className="-my-2 inline-flex min-h-11 items-center gap-1 text-sm text-text-muted hover:text-text">
          See all <LuChevronRight size={14} aria-hidden="true" />
        </Link>
      </div>
      <div className="mt-2 grid gap-5">
        <dl className="grid grid-cols-3 gap-3">
          {[
            ["Total", data?.count],
            ["Last 7 days", data?.last_7_days, true],
            ["Last 30 days", data?.last_30_days, true],
          ].map(([label, n, added]) => (
            <div key={label} className="flex flex-col-reverse justify-end">
              <dt className="text-xs text-text-muted">{label}</dt>
              <dd className="text-2xl font-bold tracking-tight">{data ? `${added && n ? "+" : ""}${count(n)}` : "…"}</dd>
            </div>
          ))}
        </dl>
        {data && (data.latest.length ? (
          <ul aria-label="Newest customers" className="divide-y divide-border border-t border-border">
            {data.latest.map((c) => (
              <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2.5 text-sm">
                <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{c.full_name || c.email}</span>
                <span className="text-xs text-text-muted">{joined(c)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-text-muted">No customers yet. They show here as they join your store.</p>
        ))}
      </div>
    </section>
  );
}
