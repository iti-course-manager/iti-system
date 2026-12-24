"use client";

import { motion, useReducedMotion } from "framer-motion";

export function TableSkeleton({ rows = 8 }: { rows?: number }) {
  const reduceMotion = useReducedMotion();
  const shimmer =
    "bg-[linear-gradient(100deg,#16161c_30%,#232329_50%,#16161c_70%)] bg-[length:200%_100%] animate-shimmer";
  return (
    <motion.div
      className="glass-panel space-y-4 p-5"
      initial={reduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      aria-hidden="true"
    >
      <div className={`h-8 w-64 rounded-lg ${shimmer}`} />
      {Array.from({ length: rows }, (_, i) => (
        <motion.div
          key={i}
          className="flex items-center gap-3"
          initial={reduceMotion ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, delay: reduceMotion ? 0 : Math.min(i, 6) * 0.02 }}
        >
          <div className={`h-6 w-40 rounded-md ${shimmer}`} />
          <div className={`h-6 flex-1 rounded-md ${shimmer}`} />
          <div className={`hidden h-6 w-28 rounded-md sm:block ${shimmer}`} />
          <div className={`hidden h-6 w-28 rounded-md md:block ${shimmer}`} />
        </motion.div>
      ))}
    </motion.div>
  );
}
