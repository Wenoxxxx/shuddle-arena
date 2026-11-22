import { cn } from '@/lib/utils';

/**
 * Soft-glass surface. Variants: default, tinted-green, tinted-neutral, highlight.
 * Pass revealIndex for staggered page entrance.
 */
export default function GlassCard({ variant = 'default', lift = true, revealIndex, className, children, ...props }) {
  const tints = { default: undefined, green: 'green', neutral: 'neutral', highlight: 'highlight' };
  return (
    <div
      className={cn('glass-card', lift && 'lift', revealIndex !== undefined && 'reveal', className)}
      data-tint={tints[variant]}
      style={revealIndex !== undefined ? { '--reveal-index': revealIndex } : undefined}
      {...props}
    >
      {children}
    </div>
  );
}
