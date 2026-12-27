import { Component } from '@angular/core'; import { CommonModule } from '@angular/common'; import { FormsModule } from '@angular/forms';
import { PlatformService } from '../../services/platform.service'; import { Category, Equipment, Dispute } from '../../models/platform.models';
@Component({standalone:true,imports:[CommonModule,FormsModule],templateUrl:'./admin.html'})
export class Admin {
 tab='overview'; equipment:Equipment[]=[]; disputes:Dispute[]=[]; categories:Category[]=[];
 constructor(public platform:PlatformService){platform.equipment$.subscribe(x=>this.equipment=x);platform.disputes$.subscribe(x=>this.disputes=x);platform.categories$.subscribe(x=>this.categories=x);}
 get pending(){return this.equipment.filter(x=>x.status==='Pending');}
 get utilization(){return [{district:'Nashik',percent:82},{district:'Pune',percent:68},{district:'Nagpur',percent:54}];}
 addCategory(name:string){this.platform.addCategory(name);}
}
