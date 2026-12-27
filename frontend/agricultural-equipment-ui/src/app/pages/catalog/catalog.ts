import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PlatformService } from '../../services/platform.service';
import { Category, Equipment } from '../../models/platform.models';

@Component({
 standalone:true, imports:[CommonModule, FormsModule, RouterLink], selector:'app-catalog',
 templateUrl:'./catalog.html'
})
export class Catalog {
 items: Equipment[]=[]; categories: Category[]=[]; category=''; district=''; availability=''; query=''; sort='rating'; page=1;
 constructor(private platform:PlatformService, route:ActivatedRoute){
  platform.equipment$.subscribe(x=>this.items=x.filter(e=>e.status==='Approved'));
  platform.categories$.subscribe(x=>this.categories=x);
  route.queryParams.subscribe(p=>{this.query=p['q']||'';this.district=p['district']||'';this.category=p['category']||'';this.page=1;});
 }
 resetPage(){ this.page=1; }
 get filtered(){ let x=this.items.filter(i=>(!this.category||i.category===this.category)&&(!this.district||i.district===this.district)&&(!this.availability||(this.availability==='Available'?i.available:!i.available))&&(!this.query||i.name.toLowerCase().includes(this.query.toLowerCase()))); return x.sort((a,b)=>this.sort==='price'?a.baseRent-b.baseRent:this.sort==='name'?a.name.localeCompare(b.name):b.rating-a.rating); }
 get paged(){ return this.filtered.slice((this.page-1)*6,this.page*6); }
 get pages(){ return Math.max(1,Math.ceil(this.filtered.length/6)); }
}
