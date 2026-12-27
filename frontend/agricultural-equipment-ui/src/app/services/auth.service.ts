import { Injectable, signal } from '@angular/core';
import { Role, User } from '../models/platform.models';
import { users } from '../data/mock-data';

@Injectable({ providedIn: 'root' })
export class AuthService {
  currentUser = signal<User | null>(this.restore());
  private restore(): User | null { try { return JSON.parse(localStorage.getItem('aes_user') || 'null'); } catch { return null; } }
  login(role: Role, email: string, password: string): boolean {
    const user = users.find(x => x.role === role && x.email.toLowerCase() === email.trim().toLowerCase());
    let registered: User | undefined;
    try {
      const accounts=JSON.parse(localStorage.getItem('aes_mock_accounts')||'[]') as Array<{user:User;password:string}>;
      const account=Array.isArray(accounts)?accounts.find(a=>a.user.role===role&&a.user.email.toLowerCase()===email.trim().toLowerCase()&&a.password===password):undefined;
      if(account) registered=account.user;
    } catch { /* Invalid mock account storage is ignored. */ }
    // Frontend-only mock authentication: demo password is "password".
    if ((!user || password !== 'password') && !registered) return false;
    const authenticated=registered||user!;
    localStorage.setItem('aes_user', JSON.stringify(authenticated));
    this.currentUser.set(authenticated);
    return true;
  }
  register(role: Role, email: string, password: string, name?: string): boolean {
    const cleanEmail = email.trim();
    if (role === 'Admin' || password.length < 6 || !cleanEmail) return false;
    if (users.some(x => x.role === role && x.email.toLowerCase() === cleanEmail.toLowerCase())) return false;
    const displayName = name?.trim() || cleanEmail.split('@')[0];
    const user:User={id:Date.now(),name:displayName,email:cleanEmail,role};
    let accounts:Array<{user:User;password:string}>=[];
    try { const stored=JSON.parse(localStorage.getItem('aes_mock_accounts')||'[]'); if(Array.isArray(stored)) accounts=stored; } catch { accounts=[]; }
    if(accounts.some(a=>a.user.role===role&&a.user.email.toLowerCase()===cleanEmail.toLowerCase())) return false;
    accounts.push({user,password});
    localStorage.setItem('aes_mock_accounts',JSON.stringify(accounts));
    localStorage.setItem('aes_user',JSON.stringify(user));
    this.currentUser.set(user);
    return true;
  }
  logout(): void { localStorage.removeItem('aes_user'); this.currentUser.set(null); }
  isLoggedIn(): boolean { return !!this.currentUser(); }
  hasRole(role: Role): boolean { return this.currentUser()?.role === role; }
}
