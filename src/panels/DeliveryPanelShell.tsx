import '../styles/delivery.css';
import { DeliveryPortalPage } from '../pages/delivery/DeliveryPortalPage';

/**
 * Strictly isolated Delivery Portal panel shell.
 * Zero Customer Storefront, Admin Panel, Cart, Wishlist, Language,
 * Toast, AuthProvider, or Global Realtime subscriptions are mounted here.
 */
export function DeliveryPanelShell() {
  return <DeliveryPortalPage />;
}
