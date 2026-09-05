export default function Page({ children, className = '' }) {
  return (
    <div className={`space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 ${className}`}>
      {children}
    </div>
  );
}
