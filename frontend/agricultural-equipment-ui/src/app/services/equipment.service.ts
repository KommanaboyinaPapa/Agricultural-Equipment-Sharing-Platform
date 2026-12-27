import { Injectable } from '@angular/core';
import { PlatformService } from './platform.service';
@Injectable({providedIn:'root'})
export class EquipmentService {
  items$;
  constructor(private platform: PlatformService) { this.items$ = this.platform.equipment$; }
  get(id:number){return this.platform.getEquipment(id);}
  save(item:any){this.platform.saveEquipment(item);}
  setStatus(id:number,status:any){this.platform.setEquipmentStatus(id,status);}
  setAvailable(id:number,available:boolean){this.platform.setEquipmentAvailable(id,available);}
}
