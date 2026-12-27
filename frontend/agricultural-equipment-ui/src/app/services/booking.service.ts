import { Injectable } from '@angular/core';
import { Booking } from '../models/platform.models';
import { PlatformService } from './platform.service';
@Injectable({providedIn:'root'})
export class BookingService {
  bookings$;
  constructor(private platform:PlatformService){this.bookings$=this.platform.bookings$;}
  create(booking:Booking){this.platform.createBooking(booking);}
  setStatus(id:number,status:Booking['status']){this.platform.setBookingStatus(id,status);}
}
