import { Link, useLocation } from 'react-router-dom';
import { CreditCard, Settings, ShieldCheck, Trash2 } from 'lucide-react';

const SYSTEM_TABS = [
  { to: '/admin/payments', label: 'Payments', Icon: CreditCard },
  { to: '/admin/settings', label: 'Settings', Icon: Settings },
  { to: '/admin/security', label: 'Security', Icon: ShieldCheck },
  { to: '/admin/recently-deleted', label: 'Recently Deleted', Icon: Trash2 },
] as const;

export function AdminSystemHubTabs() {
  const { pathname } = useLocation();

  return (
    <nav
      aria-label="System management sections"
      className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5"
    >
      {SYSTEM_TABS.map(({ to, label, Icon }) => {
        const active = pathname === to || pathname.startsWith(`${to}/`);
        return (
          <Link
            key={to}
            to={to}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[12px] font-bold whitespace-nowrap transition-all ${
              active
                ? 'bg-[#087A55] text-white shadow-xs'
                : 'border border-[#E1EAE5] bg-white text-[#4A5C56] hover:border-[#CBE4D8] hover:bg-[#F0F6F3] hover:text-[#172B25]'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
