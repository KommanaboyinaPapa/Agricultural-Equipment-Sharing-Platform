import { Component } from '@angular/core'; import { CommonModule } from '@angular/common'; import { ActivatedRoute, Router, RouterLink } from '@angular/router'; import { FormsModule } from '@angular/forms';
import { PlatformService } from '../../services/platform.service'; import { AuthService } from '../../services/auth.service'; import { Equipment, Booking } from '../../models/platform.models';
@Component({standalone:true,imports:[CommonModule,FormsModule,RouterLink],templateUrl:'./equipment-detail.html'})
export class EquipmentDetail {
 item?: Equipment; days=1; operator=false; message=''; startDate=''; endDate='';
 constructor(route:ActivatedRoute,private platform:PlatformService,private auth:AuthService,private router:Router){platform.getEquipment(Number(route.snapshot.paramMap.get('id'))).subscribe(x=>this.item=x);}
 updateDates(){
  if(!this.startDate||!this.endDate){this.days=1;return;}
  const [sy,sm,sd]=this.startDate.split('-').map(Number);
  const [ey,em,ed]=this.endDate.split('-').map(Number);
  const startUtc=Date.UTC(sy,sm-1,sd), endUtc=Date.UTC(ey,em-1,ed);
  this.days=endUtc>=startUtc ? Math.floor((endUtc-startUtc)/86400000)+1 : 1;
 }
 get base(){return (this.item?.baseRent||0)*this.days;} get operatorFee(){return this.operator?(this.item?.operatorFee||0)*this.days:0;} get total(){return this.base+this.operatorFee+(this.item?.deposit||0);}
 request(){
  if(!this.auth.isLoggedIn()){this.router.navigate(['/login']);return;}
  if(!this.auth.hasRole('Farmer')){this.message='Only Farmer accounts can submit booking requests.';return;}
  if(!this.item)return;
  if(!this.item.available||this.item.status!=='Approved'){this.message='This equipment is currently unavailable for booking.';return;}
  this.updateDates();
  const error=this.platform.validateBooking(this.item.id,this.startDate,this.endDate);
  if(error){this.message=error;return;}
  const u=this.auth.currentUser()!;
  const b:Booking={id:Date.now(),equipmentId:this.item.id,equipmentName:this.item.name,farmerId:u.id,farmerName:u.name,ownerId:this.item.ownerId,startDate:this.startDate,endDate:this.endDate,days:this.days,operator:this.operator,status:'Pending',baseRent:this.base,operatorFee:this.operatorFee,deposit:this.item.deposit,total:this.total};
  if(this.platform.createBooking(b))this.message='Booking request submitted successfully.';
  else this.message='Booking could not be created.';
 }
}
