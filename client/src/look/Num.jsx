import NumberFlow from "@number-flow/react";

// A count whose digits roll up or down when it changes. Stays still for
// anyone who asked their device for less motion.
export const Num = ({ n }) => <NumberFlow className="k-roll" value={Number(n) || 0} format={{ useGrouping: true }} />;
