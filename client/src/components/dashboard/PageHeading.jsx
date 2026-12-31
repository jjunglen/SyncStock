import { LuCircleCheck } from "react-icons/lu";

// A merchant page's name with its icon, and "Saved" at the end of the row
// on pages that save as you go
export default function PageHeading({ icon: Icon, saved, className = "mb-2", children }) {
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <div className="p-2 bg-primary/10 rounded-lg">
        <Icon size={18} className="text-text" />
      </div>
      <h1 className="font-display text-2xl font-semibold">{children}</h1>
      {saved && (
        <span className="ml-auto text-xs text-live flex items-center gap-1">
          <LuCircleCheck size={13} /> {saved}
        </span>
      )}
    </div>
  );
}
