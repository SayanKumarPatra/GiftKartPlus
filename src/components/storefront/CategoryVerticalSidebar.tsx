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
 * - Mobile (`variant="mobile"`): Preserved compact vertical icon-above-label strip
 * - Desktop (`variant="desktop"`): Spacious horizontal icon + label + item count sidebar
 */
export function CategoryVerticalSidebar({
  categories,
  activeCategoryId,
  onSelectCategory,
  translateCategory,
  variant,
}: CategoryVerticalSidebarProps) {
  const isMobile = variant === 'mobile';

  if (isMobile) {
    return (
      <aside
        aria-label="Gift Categories"
        className="sticky top-[56px] max-h-[calc(100dvh-134px)] w-[88px] shrink-0 self-start overflow-y-auto border-r border-[#EFE5FA] bg-white pb-6 no-scrollbar min-[360px]:w-[94px] min-[390px]:w-[100px] min-[412px]:w-[106px]"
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
                  className={`group relative flex min-h-[72px] w-full cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden px-1 py-2.5 text-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#7C1FD1]/40 ${
                    isSelected
                      ? 'bg-[linear-gradient(to_top,rgba(147,51,234,0.16)_0%,rgba(236,72,153,0.08)_46%,rgba(255,255,255,0)_100%)]'
                      : 'bg-transparent hover:bg-[#FCF9FF]'
                  }`}
                >
                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-2 left-0 w-[3.5px] rounded-r-full bg-gradient-to-b from-[#7C1FD1] to-[#A81CCB]"
                    />
                  )}

                  <CategoryArtworkIcon
                    slug={group.slug}
                    categoryId={group.categoryId}
                    className="h-[34px] w-[34px] shrink-0 transition-transform duration-150 group-active:scale-95 min-[390px]:h-[36px] min-[390px]:w-[36px]"
                  />

                  <span
                    className={`block max-w-full overflow-hidden text-ellipsis whitespace-nowrap leading-[1.2] ${
                      isLongLabel
                        ? 'text-[9.5px] tracking-[-0.03em] min-[390px]:text-[10px]'
                        : 'text-[10.5px] tracking-[-0.015em] min-[390px]:text-[11px]'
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

  return (
    <aside
      aria-label="Gift Categories"
      className="sticky top-[130px] max-h-[calc(100vh-152px)] w-[240px] shrink-0 self-start overflow-y-auto rounded-2xl border border-[#EAE0F6] bg-white p-2 no-scrollbar xl:w-[258px]"
    >
      <ul className="space-y-1">
        {categories.map((group) => {
          const isSelected = group.id === activeCategoryId;
          const localizedLabel = translateCategory(group.label);

          return (
            <li key={group.id}>
              <button
                type="button"
                onClick={() => onSelectCategory(group.id)}
                aria-current={isSelected ? 'true' : undefined}
                title={localizedLabel}
                className={`group relative flex w-full cursor-pointer items-center justify-between gap-2.5 overflow-hidden rounded-xl px-3 py-2.5 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#6A11CB]/40 ${
                  isSelected
                    ? 'bg-gradient-to-r from-[#F5ECFF] to-[#FFF2F8] text-[#4C0D8A]'
                    : 'bg-transparent text-[#2B1745] hover:bg-[#FAF6FF] hover:text-[#6A11CB]'
                }`}
              >
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-2 left-0 w-[3.5px] rounded-r-full bg-gradient-to-b from-[#6A11CB] to-[#FF4D8D]"
                  />
                )}

                <span className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                      isSelected
                        ? 'bg-white shadow-2xs ring-1 ring-[#EBD8FF]'
                        : 'bg-[#FAF6FF] group-hover:bg-white'
                    }`}
                  >
                    <CategoryArtworkIcon
                      slug={group.slug}
                      categoryId={group.categoryId}
                      className="h-7 w-7 shrink-0 transition-transform duration-150 group-hover:scale-105"
                    />
                  </span>
                  <span
                    className={`truncate text-[13px] leading-snug ${
                      isSelected ? 'font-bold text-[#4C0D8A]' : 'font-semibold'
                    }`}
                  >
                    {localizedLabel}
                  </span>
                </span>

                <span
                  className={`shrink-0 text-[11.5px] font-bold tabular-nums ${
                    isSelected ? 'text-[#6A11CB]' : 'text-[#8C7AA3]'
                  }`}
                >
                  {group.products.length}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
