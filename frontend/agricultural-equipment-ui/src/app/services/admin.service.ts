import { Injectable } from '@angular/core';
import { PlatformService } from './platform.service';
@Injectable({providedIn:'root'})
export class AdminService {
  equipment$; disputes$;
  constructor(private platform:PlatformService){this.equipment$=this.platform.equipment$;this.disputes$=this.platform.disputes$;}
  setListingStatus(id:number,status:'Approved'|'Pending'|'Rejected'){this.platform.setEquipmentStatus(id,status);}
  resolveDispute(id:number,resolution:string){this.platform.resolveDispute(id,resolution);}
}
