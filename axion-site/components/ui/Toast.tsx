"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Glass } from "@/components/ui/Glass";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { SPRING } from "./Sheet";

/** Aviso curto no pé da tela (mola na entrada, some sozinho). Anunciado por leitores. */
export function Toast({ message }: { message: string | null }) {
  const reduce = useReducedMotion();
  const full = useTheme().prefs.motion === "full" && !reduce;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--composer-h,120px)+10px)] z-[80] flex justify-center px-4" aria-live="polite">
      <AnimatePresence>
        {message && (
          <motion.div
            key={message}
            role="status"
            initial={full ? { opacity: 0, y: 16, scale: 0.94 } : { opacity: 0 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: full ? SPRING : { duration: 0.14 } }}
            exit={{ opacity: 0, y: 8, transition: { duration: 0.14 } }}
          >
            <Glass radius={14} rim={8} blur={18} specular={false} className="toast max-w-[min(88vw,420px)]">
              {message}
            </Glass>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
