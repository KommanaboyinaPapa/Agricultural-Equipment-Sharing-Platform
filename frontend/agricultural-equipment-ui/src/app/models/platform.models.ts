export type Role = 'Farmer' | 'Owner' | 'Admin';
export type SelfRegisterRole = 'Farmer' | 'Owner';

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T | null;
  errorCode?: string | null;
  errors?: string[] | null;
}

export interface PagedResult<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface UserProfileDto {
  id: number;
  fullName: string;
  email: string;
  role: Role;
  phoneNumber?: string | null;
  district?: string | null;
  village?: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface AuthResponseDto {
  token: string;
  expiresAt: string;
  user: UserProfileDto;
}

export interface RegisterRequestDto {
  fullName: string;
  email: string;
  password: string;
  role: SelfRegisterRole;
  phoneNumber?: string | null;
  district?: string | null;
  village?: string | null;
}

export interface LoginRequestDto {
  email: string;
  password: string;
  role?: Role | null;
}

export interface UpdateProfileRequestDto {
  fullName: string;
  phoneNumber?: string | null;
  district?: string | null;
  village?: string | null;
}

export interface ChangePasswordRequestDto {
  currentPassword: string;
  newPassword: string;
}

export interface User {
  id: number;
  name: string;
  fullName: string;
  email: string;
  role: Role;
  phoneNumber?: string | null;
  district?: string | null;
  village?: string | null;
  isActive?: boolean;
  createdAt?: string;
}
export type EquipmentVerificationStatus = 'Pending' | 'Approved' | 'Rejected' | 'Archived';
export type RentalUnit = 'Daily' | 'Hourly';
export type EquipmentSortOption = 'rating' | 'price' | 'price_asc' | 'price_desc' | 'name' | 'newest';

export interface Category {
  id: number;
  name: string;
  icon: string;
  description?: string | null;
  isActive?: boolean;
  count: number;
  approvedCount?: number;
  pendingCount?: number;
  rejectedCount?: number;
  archivedCount?: number;
}

export interface CreateCategoryRequestDto {
  name: string;
  icon?: string | null;
  description?: string | null;
}

export interface UpdateCategoryRequestDto {
  name: string;
  icon?: string | null;
  description?: string | null;
  isActive: boolean;
}

export interface EquipmentImageDto {
  id: number;
  imageUrl: string;
  displayOrder: number;
  isPrimary: boolean;
}

export interface EquipmentImplementDto {
  id: number;
  name: string;
  implementType: string;
  specification?: string | null;
  isIncludedInRate: boolean;
  additionalRate: number;
}

export interface EquipmentImplementInputDto {
  name: string;
  implementType: string;
  specification?: string | null;
  isIncludedInRate: boolean;
  additionalRate: number;
}

export interface AddEquipmentImageRequestDto {
  imageUrl: string;
  isPrimary?: boolean;
}

export interface Equipment {
  id: number;
  name: string;
  categoryId?: number;
  category: string;
  district: string;
  locationDetails?: string | null;
  ownerId: number;
  ownerName: string;
  ownerPhone: string | null;
  baseRent: number;
  operatorFee: number;
  deposit: number;
  rating: number;
  reviews: number;
  available: boolean;
  status: EquipmentVerificationStatus;
  verificationNotes?: string | null;
  image: string | null;
  description: string;
  specifications: Record<string, string>;
  createdAt?: string;
  updatedAt?: string;
  rentalUnit?: RentalUnit;
  images?: EquipmentImageDto[];
  implements?: EquipmentImplementDto[];
}

export interface EquipmentSearchQueryDto {
  query?: string;
  categoryId?: number;
  category?: string;
  district?: string;
  minPrice?: number | null;
  maxPrice?: number | null;
  startDate?: string;
  endDate?: string;
  availableOnly?: boolean | null;
  hasOperator?: boolean | null;
  rentalUnit?: '' | RentalUnit;
  sort?: EquipmentSortOption;
  page?: number;
  pageSize?: number;
}

export interface EquipmentImageUploadDto {
  imageUrl: string;
  fileName: string;
  sizeBytes: number;
  contentType: string;
}

export interface CreateEquipmentRequestDto {
  name: string;
  categoryId: number;
  district: string;
  locationDetails?: string | null;
  baseRent: number;
  operatorFee: number;
  deposit: number;
  image?: string | null;
  rentalUnit?: RentalUnit;
  description: string;
  specifications?: Record<string, string> | null;
  galleryImageUrls?: string[] | null;
  implements?: EquipmentImplementInputDto[] | null;
}

export interface UpdateEquipmentRequestDto extends CreateEquipmentRequestDto {
  available: boolean;
}

export interface UpdateEquipmentAvailabilityStatusDto {
  available: boolean;
}

export interface VerifyEquipmentRequestDto {
  status: 'Approved' | 'Rejected';
  notes?: string | null;
}

export interface EquipmentReviewDto {
  id: number;
  bookingId: number;
  equipmentId: number;
  equipmentName: string;
  farmerId: number;
  farmerName: string;
  rating: number;
  comment: string;
  createdAt: string;
}
export type BookingStatus = 'Pending' | 'Approved' | 'InUse' | 'Returned' | 'Completed' | 'Rejected' | 'Cancelled';
export type AvailabilityBlockType = 'Maintenance' | 'OwnerBlocked';

export interface AvailabilityBlockDto {
  id: number;
  equipmentId: number;
  equipmentName: string;
  startDate: string;
  endDate: string;
  blockType: AvailabilityBlockType;
  reason: string;
  createdAt: string;
}

export interface CreateAvailabilityBlockRequestDto {
  equipmentId: number;
  startDate: string;
  endDate: string;
  blockType: AvailabilityBlockType;
  reason: string;
}

export interface UpdateAvailabilityBlockRequestDto {
  startDate: string;
  endDate: string;
  blockType: AvailabilityBlockType;
  reason: string;
}

export interface DateRangeDto {
  startDate: string;
  endDate: string;
  source: string;
  reason?: string | null;
  startDateTime?: string | null;
  endDateTime?: string | null;
}

export interface AvailabilityCheckResultDto {
  isAvailable: boolean;
  reason?: string | null;
  blockedRanges: DateRangeDto[];
}

export interface HandoverLogDto {
  id: number;
  bookingId: number;
  inspectorUserId: number;
  inspectorName: string;
  inspectionType: 'Handover' | 'Return' | string;
  meterReading: number;
  condition: string;
  notes?: string | null;
  damageReported: boolean;
  damageDescription?: string | null;
  lateFee: number;
  adjustment: number;
  adjustmentReason?: string | null;
  inspectedAt: string;
}

export interface BookingPriceBreakdownDto {
  days: number;
  dailyRate: number;
  operatorDailyFee: number;
  operator: boolean;
  baseRent: number;
  operatorFee: number;
  deposit: number;
  additionalCharges: number;
  adjustment: number;
  total: number;
  rentalUnit?: RentalUnit;
  durationUnits?: number;
  ratePerUnit?: number;
  operatorFeePerUnit?: number;
  startDateTime?: string | null;
  endDateTime?: string | null;
}

export interface BookingStatusHistoryDto {
  id: number;
  fromStatus?: string | null;
  toStatus: string;
  changedByUserId: number;
  changedByName: string;
  notes?: string | null;
  changedAt: string;
}

export interface CreateBookingRequestDto {
  equipmentId: number;
  startDate?: string;
  endDate?: string;
  startDateTime?: string | null;
  endDateTime?: string | null;
  operator: boolean;
}

export interface BookingDecisionRequestDto {
  reason?: string | null;
}

export interface Booking {
  id: number;
  equipmentId: number;
  equipmentName: string;
  farmerId: number;
  farmerName: string;
  ownerId: number;
  ownerName?: string;
  startDate: string;
  endDate: string;
  days: number;
  operator: boolean;
  status: BookingStatus;
  baseRent: number;
  operatorFee: number;
  deposit: number;
  additionalCharges?: number;
  adjustment?: number;
  total: number;
  cancellationReason?: string | null;
  rejectionReason?: string | null;
  handover?: HandoverLogDto | null;
  returnInspection?: HandoverLogDto | null;
  history?: BookingStatusHistoryDto[];
  createdAt?: string;
  rentalUnit?: RentalUnit;
  durationUnits?: number;
  startDateTime?: string;
  endDateTime?: string;
  ratePerUnit?: number;
  operatorFeePerUnit?: number;
  equipmentImage?: string | null;
  equipmentCategory?: string | null;
}
export interface CreateHandoverRequestDto {
  meterReading: number;
  condition: 'Good' | 'Fair' | 'Poor';
  notes?: string | null;
}

export interface CreateReturnInspectionRequestDto {
  meterReading: number;
  condition: 'Good' | 'Fair' | 'Poor' | 'Damaged';
  damageReported: boolean;
  damageDescription?: string | null;
  lateFee: number;
  adjustment: number;
  adjustmentReason?: string | null;
}

export interface InitiatePaymentRequestDto {
  bookingId: number;
  method: string;
  simulateFailure: boolean;
  notes?: string | null;
}

export interface DepositSettlementRequestDto {
  bookingId: number;
  deductionAmount?: number | null;
  reason?: string | null;
}

export interface PaymentRecordDto {
  id: number;
  bookingId: number;
  equipmentName: string;
  payerUserId: number;
  amount: number;
  depositPortion: number;
  method: string;
  paymentType: string;
  status: string;
  transactionReference: string;
  notes?: string | null;
  paidAt: string;
  isMockPayment: boolean;
  payerName?: string | null;
  bookingBaseRent?: number;
  bookingOperatorFee?: number;
  bookingDeposit?: number;
}
export type DisputeStatus = 'Open' | 'UnderReview' | 'Resolved' | 'Dismissed';

export interface CreateReviewRequestDto {
  bookingId: number;
  rating: number;
  comment: string;
}

export interface CreateDisputeRequestDto {
  bookingId: number;
  reason: string;
  evidenceUrls?: string[] | null;
}

export interface UpdateDisputeRequestDto {
  status: DisputeStatus;
  resolutionNotes?: string | null;
}

export interface DisputeDto {
  id: number;
  bookingId: number;
  equipmentName: string;
  raisedByUserId: number;
  raisedByName: string;
  reason: string;
  evidenceUrls: string[];
  status: DisputeStatus;
  resolutionNotes?: string | null;
  resolvedByUserId?: number | null;
  resolvedByName?: string | null;
  createdAt: string;
  resolvedAt?: string | null;
  farmerName?: string | null;
  ownerName?: string | null;
}

export interface DashboardFilterDto {
  startDate?: string;
  endDate?: string;
  district?: string;
}

export interface FarmerDashboardDto {
  totalBookings: number;
  pendingBookings: number;
  activeBookings: number;
  completedBookings: number;
  totalSpent: number;
  refundableDepositsHeld: number;
  recentBookings: Booking[];
  paymentHistory: PaymentRecordDto[];
  reviews: EquipmentReviewDto[];
  disputes: DisputeDto[];
}

export interface OwnerEquipmentUtilizationDto {
  equipmentId: number;
  equipmentName: string;
  district: string;
  bookedDays: number;
  earnings: number;
  totalBookings: number;
}

export interface OwnerDashboardDto {
  equipmentCount: number;
  activeListingsCount: number;
  pendingRequests: number;
  approvedBookings: number;
  activeRentals: number;
  completedRentals: number;
  totalEarnings: number;
  pendingSettlements: number;
  equipmentUtilization: OwnerEquipmentUtilizationDto[];
  maintenanceSchedules: AvailabilityBlockDto[];
}

export interface DistrictUtilizationDto {
  district: string;
  equipmentCount: number;
  bookingCount: number;
  utilizationPercentage: number;
  revenue: number;
}

export interface AdminDashboardDto {
  totalUsers: number;
  totalFarmers: number;
  totalOwners: number;
  totalEquipment: number;
  pendingEquipmentVerifications: number;
  totalBookings: number;
  pendingBookings: number;
  activeBookings: number;
  completedBookings: number;
  grossPaymentVolume: number;
  rentalRevenue: number;
  openDisputes: number;
  resolvedDisputes: number;
  districtUtilization: DistrictUtilizationDto[];
  approvedEquipment?: number;
  activeListings?: number;
  rejectedEquipment?: number;
  archivedEquipment?: number;
  rejectedBookings?: number;
  cancelledBookings?: number;
  utilizationWindowDays?: number;
}
