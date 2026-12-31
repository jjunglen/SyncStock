import { useState } from "react";

// A table that sorts by its column headings (Pricing's two tables). Starts
// by status; the first tap on a column sorts the way that's most useful,
// the next flips it. Ties, and rows with nothing in that column (always
// last), go by rank: the highest first.
//   columns — [{ key, label, value(row), firstDir }], one of them "status"
export default function useSortedRows(columns, rank) {
  const [sort, setSort] = useState({ key: "status", dir: "desc" });
  const sortBy = (col) =>
    setSort((cur) =>
      cur.key === col.key ? { key: col.key, dir: cur.dir === "asc" ? "desc" : "asc" } : { key: col.key, dir: col.firstDir },
    );

  const { value } = columns.find((c) => c.key === sort.key);
  const sorted = (rows) =>
    [...rows].sort((a, b) => {
      const x = value(a);
      const y = value(b);
      if (x == null || y == null) return x == null ? (y == null ? rank(b) - rank(a) : 1) : -1;
      const diff = typeof x === "string" ? x.localeCompare(y) : Number(x) - Number(y);
      return (sort.dir === "asc" ? diff : -diff) || rank(b) - rank(a);
    });
  return { sort, sortBy, sorted };
}
