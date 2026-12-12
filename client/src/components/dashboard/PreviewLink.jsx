import { Link as RouterLink } from "react-router-dom";
import { usePreviewMode } from "../../lib/previewMode.js";

// A link, except inside the landing page preview (plain text there)
export default function PreviewLink({ to, children, ...props }) {
  const preview = usePreviewMode();
  if (preview) return <span className={props.className}>{children}</span>;
  return (
    <RouterLink to={to} {...props}>
      {children}
    </RouterLink>
  );
}
