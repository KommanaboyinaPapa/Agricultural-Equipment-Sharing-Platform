import { Booking, Category, Dispute, Equipment, Payment, Review, User } from '../models/platform.models';

export const users: User[] = [
  { id: 1, name: 'Ravi Kumar', email: 'farmer@example.com', role: 'Farmer', district: 'Nashik' },
  { id: 2, name: 'Suresh Patil', email: 'owner@example.com', role: 'Owner', district: 'Pune' },
  { id: 3, name: 'Platform Admin', email: 'admin@example.com', role: 'Admin', district: 'Pune' }
];

export const categories: Category[] = [
  { id: 1, name: 'Tractors', icon: 'bi-truck', count: 18 },
  { id: 2, name: 'Harvesters', icon: 'bi-grid-3x3', count: 9 },
  { id: 3, name: 'Tillers', icon: 'bi-gear-wide-connected', count: 12 },
  { id: 4, name: 'Sprayers', icon: 'bi-moisture', count: 7 }
];

export const equipment: Equipment[] = [
  { id: 101, name: 'Mahindra 575 DI Tractor', category: 'Tractors', district: 'Nashik', ownerId: 2, ownerName: 'Suresh Patil', ownerPhone: '+91 98765 43210', baseRent: 2200, operatorFee: 600, deposit: 8000, rating: 4.8, reviews: 24, available: true, status: 'Approved', image: '/images/tractor.svg', description: 'Reliable 45 HP tractor for ploughing, sowing and hauling.', specifications: { Power: '45 HP', Fuel: 'Diesel', Drive: '2WD', 'Booking unit': 'Per day' } },
  { id: 102, name: 'John Deere Combine Harvester', category: 'Harvesters', district: 'Pune', ownerId: 2, ownerName: 'Suresh Patil', ownerPhone: '+91 98765 43210', baseRent: 6500, operatorFee: 1200, deposit: 25000, rating: 4.7, reviews: 18, available: true, status: 'Approved', image: '/images/harvester.svg', description: 'High-capacity harvester for efficient wheat and soybean harvesting.', specifications: { Capacity: '2.5 acres/hour', Cutting: '14 feet', Fuel: 'Diesel', 'Booking unit': 'Per day' } },
  { id: 103, name: 'Rotary Power Tiller', category: 'Tillers', district: 'Nagpur', ownerId: 2, ownerName: 'Suresh Patil', ownerPhone: '+91 98765 43210', baseRent: 900, operatorFee: 350, deposit: 3000, rating: 4.5, reviews: 11, available: false, status: 'Approved', image: '/images/tiller.svg', description: 'Compact tiller suited for seedbed preparation and orchard soil work.', specifications: { Power: '13 HP', Width: '100 cm', Fuel: 'Diesel', 'Booking unit': 'Per day' } },
  { id: 104, name: 'Mist Boom Sprayer', category: 'Sprayers', district: 'Nashik', ownerId: 2, ownerName: 'Suresh Patil', ownerPhone: '+91 98765 43210', baseRent: 1400, operatorFee: 400, deposit: 5000, rating: 4.6, reviews: 9, available: true, status: 'Pending', image: '/images/sprayer.svg', description: 'Wide coverage boom sprayer for orchards and field crops.', specifications: { Tank: '400 litres', Coverage: '12 metres', Pump: 'Membrane', 'Booking unit': 'Per day' } }
];

export const bookings: Booking[] = [
  { id: 501, equipmentId: 101, equipmentName: 'Mahindra 575 DI Tractor', farmerId: 1, farmerName: 'Ravi Kumar', ownerId: 2, startDate: '2026-12-28', endDate: '2026-12-30', days: 3, operator: true, status: 'InUse', baseRent: 6600, operatorFee: 1800, deposit: 8000, total: 16400 },
  { id: 502, equipmentId: 102, equipmentName: 'John Deere Combine Harvester', farmerId: 1, farmerName: 'Ravi Kumar', ownerId: 2, startDate: '2026-12-20', endDate: '2026-12-21', days: 2, operator: false, status: 'Completed', baseRent: 13000, operatorFee: 0, deposit: 25000, total: 38000 },
  { id: 503, equipmentId: 103, equipmentName: 'Rotary Power Tiller', farmerId: 1, farmerName: 'Ravi Kumar', ownerId: 2, startDate: '2027-01-05', endDate: '2027-01-06', days: 2, operator: true, status: 'Pending', baseRent: 1800, operatorFee: 700, deposit: 3000, total: 5500 }
];

export const payments: Payment[] = [
  { id: 801, bookingId: 501, date: '2026-12-27', amount: 16400, method: 'UPI', status: 'Paid' },
  { id: 802, bookingId: 502, date: '2026-12-20', amount: 38000, method: 'Card', status: 'Paid' }
];

export const reviews: Review[] = [
  { id: 901, bookingId: 502, equipmentId: 102, farmerName: 'Ravi Kumar', rating: 5, comment: 'Well maintained and efficient. The owner was very helpful.', date: '2026-12-22' }
];

export const disputes: Dispute[] = [
  { id: 701, bookingId: 502, raisedBy: 'Ravi Kumar', reason: 'Excess fuel charge requested after return.', status: 'Open', date: '2026-12-23' }
];
