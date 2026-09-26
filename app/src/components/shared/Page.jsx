export default function Page({ children, className = '' }) {
  return (
    <div className={`min-w-0 space-y-4 ${className}`}>
      {children}
    </div>
  );
}
