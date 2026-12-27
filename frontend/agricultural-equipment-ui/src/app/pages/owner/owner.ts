import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { combineLatest } from 'rxjs';
import { PlatformService } from '../../services/platform.service';
import { AuthService } from '../../services/auth.service';
import { BlackoutRange, Booking, Equipment, HandoverInspection, ReturnInspection } from '../../models/platform.models';
import { BookingTimeline } from '../../shared/booking-timeline/booking-timeline';

@Component({standalone:true,imports:[CommonModule,FormsModule,BookingTimeline],templateUrl:'./owner.html'})
export class Owner {
 tab='overview'; equipment:Equipment[]=[]; bookings:Booking[]=[]; blackouts:BlackoutRange[]=[]; editing:Equipment|null=null;
 blackoutEquipmentId=101; blackoutStart=''; blackoutEnd=''; blackoutReason='Maintenance'; editingBlackout:BlackoutRange|null=null;
 handoverBooking:Booking|null=null; handoverMeter:number|null=null; handoverCondition='Good'; handoverNotes='';
 returnBooking:Booking|null=null; returnMeter:number|null=null; returnCondition='Good'; damageReported=false; damageDescription=''; lateFee=0; adjustment=0; adjustmentReason='';
 month=new Date(new Date().getFullYear(),new Date().getMonth(),1);
 actionMessage='';
 blank:Equipment={id:0,name:'',category:'Tractors',district:'Pune',ownerId:2,ownerName:'Suresh Patil',ownerPhone:'+91 98765 43210',baseRent:1000,operatorFee:300,deposit:3000,rating:0,reviews:0,available:true,status:'Pending',image:'',description:'',specifications:{Power:''}};
 constructor(public platform:PlatformService, private auth:AuthService){
  combineLatest([platform.equipment$, platform.bookings$, platform.blackouts$]).subscribe(([eq, bk, bo])=>{
   const uid=this.auth.currentUser()?.id;
   this.equipment=eq.filter(e=>e.ownerId===uid);
   this.bookings=bk.filter(b=>b.ownerId===uid);
   const ownedIds=new Set(this.equipment.map(e=>e.id));
   this.blackouts=bo.filter(b=>ownedIds.has(b.equipmentId));
   if(this.equipment.length && !ownedIds.has(Number(this.blackoutEquipmentId))){
    this.blackoutEquipmentId=this.equipment[0].id;
   }
  });
 }
 private defaultImageFor(category:string){
  const map:Record<string,string>={Tractors:'/images/tractor.svg',Harvesters:'/images/harvester.svg',Tillers:'/images/tiller.svg',Sprayers:'/images/sprayer.svg'};
  return map[category]||'/images/tractor.svg';
 }
 get earnings(){return this.bookings.filter(b=>b.status==='Completed'||b.status==='InUse').reduce((s,b)=>s+b.baseRent,0);}
 equipmentById(id:number){return this.equipment.find(e=>e.id===id);}
 get calendarDays(): (Date|null)[] {
  const y=this.month.getFullYear(), m=this.month.getMonth(), count=new Date(y,m+1,0).getDate(), offset=new Date(y,m,1).getDay();
  const days:Array<Date|null>=Array(offset).fill(null);
  for(let d=1;d<=count;d++) days.push(new Date(y,m,d));
  while(days.length%7) days.push(null); return days;
 }
 monthLabel(){return this.month.toLocaleDateString(undefined,{month:'long',year:'numeric'});}
 moveMonth(delta:number){this.month=new Date(this.month.getFullYear(),this.month.getMonth()+delta,1);}
 isBlackout(date:Date|null){if(!date)return false;const key=this.localDate(date);const targetId=Number(this.blackoutEquipmentId);return this.blackouts.some(b=>b.equipmentId===targetId&&key>=b.startDate&&key<=b.endDate);}
 private localDate(d:Date){const p=(n:number)=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;}
 startAdd(){
  const u=this.auth.currentUser();
  this.editing={...this.blank,ownerId:u?.id||2,ownerName:u?.name||'Owner',specifications:{...this.blank.specifications}};
 }
 save(){
  if(!this.editing)return;
  if(!this.editing.name.trim()||!this.editing.district.trim()||Number(this.editing.baseRent)<=0||Number(this.editing.operatorFee)<0||Number(this.editing.deposit)<0){
   this.actionMessage='Enter a valid name, district, and non-negative pricing with positive base rent.';return;
  }
  const u=this.auth.currentUser();
  const item:Equipment={
   ...this.editing,
   id:this.editing.id||Date.now(),
   name:this.editing.name.trim(),
   district:this.editing.district.trim(),
   ownerId:this.editing.ownerId||u?.id||2,
   ownerName:this.editing.ownerName||u?.name||'Owner',
   baseRent:Number(this.editing.baseRent),
   operatorFee:Number(this.editing.operatorFee),
   deposit:Number(this.editing.deposit),
   image:this.editing.image.trim()||this.defaultImageFor(this.editing.category)
  };
  this.platform.saveEquipment(item);this.editing=null;this.actionMessage='Listing saved.';
 }
 edit(item:Equipment){this.editing={...item,specifications:{...item.specifications}};}
 toggle(item:Equipment){this.platform.setEquipmentAvailable(item.id,!item.available);}
 archive(item:Equipment){this.platform.setEquipmentStatus(item.id,'Rejected');}
 saveBlackout(){
  if(!this.blackoutStart||!this.blackoutEnd||this.blackoutEnd<this.blackoutStart){this.actionMessage='Enter a valid blackout date range.';return;}
  const targetId=Number(this.blackoutEquipmentId);
  if(!this.equipment.some(e=>e.id===targetId)){this.actionMessage='Select an equipment listing first.';return;}
  const item:BlackoutRange={id:this.editingBlackout?.id||Date.now(),equipmentId:targetId,startDate:this.blackoutStart,endDate:this.blackoutEnd,reason:this.blackoutReason};
  this.platform.saveBlackout(item);this.resetBlackout();this.actionMessage='Blackout saved.';
 }
 editBlackout(b:BlackoutRange){this.editingBlackout=b;this.blackoutEquipmentId=b.equipmentId;this.blackoutStart=b.startDate;this.blackoutEnd=b.endDate;this.blackoutReason=b.reason;}
 deleteBlackout(b:BlackoutRange){this.platform.deleteBlackout(b.id);this.actionMessage='Blackout deleted.';}
 resetBlackout(){this.editingBlackout=null;this.blackoutStart='';this.blackoutEnd='';this.blackoutReason='Maintenance';}
 approve(b:Booking){if(!this.platform.setBookingStatus(b.id,'Approved'))this.actionMessage='Invalid transition.';else this.actionMessage='Booking approved.';}
 reject(b:Booking){if(!this.platform.setBookingStatus(b.id,'Rejected'))this.actionMessage='Invalid transition.';else this.actionMessage='Booking rejected.';}
 openHandover(b:Booking){this.returnBooking=null;this.handoverBooking=b;this.handoverMeter=null;this.handoverNotes='';this.handoverCondition='Good';}
 submitHandover(){
  if(!this.handoverBooking||this.handoverMeter===null)return;
  if(Number(this.handoverMeter)<0){this.actionMessage='Meter reading cannot be negative.';return;}
  const inspection:HandoverInspection={meterReading:Number(this.handoverMeter),condition:this.handoverCondition,notes:this.handoverNotes,handedOverAt:new Date().toISOString()};
  if(this.platform.handover(this.handoverBooking.id,inspection)){this.actionMessage='Handover completed.';this.handoverBooking=null;}else this.actionMessage='Handover requires an approved booking.';
 }
 openReturn(b:Booking){this.handoverBooking=null;this.returnBooking=b;this.returnMeter=null;this.damageReported=false;this.damageDescription='';this.lateFee=0;this.adjustment=0;this.adjustmentReason='';}
 submitReturn(){
  if(!this.returnBooking||this.returnMeter===null)return;
  const meter=Number(this.returnMeter);
  if(meter<0){this.actionMessage='Return meter reading cannot be negative.';return;}
  if(this.returnBooking.handover && meter<this.returnBooking.handover.meterReading){this.actionMessage='Return meter reading cannot be less than handover reading.';return;}
  if(Number(this.lateFee)<0){this.actionMessage='Late fee cannot be negative.';return;}
  if(this.damageReported && !this.damageDescription.trim()){this.actionMessage='Enter damage details when damage is reported.';return;}
  const inspection:ReturnInspection={meterReading:meter,condition:this.returnCondition,damageReported:this.damageReported,damageDescription:this.damageDescription,lateFee:Number(this.lateFee),adjustment:Number(this.adjustment),adjustmentReason:this.adjustmentReason,returnedAt:new Date().toISOString()};
  if(this.platform.returnInspection(this.returnBooking.id,inspection)){this.actionMessage='Return inspection saved.';this.returnBooking=null;}else this.actionMessage='Return inspection requires an in-use booking.';
 }
 complete(b:Booking){if(!this.platform.setBookingStatus(b.id,'Completed'))this.actionMessage='Only returned bookings can be completed.';else this.actionMessage='Booking completed.';}
}
