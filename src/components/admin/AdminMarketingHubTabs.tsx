import React from 'react';
import { Image as ImageIcon, Megaphone, Sparkles, Tag } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';

export type MarketingHubTab = 'SLIDING' | '3D' | 'OFFERS' | 'POPUPS';

interface AdminMarketingHubTabsProps {
  activeTab: MarketingHubTab;
  onSelectBannerTab?: (tab: 'SLIDING' | '3D') => void;
}

export const AdminMarketingHubTabs: React.FC<AdminMarketingHubTabsProps> = ({
  activeTab,
  onSelectBannerTab,
}) => {
  const navigate = useNavigate();
  const location = useLocation();

  const handleSelect = (tab: MarketingHubTab) => {
    if (tab === 'OFFERS') {
      if (location.pathname !== '/admin/offers') {
        navigate('/admin/offers');
      }
      return;
    }

    if (tab === 'POPUPS') {
      if (location.pathname !== '/admin/popups') {
        navigate('/admin/popups');
      }
      return;
    }

    if (location.pathname.startsWith('/admin/banners') && onSelectBannerTab) {
      onSelectBannerTab(tab);
    } else {
      navigate(tab === '3D' ? '/admin/banners?tab=3d' : '/admin/banners');
    }
  };

  const items: Array<{ key: MarketingHubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: 'SLIDING', label: 'Banners', icon: ImageIcon },
    { key: '3D', label: '3D Hero', icon: Sparkles },
    { key: 'OFFERS', label: 'Offers', icon: Tag },
    { key: 'POPUPS', label: 'Popup Manager', icon: Megaphone },
  ];

  return (
    <div className="grid grid-cols-2 gap-1 rounded-[14px] border border-[#E1EAE5] bg-[#EAF2EE] p-1 sm:grid-cols-4">
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = activeTab === item.key;
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => handleSelect(item.key)}
            className={`flex h-9 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] px-2 text-[12px] font-semibold transition-all ${
              isActive
                ? 'bg-[#087A55] text-white shadow-[0_3px_10px_rgba(8,122,85,0.2)]'
                : 'text-[#4A5C56] hover:bg-white/60 hover:text-[#172B25]'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
};
