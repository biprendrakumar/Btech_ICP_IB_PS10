import { useState } from 'react';

const SIZE_CLASSES = {
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-16 w-16 text-lg',
  xl: 'h-20 w-20 text-xl',
};

function getInitials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TU';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Avatar({ src, name = '', size = 'md', className = '' }) {
  const [imgFailed, setImgFailed] = useState(false);
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.md;

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={name ? `${name}'s avatar` : 'User avatar'}
        onError={() => setImgFailed(true)}
        className={`shrink-0 rounded-2xl object-cover ring-1 ring-slate-200 ${sizeClass} ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={name ? `${name} initials` : 'User initials'}
      className={`flex shrink-0 items-center justify-center rounded-2xl bg-indigo-50 font-bold text-[#4F46E5] ring-1 ring-indigo-100 ${sizeClass} ${className}`}
    >
      {getInitials(name)}
    </div>
  );
}

export default Avatar;
