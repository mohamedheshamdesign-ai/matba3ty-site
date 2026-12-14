import { expect, it, vi } from 'vitest';
import { demoConfig } from '../src/lib/seed';

it('serializes a demo reader with a writer across module instances and releases the lock after a failed operation',async()=>{
  const snapshot={revision:1,value:{config:demoConfig,orders:[],uploads:[],audit:[],staff:[],priceHistory:[]}};
  let saved=JSON.stringify(snapshot), temporary='';
  const events:string[]=[];
  let release!:()=>void, entered!:()=>void;
  const waiting=new Promise<void>(resolve=>{release=resolve});
  const started=new Promise<void>(resolve=>{entered=resolve});
  vi.stubEnv('MATBA3TY_DEMO','true');
  vi.doMock('node:fs/promises',()=>({
    mkdir:async()=>{},
    readFile:async()=>{events.push('read');return saved},
    writeFile:async(_:string,value:string)=>{temporary=value;events.push('write');entered();await waiting},
    rename:async()=>{events.push('replace');saved=temporary},
  }));
  try {
    vi.resetModules();
    const admin=await import('../src/lib/storage');
    vi.resetModules();
    const media=await import('../src/lib/storage');
    const write=admin.mutate(state=>{state.config.settings.headline='Fictional update'});
    await started;
    const reading=media.readState();
    await Promise.resolve();
    release();
    await write;
    expect((await reading).config.settings.headline).toBe('Fictional update');
    expect(events).toEqual(['read','write','replace','read']);
    await expect(media.mutate(()=>{throw new Error('Rejected change')})).rejects.toThrow('Rejected change');
    expect((await admin.readState()).config.settings.headline).toBe('Fictional update');
    expect(JSON.parse(saved).revision).toBe(2);
  } finally {
    release();
    vi.doUnmock('node:fs/promises');
    vi.unstubAllEnvs();
    vi.resetModules();
  }
});
