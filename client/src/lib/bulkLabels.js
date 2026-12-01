// Words for bulk offers (pages/dashboard/BulkOffersPage.jsx and
// components/bulk/BulkOffersTab.jsx): a post's condition and box

export const CONDITIONS = [
  { key: "new", label: "Brand new" },
  { key: "used", label: "Pre-owned" },
];

export const BOXES = [
  { key: "original", label: "Original box" },
  { key: "damaged", label: "Damaged box" },
  { key: "none", label: "No box" },
];

const labelOf = (list, key) => list.find((o) => o.key === key)?.label || null;

// "Size 10 · Brand new · Original box"
export const detailsLine = (post) =>
  [post.size ? `Size ${post.size}` : null, labelOf(CONDITIONS, post.condition), labelOf(BOXES, post.box)].filter(Boolean).join(" · ");
