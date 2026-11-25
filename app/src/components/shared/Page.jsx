export default function Page({ children, className = '' }) {
  return (
    <div className={`relative mx-auto min-w-0 w-full max-w-[1280px] space-y-5 ${className}`}>
      {children}
    </div>
  );
}
