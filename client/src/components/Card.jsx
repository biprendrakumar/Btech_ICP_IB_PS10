export function Card({
  children,
  className = '',
  padding = 'p-5 sm:p-6',
  ...props
}) {
  return (
    <div
      className={`rounded-2xl border border-slate-200/80 bg-[#FFFFFF] shadow-sm ${padding} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export default Card;
