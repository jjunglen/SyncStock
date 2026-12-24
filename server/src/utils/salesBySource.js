// The dashboard's "Sales by source" rows: one per channel that had a click
// or a sale, best earner first. clicks is null where none are saved
// (LabSync links, and sales whose click is gone).
const NO_CLICKS = ["labsync", "other"];

const mergeSources = (clicks, sold) => {
  const rows = new Map();
  const row = (channel) => {
    if (!rows.has(channel)) {
      rows.set(channel, { channel, clicks: NO_CLICKS.includes(channel) ? null : 0, sales: 0, assisted: 0, revenue: 0 });
    }
    return rows.get(channel);
  };
  for (const c of clicks) row(c.channel).clicks = c.clicks;
  for (const { channel, sales, assisted, revenue } of sold) Object.assign(row(channel), { sales, assisted, revenue });
  return [...rows.values()].sort((a, b) => b.revenue - a.revenue || b.sales - a.sales || (b.clicks || 0) - (a.clicks || 0));
};

module.exports = { mergeSources };
