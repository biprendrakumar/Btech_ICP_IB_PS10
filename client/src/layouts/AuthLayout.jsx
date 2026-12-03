import { Link, Outlet } from 'react-router-dom';
import { Flame } from 'lucide-react';

export function AuthLayout({ children }) {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAFAFB]">
      <header className="w-full border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-lg font-extrabold tracking-tight text-slate-900"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FF5A5F] text-white shadow-xs">
              <Flame className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>TeamUp</span>
          </Link>
          <Link
            to="/"
            className="text-sm font-medium text-slate-600 transition-colors hover:text-slate-900"
          >
            Back to home
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-md">{children || <Outlet />}</div>
      </main>
    </div>
  );
}

export default AuthLayout;
