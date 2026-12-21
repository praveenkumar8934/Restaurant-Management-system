export interface RestaurantInfo {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  logoUrl: string;
  address: string;
  phone: string;
  gstNumber: string;
  fssaiNumber: string;
  googlePlaceId: string;
  wifiSsid: string;
  wifiPassword: string;
  openingHours: string;
  instagramUrl: string;
  taxRate: number;
  serviceChargeRate: number;
  requireSessionPin: boolean;
  sessionPin?: string;
  kdsLockEnabled?: boolean;
  hasKdsPasscode?: boolean;
  gpsGuardEnabled?: boolean;
  gpsLatitude?: number | null;
  gpsLongitude?: number | null;
  gpsRadiusMeters?: number;
  cancelWindowSeconds: number;
}

export interface TableInfo {
  id: string;
  number: number;
  name: string;
  area: string;
  capacity: number;
  qrToken: string;
  status: "FREE" | "OCCUPIED" | "ORDER_PLACED" | "WAITING_FOR_BILL" | "PAID";
  menuUrl?: string;
  qrDataUrl?: string;
  activeSession?: TableSession | null;
}

export interface MenuCategory {
  id: string;
  name: string;
  nameHi?: string;
  description: string;
  sortOrder: number;
  activeTimeSlot: string;
  isActive: boolean;
}

export interface MenuVariant {
  id: string;
  groupName: string;
  name: string;
  priceDelta: number;
  isDefault: boolean;
}

export interface MenuAddOn {
  id: string;
  name: string;
  price: number;
  isVeg: boolean;
}

export interface MenuItem {
  id: string;
  categoryId: string;
  name: string;
  nameHi?: string;
  description: string;
  descriptionHi?: string;
  price: number;
  prepMinutes?: number;
  imageUrl: string;
  isVeg: boolean;
  spiceLevel: "NONE" | "MILD" | "MEDIUM" | "SPICY" | "EXTRA_SPICY";
  tags: string[];
  allergens: string[];
  isAvailable: boolean;
  isCombo: boolean;
  variants: MenuVariant[];
  addOns: MenuAddOn[];
}

export interface OrderItem {
  id: string;
  itemId: string | null;
  itemNameSnapshot: string;
  isVegSnapshot: boolean;
  quantity: number;
  unitPriceSnapshot: number;
  variantNameSnapshot: string;
  variantPriceSnapshot: number;
  addOnsJsonSnapshot: string;
  lineTotal: number;
  note: string;
}

export interface Order {
  id: string;
  sessionId: string;
  tableId: string;
  table?: TableInfo;
  roundNumber: number;
  status: "RECEIVED" | "ACCEPTED" | "PREPARING" | "READY" | "SERVED" | "CANCELLED";
  notes: string;
  cancelReason: string;
  placedByStaffId: string | null;
  subtotal: number;
  taxAmount: number;
  estimatedPrepMinutes?: number;
  createdAt: string;
  acceptedAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  items: OrderItem[];
}

export interface ServiceRequest {
  id: string;
  sessionId: string;
  tableId: string;
  table?: TableInfo;
  type: "CALL_WAITER" | "REQUEST_BILL" | "REQUEST_ITEMS" | "CASH_PAYMENT";
  reason: string;
  status: "PENDING" | "ACKNOWLEDGED" | "RESOLVED";
  createdAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
}

export interface Payment {
  id: string;
  sessionId: string;
  method: "ONLINE" | "CASH";
  provider: string;
  providerOrderId: string;
  providerPaymentId: string;
  amount: number;
  tipAmount: number;
  status: "PENDING" | "PAID" | "FAILED" | "REFUNDED";
  paymentChannel: string;
  gatewayRef: string;
  checkoutUrl: string;
  paidAt: string | null;
  createdAt: string;
}

export interface Feedback {
  id: string;
  rating: number;
  comment: string;
  googleReviewClicked: boolean;
  createdAt: string;
}

export interface MemberOffer {
  code: string;
  badge: string;
  title: string;
  titleHi: string;
  description: string;
  descriptionHi: string;
  minSubtotal: number;
  discountType: "FLAT" | "PERCENT";
  discountValue: number;
  maxDiscount?: number;
}

export interface TableSession {
  id: string;
  tableId: string;
  table?: TableInfo;
  status: "OPEN" | "BILL_REQUESTED" | "PAYMENT_CASH_PENDING" | "PAID" | "CLOSED";
  startedAt: string;
  endedAt: string | null;
  subtotal: number;
  taxAmount: number;
  serviceCharge: number;
  discountAmount: number;
  discountReason: string;
  appliedOfferCode?: string;
  customerName?: string;
  customerPhone?: string;
  customerWhatsapp?: string;
  customerLoggedInAt?: string | null;
  whatsappDispatchStatus?: string;
  whatsappBillUrl?: string;
  whatsappBillMessage?: string;
  whatsappBillSentAt?: string | null;
  tipAmount: number;
  total: number;
  orders: Order[];
  serviceRequests: ServiceRequest[];
  payments: Payment[];
  feedbacks?: Feedback[];
}

export interface StaffUser {
  id: string;
  restaurantId: string;
  restaurantName: string;
  restaurantSlug: string;
  name: string;
  email: string;
  role: "OWNER" | "MANAGER" | "WAITER" | "KITCHEN" | "CASHIER";
  assignedArea: string;
}

export interface CartEntry {
  cartKey: string;
  item: MenuItem;
  quantity: number;
  variant?: MenuVariant;
  addOns: MenuAddOn[];
  note: string;
}

export interface LoyaltyReward {
  id: string;
  wonMenuItemId: string | null;
  wonItemName: string;
  wonItemPrice: number;
  wonItemImageUrl: string;
  wonItemIsVeg: boolean;
  status: string;
  unlockedAfterDate: string;
  scratchedAt: string;
  redeemedAt: string | null;
}

export interface LoyaltyStatus {
  enabled?: boolean;
  nextDayOnly?: boolean;
  customerKey: string;
  checkInsCount: number;
  totalCheckIns: number;
  targetCount: number;
  checkInDates: string[];
  hasCheckedInToday: boolean;
  todayKey: string;
  sixthCheckInDate: string | null;
  pendingNextDay: boolean;
  eligibleToScratch: boolean;
  activeReward: LoyaltyReward | null;
  redeemedCount: number;
}
