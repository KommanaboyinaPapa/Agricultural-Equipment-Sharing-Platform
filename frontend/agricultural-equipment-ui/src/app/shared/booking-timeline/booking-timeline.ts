import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BookingStatus } from '../../models/platform.models';

@Component({
  standalone:true, imports:[CommonModule], selector:'app-booking-timeline',
  templateUrl:'./booking-timeline.html', styleUrl:'./booking-timeline.css'
})
export class BookingTimeline {
 @Input() status: BookingStatus = 'Pending';
 steps: BookingStatus[]=['Pending','Approved','InUse','Returned','Completed'];
 index(status:BookingStatus){return this.steps.indexOf(status);}
 isSpecial(){return this.status==='Rejected'||this.status==='Cancelled';}
}
