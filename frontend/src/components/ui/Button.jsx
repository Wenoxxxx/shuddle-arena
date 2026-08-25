export default function Button({ children, className = '', ...props }) {
  return (
    <button 
      className={`bg-brand-accent text-white px-[var(--btn-padding-x)] py-[var(--btn-padding-y)] m-[var(--btn-margin)] rounded-[var(--btn-radius)] font-medium hover:bg-[#094d12] transition-all duration-300 shadow-[0_4px_14px_0_rgba(12,96,23,0.39)] hover:shadow-[0_6px_20px_rgba(12,96,23,0.23)] hover:-translate-y-0.5 ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
