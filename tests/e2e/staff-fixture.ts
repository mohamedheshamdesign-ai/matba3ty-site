import { existsSync } from "node:fs";
import { join } from "node:path";
import { test as base, expect, type BrowserContext } from "@playwright/test";

// One isolated employee per worker. Buyer pages always use separate contexts.
export const test = base.extend<object,{employee:BrowserContext}>({
  employee:[async({browser},provide,worker)=>{
    const {baseURL,viewport,isMobile,hasTouch}=worker.project.use;
    const origin=new URL(baseURL!).origin;
    if(origin!=="http://127.0.0.1:3100" && origin!=="http://127.0.0.1:3101")throw Error("Local demo required");
    // A failed test starts a new worker. Reuse the session, so one failure
    // does not use up the login limit and fail every test after it.
    const session=join(worker.project.outputDir,`employee-${worker.project.name}.json`);
    const signedIn=existsSync(session);
    const employee=await browser.newContext({baseURL,viewport,isMobile,hasTouch,storageState:signedIn?session:undefined});
    try {
      expect((await (await employee.request.get("/api/v1/catalog")).json()).demo).toBe(true);
      if(!signedIn){
      const login=await employee.request.post("/api/v1/auth",{headers:{Origin:origin},data:{email:"employee@example.invalid",password:"fictional-test-only"}});
      expect(login.status()).toBe(200);
      await employee.storageState({path:session});
      }
      await provide(employee);
    } finally { await employee.close(); }
  },{scope:"worker"}],
});
export {expect};
