import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { BlackoutRange, Booking, BookingStatus, Category, Dispute, Equipment, HandoverInspection, Payment, Review, ReturnInspection } from '../models/platform.models';
import { bookings, categories, disputes, equipment, payments, reviews } from '../data/mock-data';

@Injectable({ providedIn: 'root' })
export class PlatformService {
  private read<T>(key: string, fallback: T[]): T[] {
    try { const value = localStorage.getItem(key); if (!value) return structuredClone(fallback); const parsed=JSON.parse(value); return Array.isArray(parsed) ? parsed as T[] : structuredClone(fallback); }
    catch { return structuredClone(fallback); }
  }
  private equipmentSubject = new BehaviorSubject<Equipment[]>(this.read('aes_equipment', equipment));
  private bookingSubject = new BehaviorSubject<Booking[]>(this.read('aes_bookings', bookings));
  private paymentSubject = new BehaviorSubject<Payment[]>(this.read('aes_payments', payments));
  private reviewSubject = new BehaviorSubject<Review[]>(this.read('aes_reviews', reviews));
  private disputeSubject = new BehaviorSubject<Dispute[]>(this.read('aes_disputes', disputes));
  private blackoutSubject = new BehaviorSubject<BlackoutRange[]>(this.read<BlackoutRange>('aes_blackouts', []));
  private categorySubject = new BehaviorSubject<Category[]>(this.read<Category>('aes_categories', categories));
  equipment$ = this.equipmentSubject.asObservable();
  bookings$ = this.bookingSubject.asObservable();
  payments$ = this.paymentSubject.asObservable();
  reviews$ = this.reviewSubject.asObservable();
  disputes$ = this.disputeSubject.asObservable();
  blackouts$ = this.blackoutSubject.asObservable();
  categories$ = this.categorySubject.asObservable();
  private persist(key: string, value: unknown): void { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage can be unavailable or full; keep in-memory state usable. */ } }

  getEquipment(id: number): Observable<Equipment | undefined> { return of(this.equipmentSubject.value.find(x => x.id === id)); }
  saveEquipment(item: Equipment): void {
    const items = this.equipmentSubject.value;
    const idx = items.findIndex(x => x.id === item.id);
    idx >= 0 ? items[idx] = item : items.push(item);
    this.equipmentSubject.next([...items]); this.persist('aes_equipment', items);
  }
  setEquipmentStatus(id: number, status: Equipment['status']): void {
    const items = this.equipmentSubject.value.map(x => x.id === id ? { ...x, status } : x);
    this.equipmentSubject.next(items); this.persist('aes_equipment', items);
  }
  setEquipmentAvailable(id: number, available: boolean): void {
    const items = this.equipmentSubject.value.map(x => x.id === id ? { ...x, available } : x);
    this.equipmentSubject.next(items); this.persist('aes_equipment', items);
  }
  validateBooking(equipmentId:number,startDate:string,endDate:string): string | null {
    if(!startDate||!endDate)return 'Start and end dates are required.';
    if(endDate<startDate)return 'End date must be on or after the start date.';
    const today=new Date();today.setHours(0,0,0,0);
    if(new Date(startDate+'T00:00:00')<today)return 'Start date cannot be in the past.';
    const overlap=this.bookingSubject.value.some(b=>b.equipmentId===equipmentId&&!['Rejected','Cancelled','Returned','Completed'].includes(b.status)&&startDate<=b.endDate&&endDate>=b.startDate);
    if(overlap)return 'These dates overlap an existing active booking.';
    const blackout=this.blackoutSubject.value.some(b=>b.equipmentId===equipmentId&&startDate<=b.endDate&&endDate>=b.startDate);
    if(blackout)return 'These dates overlap a maintenance blackout.';
    return null;
  }
  createBooking(booking: Booking): boolean {
    if(this.validateBooking(booking.equipmentId,booking.startDate,booking.endDate))return false;
    const items=[...this.bookingSubject.value,booking];this.bookingSubject.next(items);this.persist('aes_bookings',items);return true;
  }
  private allowedTransitions: Record<BookingStatus, BookingStatus[]> = {
    Pending: ['Approved','Rejected','Cancelled'],
    Approved: ['InUse','Cancelled'],
    InUse: ['Returned','Cancelled'],
    Returned: ['Completed'],
    Completed: [],
    Rejected: [],
    Cancelled: []
  };
  setBookingStatus(id: number, status: BookingStatus): boolean {
    const current = this.bookingSubject.value.find(x => x.id === id);
    if (!current || !this.allowedTransitions[current.status].includes(status)) return false;
    const items = this.bookingSubject.value.map(x => x.id === id ? { ...x, status } : x);
    this.bookingSubject.next(items); this.persist('aes_bookings', items); return true;
  }
  handover(id: number, inspection: HandoverInspection): boolean {
    const current = this.bookingSubject.value.find(x => x.id === id);
    if (!current || current.status !== 'Approved') return false;
    const items = this.bookingSubject.value.map(x => x.id === id ? { ...x, status:'InUse', handover:inspection } as Booking : x);
    this.bookingSubject.next(items); this.persist('aes_bookings', items); return true;
  }
  returnInspection(id: number, inspection: ReturnInspection): boolean {
    const current = this.bookingSubject.value.find(x => x.id === id);
    if (!current || current.status !== 'InUse') return false;
    const items = this.bookingSubject.value.map(x => x.id === id ? { ...x, status:'Returned', returnInspection:inspection } as Booking : x);
    this.bookingSubject.next(items); this.persist('aes_bookings', items); return true;
  }
  addPayment(payment: Payment): boolean {
    if(this.paymentSubject.value.some(p=>p.bookingId===payment.bookingId))return false;
    const items=[...this.paymentSubject.value,payment];this.paymentSubject.next(items);this.persist('aes_payments',items);return true;
  }
  addReview(review: Review): boolean {
    const booking=this.bookingSubject.value.find(b=>b.id===review.bookingId);
    if(!booking||booking.status!=='Completed'||this.reviewSubject.value.some(r=>r.bookingId===review.bookingId))return false;
    const reviews=[...this.reviewSubject.value,review];this.reviewSubject.next(reviews);this.persist('aes_reviews',reviews);
    const equipment=this.equipmentSubject.value.map(e=>{
      if(e.id!==review.equipmentId)return e;
      const average=(e.rating*e.reviews+review.rating)/(e.reviews+1);
      return {...e,rating:Number(average.toFixed(1)),reviews:e.reviews+1};
    });
    this.equipmentSubject.next(equipment);this.persist('aes_equipment',equipment);return true;
  }
  addDispute(dispute: Dispute): void { const items=[...this.disputeSubject.value,dispute];this.disputeSubject.next(items);this.persist('aes_disputes',items); }
  resolveDispute(id: number, resolution: string): void {
    const items=this.disputeSubject.value.map(x => x.id === id ? { ...x, status:'Resolved', resolution } as Dispute : x);
    this.disputeSubject.next(items); this.persist('aes_disputes', items);
  }
  saveBlackout(item: BlackoutRange): void {
    const items=this.blackoutSubject.value; const idx=items.findIndex(x=>x.id===item.id);
    idx>=0 ? items[idx]=item : items.push(item);
    this.blackoutSubject.next([...items]);this.persist('aes_blackouts',items);
  }
  deleteBlackout(id:number):void { const items=this.blackoutSubject.value.filter(x=>x.id!==id);this.blackoutSubject.next(items);this.persist('aes_blackouts',items); }
  addCategory(name: string): boolean {
    const clean = name.trim();
    if (!clean || this.categorySubject.value.some(c => c.name.toLowerCase() === clean.toLowerCase())) return false;
    const items = [...this.categorySubject.value, { id: Date.now(), name: clean, icon: 'bi-grid', count: 0 }];
    this.categorySubject.next(items); this.persist('aes_categories', items);
    return true;
  }
}
