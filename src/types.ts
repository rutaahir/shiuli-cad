export type PageId =
  | 'home'
  | 'collections'
  | 'product-detail'
  | 'custom-design'
  | 'file-editing'
  | 'ai-jewellery'
  | 'portfolio'
  | 'cad-service'
  | 'pricing'
  | 'how-it-works'
  | 'gallery'
  | 'about'
  | 'blog'
  | 'contact'
  | 'account'
  | 'admin'
  | 'staff-portal'
  | 'login'
  | 'register'
  | 'forgot-password'
  | 'secure-download'
  | 'public-preview';

export interface ServicePageFeatureData {
  id: number;
  icon: string;
  title: string;
  description: string;
  display_order: number;
}

export interface ServicePageGalleryImageData {
  id: number;
  image: string;
  caption: string;
  display_order: number;
}

export interface ServicePageData {
  id: number;
  slug: string;
  section: 'cad_service' | 'about';
  title: string;
  subtitle: string;
  hero_image?: string;
  intro_text: string;
  starting_price_usd?: string;
  starting_price_inr?: string;
  display_order: number;
  linked_category?: number;
  linked_category_name?: string;
  linked_category_slug?: string;
  cta_label: string;
  cta_target: 'custom_design' | 'collections' | 'file_editing' | 'contact';
  is_published: boolean;
  features: ServicePageFeatureData[];
  gallery: ServicePageGalleryImageData[];
}

export interface ModificationTypeData {
  id: number;
  key: string;
  label: string;
  description: string;
  base_price: string | number;
  icon: string;
  is_active: boolean;
  display_order: number;
}

export interface PortfolioImage {
  id?: number;
  image: string;
  caption?: string;
  display_order?: number;
}

export interface PortfolioItemData {
  id: number;
  title: string;
  category?: number;
  category_name?: string;
  category_slug?: string;
  is_ai_project?: boolean;
  is_custom_project?: boolean;
  primary_image?: string;
  gallery_images?: { id?: number; image: string; caption?: string }[];
  description: string;
  completed_date?: string;
  craftsman_note?: string;
  aspect_ratio?: string;
  is_featured?: boolean;
  is_published?: boolean;
  display_order?: number;
}


export interface ContactMessageData {
  id: number;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  is_read: boolean;
  created_at: string;
  ip_address?: string | null;
}

export type AdminModuleId =
  | 'overview'
  | 'catalog'
  | 'services'
  | 'file-edits'
  | 'portfolio'
  | 'approvals'
  | 'custom-requests'
  | 'custom-options'
  | 'contact-inquiries'
  | 'orders'
  | 'my-work'
  | 'deadlines'
  | 'staff'
  | 'payments'
  | 'credits'
  | 'clients'
  | 'analytics'
  | 'notifications'
  | 'settings'
  | 'staff-managers';

export interface StaffManagerAccount {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  phone_number?: string;
  profile_photo?: string | null;
  role: 'staff_manager';
  is_active: boolean;
  date_joined?: string;
  created_at?: string;
}

export interface StaffRegistrationDetails {
  application_id?: number | null;
  first_name?: string;
  last_name?: string;
  email?: string;
  phone_number?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  pincode?: string;
  experience?: string;
  portfolio_link?: string | null;
  work_zip_url?: string | null;
  applied_at?: string;
  reviewed_at?: string;
  status?: string;
  admin_notes?: string;
}

export interface StaffMember {
  id: string;
  username?: string;
  name: string;
  email: string;
  phone: string;
  avatar: string;
  role: string;
  status: 'active' | 'inactive';
  maxJobLimit: number;
  currentLoad: number;
  jobsCompleted: number;
  rating: number;
  totalEarnings: number;
  monthlyEarnings?: number;
  dateJoined?: string;
  bio?: string;
  registrationDetails?: StaffRegistrationDetails;
  activeJobs: {
    orderId?: string;
    id?: number | string;
    designTitle?: string;
    title?: string;
    category?: string;
    acceptedAt?: string;
    deadline?: string;
    client_name?: string;
    client_email?: string;
    status?: string;
    preview_image?: string;
  }[];
}

export interface DesignApproval {
  id: string;
  title: string;
  category: string;
  designerId: string;
  designerName: string;
  designerAvatar: string;
  uploadedDate: string;
  thumbnail: string;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  fileFormats: string[];
  suggestedPrice: number;
  specs: {
    metalWeight18k: string;
    diamondCount: number;
    dimensions: string;
  };
}

export interface NegotiationMessage {
  id: string;
  sender: 'admin' | 'client';
  senderName: string;
  text: string;
  priceOffer?: number;
  timestamp: string;
}

export interface CustomNegotiation {
  id: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  jewelleryType: string;
  metalPreference: string;
  targetBudget: string;
  referenceImage: string;
  description: string;
  status: 'new' | 'quoted' | 'negotiating' | 'agreed' | 'rejected';
  currentQuote?: number;
  messages: NegotiationMessage[];
  createdAt: string;
  request_mode?: 'quick' | 'step_by_step' | string;
  voice_recording_url?: string;
  referenceProduct?: any;
  order?: any;
}

export interface SettlementRecord {
  id: string;
  staffId?: string;
  staffName: string;
  staffRole?: string;
  orderId?: string;
  orderNumber: string;
  designTitle: string;
  completedDate: string;
  completedAt?: string;
  payoutAmount: number;
  amountPaid?: number;
  balanceDue?: number;
  paymentMethod?: 'cash' | 'upi' | 'bank_transfer' | 'online' | 'cheque' | string;
  transactionRef?: string;
  notes?: string;
  status: 'unpaid' | 'partial' | 'settled';
  settledAt?: string;
}

export interface AdminNotification {
  id: string;
  type: 'order' | 'staff' | 'payment' | 'system' | 'approval';
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  actionUrl?: string;
}

export interface ActivityLogItem {
  id: string;
  user: string;
  userAvatar?: string;
  action: string;
  target: string;
  timestamp: string;
  type: 'accept' | 'upload' | 'approval' | 'payment' | 'system';
}

export interface ProductSpecs {
  metalWeight18k: string;
  metalWeight14k: string;
  platinumWeight?: string;
  silverWeight?: string;
  metalWeightPlatinum?: string;
  metalWeightSilver?: string;
  diamondCount: number;
  diamondTotalWeight: string;
  dimensions: string;
  meshTriangles: string;
  tolerance: string;
  centerStone?: string;
  sideStones?: string;
  ringSizeStandard?: string;
  fingerSize?: string;
  settingType?: string;
  minimumWallThickness?: string;
}

export interface PricingTierConfig {
  name: string;
  price_usd: number;
  countries?: string[];
}

export interface RegionalPricing {
  base_tier?: PricingTierConfig;
  tier_1?: PricingTierConfig;
  tier_2?: PricingTierConfig;
  tier_3?: PricingTierConfig;
  rest_of_world?: {
    name: string;
    price_usd: number;
  };
}

export interface ResolvedPricing {
  pricing_mode: 'global' | 'regional';
  tier_key: string;
  tier_name: string;
  country_code: string;
  country_name: string;
  currency: string;
  currency_symbol: string;
  exchange_rate: number;
  price_usd: number;
  unit_price: number;
  compare_at_price?: number | null;
  license_type?: string;
  commercial_markup_pct?: number;
  formatted: string;
  formatted_compare?: string | null;
}

export interface Product {
  id: string;
  dbId?: number | string;
  sku?: string;

  title: string;
  category: string;
  subcategory: string;
  price: number;
  originalPrice?: number;
  pricing_mode?: 'global' | 'regional';
  regional_pricing?: RegionalPricing;
  resolved_pricing?: ResolvedPricing;
  formats: string[];
  images: string[];
  primaryImage: string;
  description: string;
  shortDescription: string;
  tags: string[];
  isBestseller?: boolean;
  isNew?: boolean;
  isFeatured?: boolean;
  is_featured?: boolean;
  rating?: number;
  reviewsCount?: number;
  specs: ProductSpecs;
  castingTips?: string;
  uploadedByName?: string;
  uploadedByAvatar?: string;
  status?: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  count: number;
  image: string;
  tagline: string;
}

export interface CartItem {
  product: Product;
  license: 'standard' | 'commercial';
  price: number;
  quantity: number;
}

export interface OrderItem {
  product: Product;
  productTitle?: string;
  license: 'standard' | 'commercial';
  price: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  date: string;
  items: OrderItem[];
  total: number;
  status: 'in_design' | 'with_modeler' | 'stl_qc' | 'completed';
  statusLabel: string;
  downloadName: string;
  downloadSize: string;
}

export interface CustomRequestForm {
  referenceImages: string[];
  jewelleryType: string;
  designStyle: string;
  metalPreference: string;
  stoneType: string;
  targetBudget: string;
  timeline: string;
  ringSize?: string;
  dimensions?: string;
  specialNotes: string;
  name: string;
  email: string;
  phone: string;
  country: string;
}

export interface GalleryItem {
  id: string;
  title: string;
  category: string;
  image: string;
  sketchImage?: string;
  description: string;
  tags: string[];
  specs: {
    weight: string;
    stones: string;
    rhinoFile: string;
  };
}

export interface BlogPost {
  id: string;
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  content: string[];
  readTime: string;
  date: string;
  author: {
    name: string;
    role: string;
    avatar: string;
  };
  coverImage: string;
  image?: string;
  tags: string[];
}

export interface Testimonial {
  id: string;
  name: string;
  role: string;
  company: string;
  location: string;
  quote: string;
  avatar: string;
  rating: number;
  projectType: string;
}

export type StaffPortalTab =
  | 'workbench'
  | 'job-pool'
  | 'my-designs'
  | 'active-job'
  | 'history'
  | 'earnings'
  | 'profile'
  | 'notifications';

export interface AvailableJob {
  id: string;
  orderNumber: string;
  title: string;
  category: string;
  metalPreference: string;
  agreedPayout: number;
  clientBudget: string;
  releasedTimeAgo: string;
  deadlineHours: number;
  dueAt?: string;
  neededByDate?: string;
  referenceImage: string;
  description: string;
  specsSummary: {
    diamondCount: number;
    ringSize?: string;
    dimensions?: string;
    weightEst: string;
  };
  claimedBy?: string;
  isSecuring?: boolean;
  status: 'available' | 'claimed';
  rawDetails?: any;
  isFileEdit?: boolean;
  originalFileFormat?: string;
  originalFileName?: string;
  originalFileUrl?: string;
  downloadUrl?: string;
  fileSizeBytes?: number;
  modificationTypes?: string[];
  targetWeightGrams?: number;
  targetStoneSize?: string;
  voiceNoteUrl?: string;
}

export interface StaffActiveJob {
  id: string;
  orderNumber: string;
  title: string;
  category: string;
  referenceImage: string;
  acceptedAt: string;
  assignedAt?: string;
  deadline: string;
  dueAt?: string;
  deadlineHours?: number;
  hoursRemaining: number;
  payoutAmount: number;
  clientName?: string;
  clientNotes: string;
  currentMilestone: 'Just Accepted' | 'Started' | 'Modeling' | 'Refining' | 'Ready for Delivery' | 'Pending Review';
  progressPercentage: number;
  deliverables?: {
    rhino3dm?: string;
    stlFile?: string;
    renders?: string[];
  };
  adminFeedback?: string;
  status: 'In Design' | 'With CAD Designer' | 'Completed';
  isFileEdit?: boolean;
  originalFileFormat?: string;
  originalFileName?: string;
  originalFileUrl?: string;
  downloadUrl?: string;
  fileSizeBytes?: number;
  modificationTypes?: string[];
  targetWeightGrams?: number;
  targetStoneSize?: string;
  voiceNoteUrl?: string;
}

export interface StaffSubmission {
  id: string;
  title: string;
  category: string;
  submittedAt: string;
  thumbnail: string;
  suggestedPrice: number;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  adminNote?: string;
  fileFormats: string[];
  specs: {
    metalWeight18k: string;
    diamondCount: number;
    dimensions: string;
  };
}

export interface StaffEarningsRecord {
  id: string;
  orderNumber: string;
  title: string;
  completedDate: string;
  amount: number;
  amountPaid?: number;
  balanceDue?: number;
  status: 'Settled' | 'Pending Settlement' | 'Partially Settled';
  settlementRef?: string;
  paymentMethod?: string;
  notes?: string;
  settledAt?: string;
  pdfUrl?: string;
  entrySource?: 'custom_order' | 'storefront_sale';
}

export interface WaxSealState {
  active: boolean;
  title?: string;
  subtitle?: string;
  onComplete?: () => void;
}

export interface ClientWallet {
  id: number;
  balance: number;
  currency: string;
  is_active: boolean;
  updated_at?: string;
}

export interface ClientCreditAccount {
  id: number;
  credit_limit: number;
  used_credit: number;
  available_credit: number;
  utilization_percentage: number;
  status: 'active' | 'suspended' | 'disabled';
  payment_terms_days: number;
  notes?: string;
  expires_at?: string | null;
  validity_duration?: string;
  is_expired?: boolean;
  time_remaining_seconds?: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface WalletCreditTransaction {
  id: number;
  account_type: 'wallet' | 'credit';
  transaction_type: 'topup' | 'wallet_spend' | 'credit_spend' | 'repayment' | 'admin_adjustment' | 'refund';
  amount: number;
  original_amount?: number | null;
  currency?: string;
  exchange_rate?: number | null;
  running_balance: number;
  reference_order?: number;
  reference_purchase?: number;
  reference_title?: string;
  payment_method: string;
  transaction_ref: string;
  screenshot_url?: string;
  status: 'pending' | 'completed' | 'declined';
  notes?: string;
  user_name?: string;
  user_email?: string;
  created_at: string;
  verified_at?: string;
}

export interface AdminClientCreditItem {
  id: number;
  username: string;
  name: string;
  email: string;
  phone: string;
  wallet: ClientWallet;
  credit_account: ClientCreditAccount;
  orders_count: number;
  purchases_count: number;
  date_joined: string;
}

export interface AdminCreditMetrics {
  total_wallet_float: number;
  total_credit_granted: number;
  total_credit_used: number;
  total_credit_available: number;
  pending_verifications_count: number;
  active_credit_clients_count: number;
}


