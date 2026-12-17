import * as React from "react";
import { LayoutGroup, motion } from "motion/react";
import Button from "./Button.jsx";

const LayoutContext = React.createContext("2col");

const LAYOUT_CONFIGS = [
  // Square photos, one per row: centered and capped on wider screens
  // (tablets, computers) so each photo fills its card without getting huge.
  // The cap also follows the window's height, so a whole card (photo plus
  // name, price and buttons, about 16rem with the header) fits on a laptop
  // screen
  {
    mode: "list",
    className: "flex flex-col space-y-3 w-full md:max-w-[min(30rem,calc(100svh-16rem))] md:min-w-80 md:mx-auto",
    label: "List view",
  },
  { mode: "2col", className: "grid grid-cols-2 gap-4", label: "2 column" },
  {
    mode: "4col",
    className: "grid grid-cols-2 md:grid-cols-4 gap-4",
    label: "4 column",
  },
];

const ANIMATION_VARIANTS = {
  container: {
    list: { transition: { staggerChildren: 0.02 } },
    "2col": { transition: { staggerChildren: 0.05 } },
    "4col": { transition: { staggerChildren: 0.08 } },
  },
  card: {
    hidden: { opacity: 0, y: 16 },
    visible: { opacity: 1, y: 0 },
  },
};

const LayoutButton = ({ isSelected, onClick, isMiddle, label, mode }) => (
  <div className={`relative ${mode === "4col" ? "hidden md:block" : ""}`}>
    {isSelected && (
      <motion.div
        className="absolute inset-0 bg-text/10 rounded-sm"
        layoutId="layout-toggle-bg"
        transition={{ type: "spring", stiffness: 400, damping: 35 }}
      />
    )}
    <Button
      onClick={onClick}
      variant="ghost"
      size="sm"
      className={`relative rounded-sm text-xs px-3 py-1.5 h-auto
        ${isMiddle ? "border-x border-text/25" : ""}
        ${isSelected ? "text-text" : "text-text-muted hover:text-text"}
      `}
    >
      {label}
    </Button>
  </div>
);

// Phones and tablets (narrow screens, or a touch screen such as an iPad
// in landscape) start in List view, where each photo is big; computers
// start in 2 columns. A shopper's own pick is remembered on their device
// and wins next time (4 columns, a wide-screen option, falls back to 2 on
// a phone).
const LAYOUT_KEY = "syncstock_card_layout";
const isPhoneOrTablet = () =>
  typeof window !== "undefined" && window.matchMedia("(max-width: 1023px), (pointer: coarse)").matches;
const startIndex = () => {
  let saved = null;
  try {
    saved = localStorage.getItem(LAYOUT_KEY);
  } catch {
    // storage blocked: use the default
  }
  const narrow = typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
  if (saved === "4col" && narrow) saved = "2col";
  const i = LAYOUT_CONFIGS.findIndex((c) => c.mode === saved);
  if (i !== -1) return i;
  return isPhoneOrTablet() ? 0 : 1;
};
const rememberLayout = (mode) => {
  try {
    localStorage.setItem(LAYOUT_KEY, mode);
  } catch {
    // storage blocked: the pick lasts for this visit
  }
};

export const ContainerToggle = React.forwardRef(
  ({ children, className = "", ...props }, ref) => {
    const [modeIndex, setModeIndex] = React.useState(startIndex);
    const currentConfig = LAYOUT_CONFIGS[modeIndex];

    return (
      <LayoutContext.Provider value={currentConfig.mode}>
        <div ref={ref} className={className} {...props}>
          <div className="mb-4 flex w-fit rounded-sm border border-text/25 bg-surface overflow-hidden">
            {LAYOUT_CONFIGS.map((config, idx) => (
              <LayoutButton
                key={config.mode}
                isSelected={modeIndex === idx}
                onClick={() => {
                  setModeIndex(idx);
                  rememberLayout(config.mode);
                }}
                isMiddle={idx > 0 && idx < LAYOUT_CONFIGS.length - 1}
                label={config.label}
                mode={config.mode}
              />
            ))}
          </div>
          <LayoutGroup>
            <motion.div
              layout
              variants={ANIMATION_VARIANTS.container}
              initial="hidden"
              animate={currentConfig.mode}
              className={currentConfig.className}
            >
              {children}
            </motion.div>
          </LayoutGroup>
        </div>
      </LayoutContext.Provider>
    );
  },
);
ContainerToggle.displayName = "ContainerToggle";

export const CellToggle = React.forwardRef(
  ({ className = "", onClick, children, ...props }, ref) => {
    const layout = React.useContext(LayoutContext);

    return (
      <motion.div
        layout
        variants={ANIMATION_VARIANTS.card}
        initial="hidden"
        animate="visible"
        whileHover={{ scale: layout === "list" ? 1 : 1.02 }}
        transition={{ type: "spring", stiffness: 300, damping: 28 }}
        exit="hidden"
        // content-visibility: cards far off screen aren't drawn (long lists
        // of photos ran iPhone Safari out of memory); the browser keeps
        // each card's last size so scrolling doesn't jump. overflow: clip
        // (where supported) also stops the card itself from being scrolled
        // (scrolling something inside it into view used to shift the card
        // and show the hidden Details panel)
        className={`bg-linear-to-b from-card to-card-end border border-border rounded-xl overflow-hidden supports-[overflow:clip]:overflow-clip cursor-pointer hover:border-text/20 transition-colors [content-visibility:auto] [contain-intrinsic-size:auto_320px] ${className}`}
        onClick={onClick}
        ref={ref}
        {...props}
      >
        {typeof children === "function" ? children(layout) : children}
      </motion.div>
    );
  },
);
CellToggle.displayName = "CellToggle";

export function useLayout() {
  return React.useContext(LayoutContext);
}
