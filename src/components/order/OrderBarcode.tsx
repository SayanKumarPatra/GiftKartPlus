import { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';
import { sanitizeOrderBarcodeValue } from '../../utils/orderBarcode';

interface OrderBarcodeProps {
  orderNumber: string;
  align?: 'center' | 'left';
}

/**
 * Compact, borderless Code 128 dynamic barcode rendered directly under Order ID.
 * Encodes ONLY the safe Order Reference (e.g. GK-2026-0066) with zero PII,
 * zero extra box/border/background, and crisp quiet zones for reliable mobile scanning.
 */
export function OrderBarcode({ orderNumber, align = 'center' }: OrderBarcodeProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const safeValue = sanitizeOrderBarcodeValue(orderNumber);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || !safeValue) return;

    try {
      JsBarcode(svgEl, safeValue, {
        format: 'CODE128',
        lineColor: '#111111',
        background: 'transparent',
        width: 1.55,
        height: 44,
        displayValue: false,
        margin: 0,
        marginLeft: 10,
        marginRight: 10,
        marginTop: 2,
        marginBottom: 2,
      });
      svgEl.setAttribute('role', 'img');
      svgEl.setAttribute('aria-label', `Order barcode ${safeValue}`);
    } catch {
      // Fallback: clear SVG if an unexpected character ever slips through
      while (svgEl.firstChild) {
        svgEl.removeChild(svgEl.firstChild);
      }
    }
  }, [safeValue]);

  if (!safeValue) return null;

  return (
    <div
      className={`flex flex-col ${
        align === 'left' ? 'items-start' : 'items-center'
      } pt-1 pb-0.5 select-none`}
    >
      <svg
        ref={svgRef}
        className="h-[46px] max-w-[235px] w-auto"
        aria-label={`Order barcode ${safeValue}`}
      />
      <span className="mt-0.5 text-[12px] font-bold tracking-[0.04em] tabular-nums text-[#230B44]">
        {safeValue}
      </span>
    </div>
  );
}
