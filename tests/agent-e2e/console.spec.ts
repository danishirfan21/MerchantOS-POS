import {test,expect} from '@playwright/test';
test.beforeEach(async({context})=>{
 await context.addCookies([{name:'MerchantOS.Pos.Session',value:'fixture-session',url:'http://127.0.0.1:4201',httpOnly:true,sameSite:'Strict'}]);
});
test('sales evidence and activity',async({page},info)=>{
 await page.goto('http://127.0.0.1:4201');
 await expect(page.getByRole('heading',{name:'Operations agent'})).toBeVisible();
 await page.getByRole('button',{name:/Sales performance/}).click();
 await page.getByRole('button',{name:/Run analysis/}).click();
 await expect(page.getByRole('heading',{name:'Sales summary'})).toBeVisible();
 await expect(page.getByText('Revenue incl. VAT')).toBeVisible();
 await page.screenshot({path:'docs/ai-operations/screenshots/sales-'+info.project.name+'.png',fullPage:true});
 await page.getByRole('button',{name:/Activity history/}).click();
 await expect(page.getByRole('heading',{name:'Activity history'})).toBeVisible();
 await expect(page.getByText('get_sales_summary').first()).toBeVisible();
});
test('inventory and historical orders',async({page})=>{
 await page.goto('http://127.0.0.1:4201');
 await page.getByRole('button',{name:/Inventory exceptions/}).click();
 await page.getByRole('button',{name:/Run analysis/}).click();
 await expect(page.getByText('Wireless headphones · DEMO-A01')).toBeVisible();
 await page.getByRole('button',{name:/Order investigation/}).click();
 await page.getByRole('button',{name:/Run analysis/}).click();
 await expect(page.getByRole('heading',{name:'Order receipt'})).toBeVisible();
 await expect(page.getByText('MOS-FIXTURE').first()).toBeVisible();
});

test('policy review shows grounded citations',async({page},info)=>{
 await page.goto('http://127.0.0.1:4201');
 await page.getByRole('button',{name:/Policy review/}).click();
 await page.getByRole('button',{name:/Run analysis/}).click();
 await expect(page.getByRole('heading',{name:'Retail policy evidence'})).toBeVisible();
 await expect(page.getByText('replenishment@2.0#1',{exact:true})).toBeVisible();
 await page.screenshot({path:'docs/ai-operations/screenshots/policy-'+info.project.name+'.png',fullPage:true});
});
