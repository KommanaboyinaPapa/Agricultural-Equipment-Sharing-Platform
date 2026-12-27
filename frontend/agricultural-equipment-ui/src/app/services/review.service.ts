import { Injectable } from '@angular/core';
import { Review } from '../models/platform.models';
import { PlatformService } from './platform.service';
@Injectable({providedIn:'root'})
export class ReviewService {
  reviews$;
  constructor(private platform:PlatformService){this.reviews$=this.platform.reviews$;}
  add(review:Review){this.platform.addReview(review);}
}
