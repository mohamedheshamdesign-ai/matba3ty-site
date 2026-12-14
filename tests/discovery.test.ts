import {expect,it} from 'vitest';
import {demoConfig} from '../src/lib/seed';
import {publicCatalog} from '../src/lib/pricing';
import {catalogFilter,minimumQuantity} from '../src/lib/discovery';

it('recognizes exact supported card quantities in both scripts and skips pack counts',()=>{
  const card=publicCatalog(demoConfig).products.find(p=>p.id==='business-cards')!;
  for(const query of ['كروت شخصية 250','business cards ٢٥٠','visiting cards ۲۵۰','بيزنس كارد']) expect(catalogFilter(query)(card)).toBe(true);
  expect(catalogFilter('cards 25')(card)).toBe(false);
  expect(catalogFilter('250')({...card,listed:true})).toBe(false);
  expect(minimumQuantity({...card,listed:true})).toBeUndefined();
  expect(catalogFilter('cards 2500')({...card,quantities:[250]})).toBe(false);
});
