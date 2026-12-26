import React from 'react';
import { motion } from 'motion/react';

export interface AnimatedFeedbackCardProps {
  children: React.ReactNode;
  index?: number;
  justSubmitted?: boolean;
  className?: string;
}

/**
 * Reusable AnimatedFeedbackCard wrapper that provides:
 * - GPU-composited staggered entrance animation for feedback list items
 * - Success-pulse glow & crisp ring highlight immediately upon form submission
 */
export const AnimatedFeedbackCard: React.FC<AnimatedFeedbackCardProps> = ({
  children,
  index = 0,
  justSubmitted = false,
  className = '',
}) => {
  const staggerDelay = Math.min(index * 0.055, 0.35);

  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.985 }}
      animate={
        justSubmitted
          ? {
              opacity: 1,
              y: 0,
              scale: [1, 1.014, 1],
              boxShadow: [
                '0 0 0 0 rgba(16, 185, 129, 0)',
                '0 0 0 8px rgba(16, 185, 129, 0.28)',
                '0 0 0 0 rgba(16, 185, 129, 0)',
              ],
            }
          : { opacity: 1, y: 0, scale: 1 }
      }
      transition={{
        duration: justSubmitted ? 0.55 : 0.28,
        delay: justSubmitted ? 0 : staggerDelay,
        ease: [0.16, 1, 0.3, 1],
      }}
      className={`relative rounded-2xl transition-colors ${
        justSubmitted ? 'ring-2 ring-emerald-400/70' : ''
      } ${className}`}
    >
      {children}
    </motion.div>
  );
};
