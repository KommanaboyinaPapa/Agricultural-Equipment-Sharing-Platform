import { Injectable } from '@angular/core';
import { Payment } from '../models/platform.models';
import { PlatformService } from './platform.service';
@Injectable({providedIn:'root'})
export class PaymentService {
  payments$;
  constructor(private platform:PlatformService){this.payments$=this.platform.payments$;}
  add(payment:Payment){this.platform.addPayment(payment);}
}
