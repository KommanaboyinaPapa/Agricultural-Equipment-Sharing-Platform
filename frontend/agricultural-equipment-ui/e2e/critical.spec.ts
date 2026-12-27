import { test, expect } from '@playwright/test';

async function login(page:any,email:string,password:string,role:string){
  await page.goto('/login');
  await page.locator('input[formcontrolname=email]').fill(email);
  await page.locator('input[formcontrolname=password]').fill(password);
  await page.locator('select[formcontrolname=role]').selectOption(role);
  await page.locator('form').getByRole('button',{name:'Login',exact:true}).click();
}

test('public catalog, role login rejection and unauthorized access', async ({page})=>{
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'Equipment that works as hard as you do'})).toBeVisible();
  await page.goto('/equipment');
  await page.getByPlaceholder('Equipment name').fill('Mahindra');
  await expect(page.getByText('1 listings found')).toBeVisible();
  await page.getByRole('link',{name:'View details'}).click();
  await expect(page.getByRole('heading',{name:'Mahindra 575 DI Tractor'})).toBeVisible();

  await page.goto('/login');
  await page.locator('input[formcontrolname=email]').fill('wrong@example.com');
  await page.locator('input[formcontrolname=password]').fill('password');
  await page.locator('form').getByRole('button',{name:'Login',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText(/valid|Mock/i);

  await login(page,'farmer@example.com','password','Farmer');
  await expect(page).toHaveURL(/\/farmer$/);
  await page.goto('/owner');
  await expect(page).toHaveURL('/');
});

test('booking dates reject overlap and blackout and valid request succeeds', async ({page})=>{
  await login(page,'farmer@example.com','password','Farmer');
  await page.addInitScript(()=>{
    localStorage.setItem('aes_bookings',JSON.stringify([{id:900,equipmentId:101,equipmentName:'Mahindra 575 DI Tractor',farmerId:1,farmerName:'Ravi Kumar',ownerId:2,startDate:'2028-05-10',endDate:'2028-05-12',days:3,operator:false,status:'Approved',baseRent:6600,operatorFee:0,deposit:8000,total:14600}]));
    localStorage.setItem('aes_blackouts',JSON.stringify([{id:901,equipmentId:101,startDate:'2028-06-10',endDate:'2028-06-12',reason:'Maintenance'}]));
  });
  await page.goto('/equipment/101');
  await page.reload();
  await page.locator('input[type=date]').nth(0).fill('2028-05-11');
  await page.locator('input[type=date]').nth(1).fill('2028-05-13');
  await page.getByRole('button',{name:'Request booking'}).click();
  await expect(page.getByText('These dates overlap an existing active booking.')).toBeVisible();

  await page.locator('input[type=date]').nth(0).fill('2028-06-11');
  await page.locator('input[type=date]').nth(1).fill('2028-06-12');
  await page.getByRole('button',{name:'Request booking'}).click();
  await expect(page.getByText('These dates overlap a maintenance blackout.')).toBeVisible();

  await page.locator('input[type=date]').nth(0).fill('2028-07-10');
  await page.locator('input[type=date]').nth(1).fill('2028-07-11');
  await page.getByRole('button',{name:'Request booking'}).click();
  await expect(page.getByText('Booking request submitted successfully.')).toBeVisible();
});

test('owner approval, handover, return and farmer payment/review persistence', async ({page})=>{
  test.setTimeout(60_000);
  await login(page,'owner@example.com','password','Owner');
  await expect(page).toHaveURL(/\/owner$/);
  await page.getByRole('button',{name:'Bookings & inspections'}).click();
  await page.getByRole('button',{name:'Approve'}).first().click();
  await page.getByRole('button',{name:'Handover'}).first().click();
  await page.locator('input[type=number]').first().fill('100');
  await page.getByRole('button',{name:'Complete handover'}).click();
  await expect(page.getByText(/Handover completed/i)).toBeVisible();

  const activeRow=page.getByRole('row').filter({hasText:'Mahindra 575 DI Tractor'});
  await activeRow.getByRole('button',{name:'Return inspection'}).click();
  await page.locator('input[type=number]').first().fill('180');
  await page.getByRole('button',{name:'Save return inspection'}).click();
  await expect(page.getByText(/Return inspection saved/i)).toBeVisible();

  await login(page,'farmer@example.com','password','Farmer');
  await page.evaluate(()=>{
    localStorage.setItem('aes_bookings',JSON.stringify([
      {id:950,equipmentId:101,equipmentName:'Mahindra 575 DI Tractor',farmerId:1,farmerName:'Ravi Kumar',ownerId:2,startDate:'2028-07-10',endDate:'2028-07-11',days:2,operator:false,status:'Completed',baseRent:4400,operatorFee:0,deposit:8000,total:12400}
    ]));
  });
  await page.reload();
  await page.getByRole('button',{name:'Payments'}).click();
  await page.locator('.card select').first().selectOption({index:1});
  await page.getByRole('button',{name:'Pay selected with UPI'}).click();
  await expect(page.getByText(/Mock payment recorded/i)).toBeVisible();
  await page.getByRole('button',{name:'Pay selected with UPI'}).click();
  await expect(page.getByText(/already been recorded/i)).toBeVisible();

  await page.getByRole('button',{name:'Reviews & disputes'}).click();
  await page.locator('.card select').first().selectOption({index:1});
  await page.getByPlaceholder('Your review').fill('Excellent equipment');
  await page.getByRole('button',{name:'Submit review'}).click();
  await expect(page.getByText(/Review submitted and rating updated/i)).toBeVisible();
  await page.reload();
  await page.getByRole('button',{name:'Reviews & disputes'}).click();
  await expect(page.getByRole('heading',{name:'Reviews',exact:true}).last()).toBeVisible();
  expect(await page.evaluate(()=>localStorage.getItem('aes_reviews'))).toContain('Excellent equipment');
});

test('mobile layout renders and persistence survives refresh', async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await login(page,'admin@example.com','password','Admin');
  await expect(page).toHaveURL(/\/admin$/);
  await page.reload();
  await expect(page.getByRole('heading',{name:'Overview'})).toBeVisible();
  await expect(page.getByText('Admin')).toBeVisible();
});

test('desktop and mobile console/network smoke audit', async ({page})=>{
  const consoleErrors:string[]=[]; const pageErrors:string[]=[]; const failedRequests:string[]=[];
  page.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text());});
  page.on('pageerror',e=>pageErrors.push(e.message));
  page.on('requestfailed',r=>failedRequests.push(`${r.url()} :: ${r.failure()?.errorText}`));
  await page.setViewportSize({width:1280,height:800});
  await page.goto('/');
  await page.waitForTimeout(500);
  await page.setViewportSize({width:390,height:844});
  await page.reload();
  await page.waitForTimeout(500);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
  await test.info().attach('failed-network-summary',{body:failedRequests.join('\n'),contentType:'text/plain'});
});
