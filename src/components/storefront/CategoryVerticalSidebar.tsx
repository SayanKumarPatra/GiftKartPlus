import type { PopulatedCategoryGroup } from '../../utils/storefrontHelpers';
import { CategoryArtworkIcon } from './CategoryArtworkIcon';

interface CategoryVerticalSidebarProps {
  categories: PopulatedCategoryGroup[];
  activeCategoryId: string;
  onSelectCategory: (id: string) => void;
  translateCategory: (label: string) => string;
  variant: 'mobile' | 'desktop';
}

/**
 * Clean vertical category sidebar shared across Mobile and Desktop Categories pages.
 * - Pure white canvas with subtle hairline divider lines (zero boxes, cards, shadows, or glow)
 * - Icon stacked above a single-line category label
 * - Selected item displays a soft bottom-to-top purple-pink gradient fade confined strictly inside its own bounds
 *   plus a slim purple vertical indicator bar on its left edge
 */
export function CategoryVerticalSidebar({
  categories,
  activeCategoryId,
  onSelectCategory,
  translateCategory,
  variant,
}: CategoryVerticalSidebarProps) {
  const isMobile = variant === 'mobile';

  return (
    <aside
      aria-label="Gift Categories"
      className={
        isMobile
          ? 'sticky top-[56px] max-h-[calc(100dvh-134px)] w-[88px] shrink-0 self-start overflow-y-auto border-r border-[#EFE5FA] bg-white pb-6 no-scrollbar min-[360px]:w-[94px] min-[390px]:w-[100px] min-[412px]:w-[106px]'
          : 'sticky top-24 max-h-[calc(100vh-112px)] w-[136px] shrink-0 self-start overflow-y-auto border-r border-[#EFE5FA] bg-white pb-6 no-scrollbar xl:w-[148px]'
      }
    >
      <ul className="divide-y divide-[#F4ECFC]">
        {categories.map((group) => {
          const isSelected = group.id === activeCategoryId;
          const localizedLabel = translateCategory(group.label);
          const isLongLabel = localizedLabel.length > 12;

          return (
            <li key={group.id}>
              <button
                type="button"
                onClick={() => onSelectCategory(group.id)}
                aria-current={isSelected ? 'true' : undefined}
                title={localizedLabel}
                className={`group relative flex w-full cursor-pointer flex-col items-center justify-center overflow-hidden text-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#7C1FD1]/40 ${
                  isMobile
                    ? 'min-h-[72px] gap-1 px-1 py-2.5'
                    : 'min-h-[84px] gap-1.5 px-2 py-3'
                } ${
                  isSelected
                    ? 'bg-[linear-gradient(to_top,rgba(147,51,234,0.16)_0%,rgba(236,72,153,0.08)_46%,rgba(255,255,255,0)_100%)]'
                    : 'bg-transparent hover:bg-[#FCF9FF]'
                }`}
              >
                {/* Slim Left Vertical Purple Indicator (strictly inside selected bounds) */}
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-2 left-0 w-[3.5px] rounded-r-full bg-gradient-to-b from-[#7C1FD1] to-[#A81CCB]"
                  />
                )}

                <CategoryArtworkIcon
                  slug={group.slug}
                  categoryId={group.categoryId}
                  className={
                    isMobile
                      ? 'h-[34px] w-[34px] shrink-0 transition-transform duration-150 group-active:scale-95 min-[390px]:h-[36px] min-[390px]:w-[36px]'
                      : 'h-[40px] w-[40px] shrink-0 transition-transform duration-150 group-hover:scale-[1.04]'
                  }
                />

                <span
                  className={`block max-w-full overflow-hidden text-ellipsis whitespace-nowrap leading-[1.2] ${
                    isMobile
                      ? isLongLabel
                        ? 'text-[9.5px] tracking-[-0.03em] min-[390px]:text-[10px]'
                        : 'text-[10.5px] tracking-[-0.015em] min-[390px]:text-[11px]'
                      : isLongLabel
                        ? 'text-[11.5px] tracking-[-0.02em]'
                        : 'text-[12px] tracking-[-0.01em]'
                  } ${
                    isSelected
                      ? 'font-bold text-[#4C0D8A]'
                      : 'font-semibold text-[#23103A] group-hover:text-[#6A11CB]'
                  }`}
                >
                  {localizedLabel}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
