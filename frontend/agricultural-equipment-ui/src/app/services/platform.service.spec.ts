import { TestBed } from '@angular/core/testing';
import { PlatformService } from './platform.service';
import { Booking } from '../models/platform.models';

describe('PlatformService', () => {
  let service: PlatformService;
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    service = TestBed.inject(PlatformService);
  });

  it('rejects overlapping bookings', () => {
    const booking: Booking={id:999,equipmentId:101,equipmentName:'Test',farmerId:1,farmerName:'Ravi',ownerId:2,startDate:'2027-05-10',endDate:'2027-05-12',days:3,operator:false,status:'Pending',baseRent:6600,operatorFee:0,deposit:8000,total:14600};
    expect(service.createBooking(booking)).toBe(true);
    expect(service.validateBooking(101,'2027-05-11','2027-05-13')).toBe('These dates overlap an existing active booking.');
  });

  it('rejects blackout overlaps', () => {
    service.saveBlackout({id:1,equipmentId:101,startDate:'2027-06-10',endDate:'2027-06-15',reason:'Maintenance'});
    expect(service.validateBooking(101,'2027-06-12','2027-06-13')).toBe('These dates overlap a maintenance blackout.');
  });

  it('prevents duplicate payments', () => {
    const payment={id:1,bookingId:999,date:'2027-01-01',amount:100,method:'UPI',status:'Paid' as const};
    expect(service.addPayment(payment)).toBe(true);
    expect(service.addPayment({...payment,id:2})).toBe(false);
  });

  it('updates equipment rating once and prevents duplicate reviews', () => {
    const booking: Booking={id:998,equipmentId:101,equipmentName:'Test',farmerId:1,farmerName:'Ravi',ownerId:2,startDate:'2027-07-10',endDate:'2027-07-11',days:2,operator:false,status:'Pending',baseRent:4400,operatorFee:0,deposit:8000,total:16800};
    service.createBooking(booking);
    expect(service.setBookingStatus(998,'Approved')).toBe(true);
    expect(service.handover(998,{meterReading:10,condition:'Good',notes:'',handedOverAt:'2027-07-10'})).toBe(true);
    expect(service.returnInspection(998,{meterReading:20,condition:'Good',damageReported:false,damageDescription:'',lateFee:0,adjustment:0,adjustmentReason:'',returnedAt:'2027-07-11'})).toBe(true);
    expect(service.setBookingStatus(998,'Completed')).toBe(true);
    const review={id:1,bookingId:998,equipmentId:101,farmerName:'Ravi',rating:5,comment:'Good',date:'2027-07-12'};
    expect(service.addReview(review)).toBe(true);
    expect(service.addReview({...review,id:2})).toBe(false);
  });

  it('persists core collections', () => {
    service.saveBlackout({id:77,equipmentId:101,startDate:'2027-08-01',endDate:'2027-08-02',reason:'Test'});
    expect(JSON.parse(localStorage.getItem('aes_blackouts')||'[]').length).toBe(1);
    expect(service.addCategory('Drones')).toBe(true);
    expect(service.addCategory('drones')).toBe(false);
    expect(JSON.parse(localStorage.getItem('aes_categories')||'[]').some((c:{name:string})=>c.name==='Drones')).toBe(true);
  });
});
