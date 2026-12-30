import {describe,it,expect} from 'vitest';
import {lowStock,formatHalalas} from './business-results';
describe('business result presentation',()=>{
 it('includes zero and threshold stock without changing the input',()=>{
  const products=[{stock:0},{stock:5},{stock:6}];
  expect(lowStock(products,5)).toEqual([{stock:0},{stock:5}]);
  expect(products).toHaveLength(3);
 });
 it('formats integer halalas as SAR',()=>{expect(formatHalalas(11500)).toContain('115.00');});
});
