import { Injectable } from '@angular/core';
import { Dispute } from '../models/platform.models';
import { PlatformService } from './platform.service';
@Injectable({providedIn:'root'})
export class DisputeService {
  disputes$;
  constructor(private platform:PlatformService){this.disputes$=this.platform.disputes$;}
  add(dispute:Dispute){this.platform.addDispute(dispute);}
  resolve(id:number,resolution:string){this.platform.resolveDispute(id,resolution);}
}
