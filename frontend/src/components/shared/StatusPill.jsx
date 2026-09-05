const tones = {
  success: 'bg-green-100 text-green-700',
  warning: 'bg-amber-100 text-amber-700',
  info: 'bg-blue-100 text-blue-700',
  danger: 'bg-red-100 text-red-700',
  neutral: 'bg-gray-200 text-gray-600',
  brand: 'bg-brand-accent/10 text-brand-accent',
  accent: 'bg-brand-accent text-white',
};

export default function StatusPill({ tone = 'neutral', children, className = '' }) {
  return (
    <span className={`w-fit rounded-full px-2.5 py-1 text-[10px] font-semibold ${tones[tone] ?? tones.neutral} ${className}`}>
      {children}
    </span>
  );
}
