export type ItemKind = 'food' | 'drink';

export type ServiceType = 'table' | 'pickup' | 'delivery';

export type OrderStatus = 'pending' | 'paid' | 'preparing' | 'ready' | 'completed' | 'cancelled';

export type StationStatus = 'pending' | 'preparing' | 'ready' | 'not_applicable';

export interface HoursSchedule {
  seg: string;
  ter: string;
  qua: string;
  qui: string;
  sex: string;
  sab: string;
  dom: string;
}

export interface RestaurantSettings {
  serviceMode?: 'open' | 'closed' | 'auto';
  pauseUntil?: number;
  prepMinutes?: number;
  setupDone?: boolean;
  accepting?: boolean;
  logo?: string;
  unavailable?: boolean;
  online?: boolean;
  payOnDelivery?: boolean;
  name: string;
  tagline: string;
  neighborhood: string;
  address: string;
  phone: string;
  instagram: string;
  heroImageUrl: string;
  primaryColor: string;
  accentColor: string;
  bgColor: string;
  infinitePayHandle: string;
  deliveryFeeCents: number;
  enableTableService: boolean;
  enableDelivery: boolean;
  showHours: boolean;
  hoursSummary: string;
  hoursLunchNote: string;
  hoursSchedule: HoursSchedule;
  showKidsSpace: boolean;
  kidsSpaceTitle: string;
  kidsSpaceDescription: string;
  kidsSpaceHours: string;
  kidsSpaceFee: string;
  showLiveMusic: boolean;
  liveMusicTitle: string;
  liveMusicArtist: string;
  liveMusicSchedule: string;
  liveMusicCover: string;
  showAmenities: boolean;
  amenities: string[];
  updatedAt?: unknown;
}

export interface Category {
  id: string;
  name: string;
  kind: ItemKind;
  order: number;
  active: boolean;
  updatedAt?: unknown;
}

export interface MenuItem {
  sizeGroup?: string;
  addonIds?: string[];
  sold?: number;
  id: string;
  name: string;
  description: string;
  priceCents: number;
  categoryId: string;
  kind: ItemKind;
  imageUrl: string;
  portionInfo: string;
  featured: boolean;
  available: boolean;
  order: number;
  updatedAt?: unknown;
}

export interface CartItem {
  item: MenuItem;
  quantity: number;
  notes?: string;
}

export interface OrderItemPayload {
  costKnown?: boolean;
  cost?: number;
  itemId: string;
  name: string;
  priceCents: number;
  quantity: number;
  kind: ItemKind;
  notes?: string;
}

export interface OrderRecord {
  id: string;
  orderNsu: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  serviceType: ServiceType;
  tableNumber?: string;
  deliveryAddress?: string;
  notes?: string;
  items: OrderItemPayload[];
  subtotalCents: number;
  deliveryFeeCents: number;
  totalCents: number;
  status: OrderStatus;
  kitchenStatus: StationStatus;
  barStatus: StationStatus;
  customerMessage?: string;
  paymentProvider: 'infinitepay' | 'infinitepay_demo' | 'counter';
  paidAt?: number;
  review?: boolean;
  extraTransactions?: string[];
  checkoutUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderBoardItem {
  name: string;
  quantity: number;
  kind: ItemKind;
  notes?: string;
}

export interface OrderBoardEntry {
  id: string;
  orderNsu: string;
  orderNumber: string;
  displayLabel: string;
  serviceType: ServiceType;
  tableNumber?: string;
  hasFood: boolean;
  hasDrink: boolean;
  kitchenStatus: StationStatus;
  barStatus: StationStatus;
  overallStatus: OrderStatus;
  customerMessage?: string;
  notes?: string;
  items: OrderBoardItem[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ThemePreset {
  id: string;
  label: string;
  name: string;
  tagline: string;
  neighborhood: string;
  address: string;
  primaryColor: string;
  accentColor: string;
  bgColor: string;
  heroImageUrl: string;
}
