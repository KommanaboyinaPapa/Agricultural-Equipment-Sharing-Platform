import { Component } from '@angular/core'; import { CommonModule } from '@angular/common'; import { FormsModule } from '@angular/forms'; import { RouterLink } from '@angular/router';
import { combineLatest } from 'rxjs';
import { PlatformService } from '../../services/platform.service'; import { AuthService } from '../../services/auth.service'; import { Booking, Payment } from '../../models/platform.models';
import { BookingTimeline } from '../../shared/booking-timeline/booking-timeline';
@Component({standalone:true,imports:[CommonModule,FormsModule,RouterLink,BookingTimeline],templateUrl:'./farmer.html'})
export class Farmer {
 tab='overview'; bookings:Booking[]=[]; payments:Payment[]=[]; rating=5; comment=''; disputeReason=''; disputeBooking=0;
 selectedPaymentBooking=0; selectedReviewBooking=0; actionMessage='';
 constructor(public platform:PlatformService, public auth:AuthService){
  combineLatest([platform.bookings$, platform.payments$]).subscribe(([allBookings, allPayments])=>{
   const uid=this.auth.currentUser()?.id;
   this.bookings=allBookings.filter(b=>b.farmerId===uid);
   const bookingIds=new Set(this.bookings.map(b=>b.id));
   this.payments=allPayments.filter(p=>bookingIds.has(p.bookingId));
  });
 }
 get activeBookingsCount(){return this.bookings.filter(b=>['Pending','Approved','InUse','Returned'].includes(b.status)).length;}
 get completedRentalsCount(){return this.bookings.filter(b=>b.status==='Completed').length;}
 get totalSpent(){return this.payments.reduce((s,p)=>s+p.amount,0);}
 cancel(b:Booking){
  const ok=this.platform.setBookingStatus(b.id,'Cancelled');
  this.actionMessage=ok?'Booking cancelled.':'This booking cannot be cancelled.';
 }
 paySelected(){
  const booking=this.bookings.find(b=>b.id===Number(this.selectedPaymentBooking));
  if(!booking){this.actionMessage='Select a booking to pay.';return;}
  if(booking.status==='Rejected'||booking.status==='Cancelled'){this.actionMessage='Rejected or cancelled bookings cannot be paid.';return;}
  const added=this.platform.addPayment({id:Date.now(),bookingId:booking.id,date:new Date().toISOString().slice(0,10),amount:booking.total,method:'UPI',status:'Paid'});
  this.actionMessage=added?'Mock payment recorded.':'A payment has already been recorded for this booking.';
 }
 reviewSelected(){
  const booking=this.bookings.find(b=>b.id===Number(this.selectedReviewBooking)&&b.status==='Completed');
  if(!booking){this.actionMessage='Select a completed booking to review.';return;}
  const added=this.platform.addReview({id:Date.now(),bookingId:booking.id,equipmentId:booking.equipmentId,farmerName:this.auth.currentUser()?.name||'Farmer',rating:this.rating,comment:this.comment,date:new Date().toISOString().slice(0,10)});
  this.actionMessage=added?'Review submitted and rating updated.':'Review already exists or this booking is not eligible.';
  if(added)this.comment='';
 }
 dispute(){
  const bookingId=Number(this.disputeBooking);
  if(!bookingId||!this.disputeReason.trim()){this.actionMessage='Select a booking and enter a dispute reason.';return;}
  this.platform.addDispute({id:Date.now(),bookingId,raisedBy:this.auth.currentUser()?.name||'Farmer',reason:this.disputeReason.trim(),status:'Open',date:new Date().toISOString().slice(0,10)});
  this.disputeReason='';
  this.actionMessage='Dispute submitted for admin review.';
 }
}
