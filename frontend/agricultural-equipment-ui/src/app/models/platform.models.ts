export type Role = 'Farmer' | 'Owner' | 'Admin';

export interface User { id: number; name: string; email: string; role: Role; district?: string; }
export interface Category { id: number; name: string; icon: string; count: number; }
export interface Equipment {
  id: number; name: string; category: string; district: string; ownerId: number;
  ownerName: string; ownerPhone: string; baseRent: number; operatorFee: number;
  deposit: number; rating: number; reviews: number; available: boolean;
  status: 'Approved' | 'Pending' | 'Rejected'; image: string; description: string;
  specifications: Record<string, string>;
}
export type BookingStatus = 'Pending' | 'Approved' | 'InUse' | 'Returned' | 'Completed' | 'Rejected' | 'Cancelled';
export interface BlackoutRange { id: number; equipmentId: number; startDate: string; endDate: string; reason: string; }
export interface HandoverInspection {
  meterReading: number; condition: string; notes: string; handedOverAt: string;
}
export interface ReturnInspection {
  meterReading: number; condition: string; damageReported: boolean; damageDescription: string;
  lateFee: number; adjustment: number; adjustmentReason: string; returnedAt: string;
}
export interface Booking {
  id: number; equipmentId: number; equipmentName: string; farmerId: number;
  farmerName: string; ownerId: number; startDate: string; endDate: string;
  days: number; operator: boolean; status: BookingStatus;
  baseRent: number; operatorFee: number; deposit: number; total: number;
  handover?: HandoverInspection; returnInspection?: ReturnInspection;
}
export interface Payment { id: number; bookingId: number; date: string; amount: number; method: string; status: 'Paid' | 'Refunded' | 'Pending'; }
export interface Review { id: number; bookingId: number; equipmentId: number; farmerName: string; rating: number; comment: string; date: string; }
export interface Dispute { id: number; bookingId: number; raisedBy: string; reason: string; status: 'Open' | 'Resolved'; date: string; resolution?: string; }
