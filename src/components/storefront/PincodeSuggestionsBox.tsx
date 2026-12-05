import { AlertCircle, Check, Loader2, MapPin } from 'lucide-react';
import type { PincodeSuggestion } from '../../utils/locationHelpers';

interface PincodeSuggestionsBoxProps {
  pincode: string;
  loading: boolean;
  error?: string;
  suggestions: PincodeSuggestion[];
  selectedLocality?: string;
  onSelectSuggestion: (suggestion: PincodeSuggestion) => void;
  compact?: boolean;
}

export function PincodeSuggestionsBox({
  pincode,
  loading,
  error,
  suggestions,
  selectedLocality,
  onSelectSuggestion,
  compact = false,
}: PincodeSuggestionsBoxProps) {
  if (!loading && !error && suggestions.length === 0) {
    return null;
  }

  const normalizedSelected = (selectedLocality ?? '').trim().toLowerCase();

  return (
    <div className={compact ? 'mt-1.5' : 'mt-2'}>
      {loading && (
        <div className="flex items-center gap-2 rounded-xl border border-[#E7D8FA] bg-[#FAF6FF] px-3 py-2 text-[11.5px] font-semibold text-[#6A11CB]">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
          <span>Searching locations for PIN {pincode}...</span>
        </div>
      )}

      {!loading && error && (
        <div
          role="alert"
          className="flex items-start gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-left text-[11.5px] font-medium text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!loading && !error && suggestions.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-[#DEC9FA] bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-[#F2E8FF] bg-[#FAF6FF] px-2.5 py-1.5">
            <span className="text-[10.5px] font-bold uppercase tracking-wide text-[#6A11CB]">
              Select Post Office / Locality ({suggestions.length})
            </span>
            <span className="font-mono text-[10.5px] font-bold text-[#6E5B85]">
              PIN {pincode}
            </span>
          </div>
          <div
            role="listbox"
            aria-label="Location suggestions for PIN code"
            className={`${
              compact ? 'max-h-36' : 'max-h-44'
            } divide-y divide-[#F5EEFF] overflow-y-auto overscroll-contain`}
          >
            {suggestions.map((item) => {
              const isSelected =
                Boolean(normalizedSelected) &&
                item.postOffice.toLowerCase() === normalizedSelected;
              const metaParts = [
                item.block && item.block.toLowerCase() !== item.postOffice.toLowerCase()
                  ? item.block
                  : undefined,
                item.district,
                item.state,
              ].filter(Boolean);

              return (
                <button
                  key={`${item.pincode}-${item.postOffice}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => onSelectSuggestion(item)}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-2 text-left transition-colors ${
                    isSelected
                      ? 'bg-[#F3E8FF] text-[#2B0B4E]'
                      : 'bg-white text-[#1E1035] hover:bg-[#FAF6FF] active:bg-[#F3E8FF]'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <MapPin
                      className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                        isSelected ? 'text-[#6A11CB]' : 'text-[#9B7AC7]'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[12px] font-bold leading-snug text-[#1E1035]">
                          {item.postOffice}
                        </span>
                        {item.branchType && (
                          <span className="shrink-0 rounded bg-[#F5EEFF] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#6A11CB]">
                            {item.branchType.replace(' Post Office', '')}
                          </span>
                        )}
                      </div>
                      {metaParts.length > 0 && (
                        <p className="truncate text-[10.5px] font-medium text-[#685782]">
                          {metaParts.join(', ')}
                        </p>
                      )}
                    </div>
                  </div>
                  {isSelected && (
                    <Check className="h-4 w-4 shrink-0 text-[#6A11CB] stroke-[2.5]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
