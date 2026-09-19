export default function Logo({ className = '' }) {
  return (
    <div className={`flex-shrink-0 flex items-center cursor-pointer transition-opacity duration-150 hover:opacity-90 ${className}`}>
      <span className="font-display text-2xl text-brand-accent font-bold tracking-tight">Shuddle Arena</span>
    </div>
  );
}
