import { DeliveryPortalError } from '../services/deliveryPortalService';

export type DeliveryLanguage = 'en' | 'bn';

export const DELIVERY_LANGUAGE_STORAGE_KEY = 'giftkart_delivery_portal_lang_v1';

/**
 * Reads persisted Delivery Portal language preference.
 * Default is strictly English ('en').
 */
export function loadDeliveryLanguage(): DeliveryLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem(DELIVERY_LANGUAGE_STORAGE_KEY);
    if (saved === 'bn' || saved === 'en') {
      return saved;
    }
  } catch {
    // Ignore storage access errors in restricted browsers
  }
  return 'en';
}

/**
 * Persists Delivery Portal language permanently across refreshes, lock/logout, and re-login.
 */
export function saveDeliveryLanguage(lang: DeliveryLanguage): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DELIVERY_LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export interface DeliveryCopy {
  pageTitle: string;
  brandBadge: string;
  backLabel: string;
  settingsLabel: string;
  menuLabel: string;
  lockPortal: string;
  storeHome: string;

  // Loading & availability states
  loadingPortal: string;
  connectionErrorTitle: string;
  connectionErrorFallback: string;
  setupRequiredTitle: string;
  setupRequiredBody: string;
  pinNotSetTitle: string;
  pinNotSetBody: string;
  portalDisabledTitle: string;
  portalDisabledBody: string;

  // Page 1: PIN Login
  pinTitle: string;
  pinSubtitle: string;
  pinPlaceholder: string;
  showPin: string;
  hidePin: string;
  pinSubmit: string;
  pinVerifying: string;
  pinHint: string;
  pinInvalidFallback: string;

  // Page 2: Home / Order Search
  searchTitle: string;
  searchSubtitle: string;
  scanBarcodeCta: string;
  orDivider: string;
  orderIdPlaceholder: string;
  clearInput: string;
  findOrderCta: string;
  searchingOrder: string;
  orderIdHint: string;
  enterValidOrderId: string;
  orderNotFoundFallback: string;

  // Page 3: Compact Bottom-Sheet Barcode / QR Scanner
  scannerTitle: string;
  scannerSubtitle: string;
  scannerGuide: string;
  scannerStarting: string;
  flashlightOn: string;
  flashlightOff: string;
  flashlightUnavailable: string;
  closeScanner: string;
  retryCamera: string;
  enterManually: string;
  cameraDeniedError: string;
  cameraNotFoundError: string;
  cameraInUseError: string;
  cameraHttpsError: string;
  cameraUnsupportedError: string;
  cameraGenericError: string;

  // Step Indicator
  stepDetails: string;
  stepDelivery: string;
  stepPayment: string;

  // Page 4: Order Details
  orderDetailsTitle: string;
  orderIdLabel: string;
  orderStatusLabel: string;
  paymentStatusLabel: string;
  paymentMethodLabel: string;
  paidBadge: string;
  unpaidBadge: string;
  customerInfoTitle: string;
  customerFallback: string;
  callCustomer: string;
  addressUnavailable: string;
  orderItemsTitle: string;
  qtyLabel: string;
  totalAmountPaidLabel: string;
  totalAmountDueLabel: string;
  proceedToDelivery: string;
  searchAnotherOrder: string;
  alreadyDeliveredNotice: string;
  notDeliverableNotice: string;

  // Page 5: Delivery Confirmation
  deliveryConfirmTitle: string;
  deliveryConfirmSubtitle: string;
  deliveringToLabel: string;
  handoverCheckboxLabel: string;
  deliveryNotePlaceholder: string;
  handoverRequiredError: string;
  prepaidReadyTitle: string;
  prepaidReadyBody: (amountFormatted: string) => string;
  proceedToPayment: string;
  completeDeliveryNow: string;
  backToDetails: string;

  // Page 6: Payment Confirmation
  paymentConfirmTitle: string;
  paymentConfirmSubtitle: string;
  amountToCollectLabel: string;
  selectPaymentMethod: string;
  cashOptionTitle: string;
  upiOptionTitle: string;
  dynamicQrBadge: string;
  cashConfirmCheckbox: (amountFormatted: string) => string;
  cashRequiredError: string;
  upiNotConfiguredTitle: string;
  upiNotConfiguredBody: string;
  upiNotConfiguredError: string;
  upiQrHeading: (payee: string) => string;
  upiQrGenerating: string;
  upiQrError: string;
  upiQrScanHint: string;
  upiVerificationWarning: string;
  upiUtrLabel: string;
  upiUtrPlaceholder: string;
  upiUtrInvalidError: string;
  upiVerifiedCheckbox: (amountFormatted: string) => string;
  upiVerifiedRequiredError: string;
  confirmPaymentAndDeliver: string;
  updatingDelivery: string;
  backToDeliveryConfirm: string;
  completeGenericError: string;

  // Completed Receipt
  completedTitle: string;
  completedSubtitle: string;
  deliveryStatusLabel: string;
  customerLabel: string;
  referenceUtrLabel: string;
  completedTimeLabel: string;
  scanNextOrder: string;
  backToOrderSearch: string;

  // Page 7: Settings
  settingsTitle: string;
  settingsSubtitle: string;
  languageSectionTitle: string;
  languageSectionDesc: string;
  englishLabel: string;
  englishSub: string;
  bengaliLabel: string;
  bengaliSub: string;
  languageSavedNote: string;
  scannerSoundSectionTitle: string;
  scannerSoundSectionDesc: string;
  scannerSoundToggleLabel: string;
  scannerSoundEnabledSub: string;
  scannerSoundDisabledSub: string;
  scannerSoundTestCta: string;
  accessSectionTitle: string;
  partnerRoleLabel: string;
  partnerRoleValue: string;
  sessionStatusLabel: string;
  sessionActiveValue: string;
  sessionLockedValue: string;
  doneBackCta: string;
}

const EN_COPY: DeliveryCopy = {
  pageTitle: 'GiftKart Delivery Portal',
  brandBadge: 'Delivery',
  backLabel: 'Go back',
  settingsLabel: 'Settings',
  menuLabel: 'Menu',
  lockPortal: 'Lock / Sign Out',
  storeHome: 'GiftKart Store',

  loadingPortal: 'Preparing Delivery Portal...',
  connectionErrorTitle: 'Connection Issue',
  connectionErrorFallback: 'Unable to load Delivery Portal status.',
  setupRequiredTitle: 'Delivery Portal Setup Required',
  setupRequiredBody:
    'The store administrator needs to complete the one-time setup and set a Delivery PIN in Admin Panel → Settings → Delivery Portal & UPI QR.',
  pinNotSetTitle: 'Delivery PIN Not Configured',
  pinNotSetBody:
    'A Delivery Portal PIN is required to protect customer details. Please set a 4–8 digit Access PIN in Admin Panel → Settings → Delivery Portal & UPI QR.',
  portalDisabledTitle: 'Delivery Portal Temporarily Disabled',
  portalDisabledBody:
    'The store administrator has temporarily paused Delivery Portal access. Please contact the store admin.',

  pinTitle: 'Verify Delivery PIN',
  pinSubtitle: 'Enter your delivery PIN to securely sign in as an authorized Delivery Partner',
  pinPlaceholder: 'Enter 4–8 digit Delivery PIN',
  showPin: 'Show PIN',
  hidePin: 'Hide PIN',
  pinSubmit: 'Enter Portal',
  pinVerifying: 'Verifying...',
  pinHint: 'Collect your Delivery PIN from the Store Admin.',
  pinInvalidFallback: 'Incorrect Delivery Portal PIN. Please try again.',

  searchTitle: 'Find Order',
  searchSubtitle: 'Scan barcode/QR or enter the Order ID',
  scanBarcodeCta: 'Scan Barcode / QR Code',
  orDivider: 'OR',
  orderIdPlaceholder: 'Enter Order ID (e.g. GK-2026-0066)',
  clearInput: 'Clear input',
  findOrderCta: 'Find Order',
  searchingOrder: 'Searching Order...',
  orderIdHint: 'The Order ID is printed on the package label or shared on WhatsApp.',
  enterValidOrderId: 'Please enter a valid Order ID (e.g. GK-2026-0066).',
  orderNotFoundFallback: 'Order not found. Please check the Order ID and try again.',

  scannerTitle: 'Scan Barcode / QR',
  scannerSubtitle: 'Align the horizontal barcode inside the frame',
  scannerGuide: 'Hold the order barcode steady inside the box',
  scannerStarting: 'Starting camera...',
  flashlightOn: 'Flash On',
  flashlightOff: 'Flash Off',
  flashlightUnavailable: 'Flash unavailable on this camera',
  closeScanner: 'Close scanner',
  retryCamera: 'Retry Camera',
  enterManually: 'Enter Order ID Manually',
  cameraDeniedError:
    'Camera permission was denied. Please enable camera access in browser settings or enter the Order ID manually.',
  cameraNotFoundError:
    'No camera was detected on this device. Please use Manual Order ID Search instead.',
  cameraInUseError:
    'The camera is currently used by another app. Close the other app and retry, or enter the Order ID manually.',
  cameraHttpsError:
    'Camera scanning requires a secure HTTPS connection. Please use Manual Order ID Search.',
  cameraUnsupportedError:
    'Camera scanning is not supported in this browser. Please enter the Order ID manually.',
  cameraGenericError:
    'Could not start the camera. Please try again or enter the Order ID manually.',

  stepDetails: 'Order Details',
  stepDelivery: 'Delivery',
  stepPayment: 'Payment',

  orderDetailsTitle: 'Order Details',
  orderIdLabel: 'Order ID',
  orderStatusLabel: 'Order Status',
  paymentStatusLabel: 'Payment Status',
  paymentMethodLabel: 'Payment Method',
  paidBadge: 'Paid',
  unpaidBadge: 'Unpaid',
  customerInfoTitle: 'Customer Information',
  customerFallback: 'Customer',
  callCustomer: 'Call',
  addressUnavailable: 'Address unavailable',
  orderItemsTitle: 'Order Items',
  qtyLabel: 'Qty',
  totalAmountPaidLabel: 'Total Amount (Already Paid)',
  totalAmountDueLabel: 'Total Payable Amount',
  proceedToDelivery: 'Proceed to Delivery Confirmation',
  searchAnotherOrder: 'Search Another Order',
  alreadyDeliveredNotice:
    'This order has already been marked Delivered. Duplicate confirmation is blocked.',
  notDeliverableNotice:
    'This order is cancelled or returned and cannot be marked as delivered.',

  deliveryConfirmTitle: 'Delivery Confirmation',
  deliveryConfirmSubtitle: 'Confirm physical handover of the order to the customer',
  deliveringToLabel: 'Delivering To',
  handoverCheckboxLabel:
    'I confirm that the order has been safely handed over to the customer.',
  deliveryNotePlaceholder: 'Optional delivery note (e.g. Received by customer)',
  handoverRequiredError:
    'Please confirm that the product has been handed over to the customer.',
  prepaidReadyTitle: 'Prepaid Order — Payment Completed',
  prepaidReadyBody: (amountFormatted: string) =>
    `Full amount (${amountFormatted}) is already paid. No payment collection is required at delivery.`,
  proceedToPayment: 'Continue to Payment Confirmation',
  completeDeliveryNow: 'Complete Delivery',
  backToDetails: 'Back to Order Details',

  paymentConfirmTitle: 'Payment Confirmation',
  paymentConfirmSubtitle: 'Collect and verify payment before marking this order Paid',
  amountToCollectLabel: 'Amount to Collect',
  selectPaymentMethod: 'Select Payment Method',
  cashOptionTitle: 'Cash',
  upiOptionTitle: 'UPI Payment (QR Code)',
  dynamicQrBadge: 'Dynamic QR',
  cashConfirmCheckbox: (amountFormatted: string) =>
    `I have received the full cash amount of ${amountFormatted} from the customer.`,
  cashRequiredError: 'Please confirm that you have received the full cash payment.',
  upiNotConfiguredTitle: 'Merchant UPI ID Not Configured',
  upiNotConfiguredBody:
    'Ask the Store Admin to configure Merchant UPI ID in Admin Panel → Settings → Delivery Portal & UPI QR, or collect Cash instead.',
  upiNotConfiguredError:
    'Merchant UPI ID is not configured in Admin Settings. Please collect Cash or contact Admin.',
  upiQrHeading: (payee: string) => `${payee} • UPI QR`,
  upiQrGenerating: 'Generating QR...',
  upiQrError: 'Could not generate UPI QR. Please try again.',
  upiQrScanHint: 'Scan with GPay, PhonePe, Paytm, or any UPI app',
  upiVerificationWarning:
    'Generating a QR code does not mark payment as Paid. Verify successful credit in the merchant app and enter the UTR / Transaction Reference ID below.',
  upiUtrLabel: 'Verified UPI UTR / Transaction Reference ID *',
  upiUtrPlaceholder: 'e.g. 432156789012',
  upiUtrInvalidError:
    'Enter a valid 6–36 character UPI UTR / Transaction Reference ID before confirming payment.',
  upiVerifiedCheckbox: (amountFormatted: string) =>
    `I have verified that ${amountFormatted} was successfully received in the merchant UPI app.`,
  upiVerifiedRequiredError:
    'Please confirm that you verified the UPI payment receipt in the merchant app.',
  confirmPaymentAndDeliver: 'Confirm Payment & Complete Delivery',
  updatingDelivery: 'Updating...',
  backToDeliveryConfirm: 'Back to Delivery Confirmation',
  completeGenericError: 'Could not complete delivery. Please try again.',

  completedTitle: 'Delivery Completed',
  completedSubtitle: 'Order and payment status have been updated live in GiftKart',
  deliveryStatusLabel: 'Delivery Status',
  customerLabel: 'Customer',
  referenceUtrLabel: 'Reference / UTR',
  completedTimeLabel: 'Completed At',
  scanNextOrder: 'Scan Next Order',
  backToOrderSearch: 'Back to Order Search',

  settingsTitle: 'Settings',
  settingsSubtitle: 'Customize your Delivery Portal language and access',
  languageSectionTitle: 'Portal Language',
  languageSectionDesc:
    'Switch instantly between English and Bengali across every screen without reloading.',
  englishLabel: 'English',
  englishSub: 'Default portal language',
  bengaliLabel: 'বাংলা',
  bengaliSub: 'সম্পূর্ণ ডেলিভারি পোর্টাল বাংলায় দেখুন',
  languageSavedNote:
    'Your language preference is saved permanently on this device across refreshes and logins.',
  scannerSoundSectionTitle: 'Scanner Sound',
  scannerSoundSectionDesc:
    'Play a quick POS confirmation beep when a barcode or QR code scans successfully.',
  scannerSoundToggleLabel: 'Barcode Scan Beep',
  scannerSoundEnabledSub: 'On — Plays POS confirmation beep & invalid scan alert',
  scannerSoundDisabledSub: 'Off — Scanner stays silent',
  scannerSoundTestCta: 'Test Beep',
  accessSectionTitle: 'Delivery Partner Access',
  partnerRoleLabel: 'Access Role',
  partnerRoleValue: 'Authorized Delivery Partner',
  sessionStatusLabel: 'Session Status',
  sessionActiveValue: 'Signed In (Verified)',
  sessionLockedValue: 'Locked (PIN Required)',
  doneBackCta: 'Done',
};

const BN_COPY: DeliveryCopy = {
  pageTitle: 'GiftKart ডেলিভারি পোর্টাল',
  brandBadge: 'Delivery',
  backLabel: 'পিছনে যান',
  settingsLabel: 'সেটিংস',
  menuLabel: 'মেনু',
  lockPortal: 'লক / লগআউট করুন',
  storeHome: 'GiftKart স্টোর',

  loadingPortal: 'ডেলিভারি পোর্টাল প্রস্তুত হচ্ছে...',
  connectionErrorTitle: 'সংযোগে সমস্যা হয়েছে',
  connectionErrorFallback: 'ডেলিভারি পোর্টালের তথ্য লোড করা যায়নি।',
  setupRequiredTitle: 'ডেলিভারি পোর্টাল সেটআপ বাকি',
  setupRequiredBody:
    'স্টোর অ্যাডমিনকে Admin Panel → Settings → Delivery Portal & UPI QR থেকে একবার সেটআপ ও ডেলিভারি PIN চালু করতে হবে।',
  pinNotSetTitle: 'ডেলিভারি PIN সেট করা হয়নি',
  pinNotSetBody:
    'গ্রাহকের তথ্য সুরক্ষিত রাখতে ডেলিভারি PIN চালু করা বাধ্যতামূলক। Admin Panel → Settings → Delivery Portal & UPI QR থেকে ৪–৮ সংখ্যার একটি PIN সেট করুন।',
  portalDisabledTitle: 'ডেলিভারি পোর্টাল সাময়িকভাবে বন্ধ আছে',
  portalDisabledBody:
    'স্টোর অ্যাডমিন বর্তমানে ডেলিভারি পোর্টাল বন্ধ রেখেছেন। প্রয়োজনে অ্যাডমিনের সাথে যোগাযোগ করুন।',

  pinTitle: 'ডেলিভারি পিন যাচাই করুন',
  pinSubtitle: 'সুরক্ষিতভাবে ডেলিভারি পার্টনার হিসেবে লগইন করতে আপনার ডেলিভারি পিন লিখুন',
  pinPlaceholder: '৪–৮ সংখ্যার ডেলিভারি পিন লিখুন',
  showPin: 'পিন দেখুন',
  hidePin: 'পিন লুকান',
  pinSubmit: 'পোর্টালে প্রবেশ করুন',
  pinVerifying: 'যাচাই হচ্ছে...',
  pinHint: 'আপনার ডেলিভারি পিন অ্যাডমিন থেকে সংগ্রহ করুন।',
  pinInvalidFallback: 'ডেলিভারি পোর্টাল পিন সঠিক নয়। অনুগ্রহ করে আবার চেষ্টা করুন।',

  searchTitle: 'অর্ডার খুঁজুন',
  searchSubtitle: 'বারকোড/কিউআর স্ক্যান করুন বা অর্ডার আইডি লিখুন',
  scanBarcodeCta: 'বারকোড / কিউআর স্ক্যান করুন',
  orDivider: 'অথবা',
  orderIdPlaceholder: 'অর্ডার আইডি লিখুন (যেমন: GK-2026-0066)',
  clearInput: 'মুছুন',
  findOrderCta: 'অর্ডার খুঁজুন',
  searchingOrder: 'অর্ডার খোঁজা হচ্ছে...',
  orderIdHint: 'অর্ডার আইডি প্যাকেটের গায়ে বা WhatsApp-এ দেওয়া আছে।',
  enterValidOrderId: 'অনুগ্রহ করে সঠিক অর্ডার আইডি লিখুন (যেমন: GK-2026-0066)।',
  orderNotFoundFallback: 'অর্ডারটি খুঁজে পাওয়া যায়নি। অনুগ্রহ করে সঠিক অর্ডার আইডি যাচাই করুন।',

  scannerTitle: 'বারকোড / কিউআর স্ক্যানার',
  scannerSubtitle: 'বারকোডটি চ্যাপ্টা ফ্রেমের ভেতর সোজা করে ধরুন',
  scannerGuide: 'অর্ডার বারকোডটি ফ্রেমের ভেতর স্থিরভাবে ধরুন',
  scannerStarting: 'ক্যামেরা চালু হচ্ছে...',
  flashlightOn: 'ফ্ল্যাশ চালু',
  flashlightOff: 'ফ্ল্যাশ বন্ধ',
  flashlightUnavailable: 'এই ক্যামেরায় ফ্ল্যাশলাইট সাপোর্ট নেই',
  closeScanner: 'স্ক্যানার বন্ধ করুন',
  retryCamera: 'আবার চেষ্টা',
  enterManually: 'ম্যানুয়াল অর্ডার আইডি লিখুন',
  cameraDeniedError:
    'ক্যামেরার অনুমতি পাওয়া যায়নি। ব্রাউজার সেটিংস থেকে ক্যামেরা চালু করুন অথবা ম্যানুয়াল অর্ডার আইডি লিখে খুঁজুন।',
  cameraNotFoundError:
    'এই ডিভাইসে কোনো ক্যামেরা পাওয়া যায়নি। অনুগ্রহ করে ম্যানুয়াল অর্ডার আইডি লিখে অর্ডার খুঁজুন।',
  cameraInUseError:
    'ক্যামেরা অন্য কোনো অ্যাপে ব্যবহৃত হচ্ছে। অন্য অ্যাপ বন্ধ করে আবার চেষ্টা করুন অথবা ম্যানুয়াল অর্ডার আইডি লিখুন।',
  cameraHttpsError:
    'ক্যামেরা স্ক্যানার চালু করতে নিরাপদ HTTPS সংযোগ প্রয়োজন। অনুগ্রহ করে ম্যানুয়াল অর্ডার আইডি লিখুন।',
  cameraUnsupportedError:
    'এই ব্রাউজারে ক্যামেরা স্ক্যানার সাপোর্ট করছে না। অনুগ্রহ করে ম্যানুয়াল অর্ডার আইডি লিখে খুঁজুন।',
  cameraGenericError:
    'ক্যামেরা চালু করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন অথবা ম্যানুয়াল অর্ডার আইডি লিখে খুঁজুন।',

  stepDetails: 'অর্ডার বিবরণ',
  stepDelivery: 'ডেলিভারি',
  stepPayment: 'পেমেন্ট',

  orderDetailsTitle: 'অর্ডার বিবরণ',
  orderIdLabel: 'অর্ডার আইডি',
  orderStatusLabel: 'অর্ডার স্ট্যাটাস',
  paymentStatusLabel: 'পেমেন্ট স্ট্যাটাস',
  paymentMethodLabel: 'পেমেন্ট মাধ্যম',
  paidBadge: 'Paid',
  unpaidBadge: 'Unpaid',
  customerInfoTitle: 'গ্রাহকের তথ্য',
  customerFallback: 'গ্রাহক',
  callCustomer: 'কল করুন',
  addressUnavailable: 'ঠিকানা পাওয়া যায়নি',
  orderItemsTitle: 'অর্ডার তথ্য',
  qtyLabel: 'Qty',
  totalAmountPaidLabel: 'মোট মূল্য (ইতিমধ্যে পরিশোধিত)',
  totalAmountDueLabel: 'মোট পরিমাণ (পরিশোধযোগ্য)',
  proceedToDelivery: 'ডেলিভারি নিশ্চিতকরণে যান',
  searchAnotherOrder: 'অন্য অর্ডার খুঁজুন',
  alreadyDeliveredNotice:
    'এই অর্ডারটি ইতিমধ্যেই Delivered হিসেবে চিহ্নিত হয়েছে। পুনরায় ডেলিভারি নিশ্চিত করা যাবে না।',
  notDeliverableNotice:
    'এই অর্ডারটি বাতিল বা রিটার্ন হয়েছে, তাই ডেলিভারি নিশ্চিত করা যাবে না।',

  deliveryConfirmTitle: 'ডেলিভারি নিশ্চিতকরণ',
  deliveryConfirmSubtitle: 'পণ্য গ্রাহকের হাতে সঠিকভাবে পৌঁছে দেওয়ার বিষয়টি নিশ্চিত করুন',
  deliveringToLabel: 'যাঁকে ডেলিভারি দেওয়া হচ্ছে',
  handoverCheckboxLabel:
    'আমি নিশ্চিত করছি যে, পণ্যটি গ্রাহকের হাতে সঠিকভাবে ডেলিভারি দিয়েছি।',
  deliveryNotePlaceholder: 'ডেলিভারি নোট (ঐচ্ছিক, যেমন: গ্রাহক নিজে গ্রহণ করেছেন)',
  handoverRequiredError:
    'আগে পণ্য গ্রাহকের হাতে ডেলিভারি দেওয়ার নিশ্চয়তা টিক দিন।',
  prepaidReadyTitle: 'Prepaid অর্ডার — পেমেন্ট সম্পন্ন',
  prepaidReadyBody: (amountFormatted: string) =>
    `এই অর্ডারের সম্পূর্ণ টাকা (${amountFormatted}) আগে থেকেই পরিশোধিত। গ্রাহকের কাছ থেকে অতিরিক্ত টাকা নেওয়ার প্রয়োজন নেই।`,
  proceedToPayment: 'পেমেন্ট নিশ্চিতকরণে যান',
  completeDeliveryNow: 'ডেলিভারি সম্পন্ন করুন',
  backToDetails: 'অর্ডার বিবরণে ফিরুন',

  paymentConfirmTitle: 'পেমেন্ট নিশ্চিতকরণ',
  paymentConfirmSubtitle: 'টাকা বাস্তবে বুঝে পাওয়ার ও যাচাই করার পরেই পেমেন্ট নিশ্চিত করুন',
  amountToCollectLabel: 'সংগ্রহযোগ্য মোট পরিমাণ',
  selectPaymentMethod: 'পেমেন্ট পদ্ধতি নির্বাচন করুন',
  cashOptionTitle: 'নগদ (Cash)',
  upiOptionTitle: 'UPI পেমেন্ট (QR কোড)',
  dynamicQrBadge: 'Dynamic QR',
  cashConfirmCheckbox: (amountFormatted: string) =>
    `আমি গ্রাহকের কাছ থেকে সম্পূর্ণ নগদ ${amountFormatted} হাতে বুঝে পেয়েছি।`,
  cashRequiredError: 'নগদ টাকা বুঝে পাওয়ার নিশ্চয়তা টিক দিন।',
  upiNotConfiguredTitle: 'Merchant UPI ID এখনো সেট করা হয়নি',
  upiNotConfiguredBody:
    'Admin Panel → Settings → Delivery Portal & UPI QR থেকে Merchant UPI ID যুক্ত করলে এখানে Dynamic QR কোড তৈরি হবে। আপাতত নগদ (Cash) নির্বাচন করুন।',
  upiNotConfiguredError:
    'Admin Settings-এ Merchant UPI ID সেট করা নেই। অনুগ্রহ করে নগদ (Cash) ব্যবহার করুন অথবা Admin-কে জানান।',
  upiQrHeading: (payee: string) => `${payee} • UPI QR`,
  upiQrGenerating: 'QR তৈরি হচ্ছে...',
  upiQrError: 'UPI QR তৈরি করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
  upiQrScanHint: 'GPay, PhonePe, Paytm বা যেকোনো UPI অ্যাপে স্ক্যান করুন',
  upiVerificationWarning:
    'QR তৈরি হলেই পেমেন্ট Paid হয় না। পেমেন্ট অ্যাপে সফল লেনদেন যাচাই করে নিচের ঘরে UTR / Transaction Reference ID লিখুন।',
  upiUtrLabel: 'যাচাইকৃত UPI UTR / Transaction Reference ID *',
  upiUtrPlaceholder: 'যেমন: 432156789012',
  upiUtrInvalidError:
    'UPI পেমেন্ট যাচাই করতে সঠিক ৬–৩৬ অক্ষরের UTR / Transaction Reference ID লিখুন।',
  upiVerifiedCheckbox: (amountFormatted: string) =>
    `আমি মার্চেন্ট অ্যাপে ${amountFormatted} সফলভাবে জমা হয়েছে তা যাচাই করেছি।`,
  upiVerifiedRequiredError:
    'মার্চেন্ট অ্যাপে UPI পেমেন্ট সফলভাবে জমা হওয়ার নিশ্চয়তা টিক দিন।',
  confirmPaymentAndDeliver: 'পেমেন্ট নিশ্চিত ও ডেলিভারি সম্পন্ন করুন',
  updatingDelivery: 'আপডেট হচ্ছে...',
  backToDeliveryConfirm: 'ডেলিভারি নিশ্চিতকরণে ফিরুন',
  completeGenericError: 'ডেলিভারি আপডেট করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',

  completedTitle: 'ডেলিভারি সম্পন্ন হয়েছে',
  completedSubtitle: 'অর্ডার এবং পেমেন্ট তথ্য লাইভ ডাটাবেসে আপডেট হয়েছে',
  deliveryStatusLabel: 'ডেলিভারি স্ট্যাটাস',
  customerLabel: 'গ্রাহক',
  referenceUtrLabel: 'রেফারেন্স / UTR',
  completedTimeLabel: 'সময়',
  scanNextOrder: 'পরবর্তী অর্ডার স্ক্যান করুন',
  backToOrderSearch: 'অর্ডার খুঁজুন পেজে ফিরুন',

  settingsTitle: 'সেটিংস',
  settingsSubtitle: 'ডেলিভারি পোর্টালের ভাষা ও অ্যাক্সেস পরিচালনা করুন',
  languageSectionTitle: 'পোর্টালের ভাষা (Language)',
  languageSectionDesc:
    'পেজ রিলোড ছাড়াই সম্পূর্ণ ডেলিভারি পোর্টাল তাৎক্ষণিকভাবে English বা বাংলায় পরিবর্তন করুন।',
  englishLabel: 'English',
  englishSub: 'ডিফল্ট পোর্টাল ভাষা',
  bengaliLabel: 'বাংলা',
  bengaliSub: 'সম্পূর্ণ ডেলিভারি পোর্টাল বাংলায় ব্যবহার করুন',
  languageSavedNote:
    'আপনার নির্বাচিত ভাষা এই ডিভাইসে স্থায়ীভাবে সংরক্ষিত থাকবে—রিফ্রেশ বা পুনরায় লগইনেও বদলাবে না।',
  scannerSoundSectionTitle: 'স্ক্যানার সাউন্ড',
  scannerSoundSectionDesc:
    'বারকোড বা কিউআর কোড সফলভাবে স্ক্যান হলে শপিং মলের POS স্ক্যানারের মতো ছোট "টিং" সাউন্ড বাজবে।',
  scannerSoundToggleLabel: 'বারকোড স্ক্যান সাউন্ড',
  scannerSoundEnabledSub: 'চালু — সফল স্ক্যানে "টিং" সাউন্ড ও ভুল স্ক্যানে আলাদা অ্যালার্ট বাজবে',
  scannerSoundDisabledSub: 'বন্ধ — স্ক্যানার নীরব থাকবে',
  scannerSoundTestCta: 'সাউন্ড টেস্ট',
  accessSectionTitle: 'ডেলিভারি পার্টনার অ্যাক্সেস',
  partnerRoleLabel: 'অ্যাক্সেস রোল',
  partnerRoleValue: 'অনুমোদিত ডেলিভারি পার্টনার',
  sessionStatusLabel: 'সেশন স্ট্যাটাস',
  sessionActiveValue: 'লগইন সক্রিয় (যাচাইকৃত)',
  sessionLockedValue: 'লক করা (পিন প্রয়োজন)',
  doneBackCta: 'সম্পন্ন',
};

export const DELIVERY_COPY: Record<DeliveryLanguage, DeliveryCopy> = {
  en: EN_COPY,
  bn: BN_COPY,
};

/**
 * Translates structured backend/Supabase DeliveryPortalError codes cleanly
 * into the active Delivery Portal language.
 */
export function localizeDeliveryPortalError(
  err: unknown,
  lang: DeliveryLanguage,
  fallback: string
): string {
  const copy = DELIVERY_COPY[lang];
  if (err instanceof DeliveryPortalError) {
    switch (err.code) {
      case 'INVALID_PIN':
        return copy.pinInvalidFallback;
      case 'UNAUTHORIZED':
        return lang === 'bn'
          ? 'আপনার ডেলিভারি সেশন শেষ হয়েছে। অনুগ্রহ করে পুনরায় পিন দিন।'
          : 'Your delivery session expired. Please verify your Delivery PIN again.';
      case 'ORDER_NOT_FOUND':
        return copy.orderNotFoundFallback;
      case 'INVALID_ORDER_ID':
        return copy.enterValidOrderId;
      case 'ALREADY_DELIVERED':
        return copy.alreadyDeliveredNotice;
      case 'ORDER_NOT_DELIVERABLE':
        return copy.notDeliverableNotice;
      case 'DELIVERY_CONFIRMATION_REQUIRED':
        return copy.handoverRequiredError;
      case 'UPI_NOT_CONFIGURED':
        return copy.upiNotConfiguredError;
      case 'UPI_UTR_REQUIRED':
        return copy.upiUtrInvalidError;
      case 'PORTAL_DISABLED':
        return copy.portalDisabledBody;
      case 'PIN_NOT_CONFIGURED':
        return copy.pinNotSetBody;
      default:
        return err.message || fallback;
    }
  }
  return err instanceof Error && err.message ? err.message : fallback;
}
