import { Component } from '@angular/core'; import { CommonModule } from '@angular/common'; import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms'; import { ActivatedRoute, Router } from '@angular/router'; import { AuthService } from '../../services/auth.service'; import { Role } from '../../models/platform.models';
@Component({standalone:true,imports:[CommonModule,ReactiveFormsModule],templateUrl:'./auth.html'})
export class Auth {
 mode='login'; role:Role='Farmer'; form;
 authError='';
 constructor(fb:FormBuilder,private auth:AuthService,private router:Router,route:ActivatedRoute){this.form=fb.nonNullable.group({name:[''],email:['', [Validators.required,Validators.email]],password:['',[Validators.required,Validators.minLength(6)]],role:['Farmer',Validators.required]});this.mode=route.snapshot.routeConfig?.path==='register'?'register':'login';}
 setMode(next: 'login' | 'register'){
  this.mode = next;
  this.authError = '';
  if (next === 'register' && this.form.value.role === 'Admin') {
   this.form.patchValue({ role: 'Farmer' });
  }
 }
 submit(){
  const cleanName = (this.form.value.name || '').trim();
  if(this.form.controls.email.invalid||this.form.controls.password.invalid||(this.mode==='register'&&!cleanName)){this.authError='Enter a valid name (for registration), email and a password of at least 6 characters.';return;}
  const role=this.form.value.role as Role;
  const ok=this.mode==='register'
    ? this.auth.register(role,this.form.value.email!,this.form.value.password!,cleanName)
    : this.auth.login(role,this.form.value.email!,this.form.value.password!);
  if(!ok){this.authError=this.mode==='register'?'Registration could not be completed with those mock details.':'Mock credentials do not match the selected role.';return;}
  this.router.navigate([role==='Owner'?'/owner':role==='Admin'?'/admin':'/farmer']);
 }
}
