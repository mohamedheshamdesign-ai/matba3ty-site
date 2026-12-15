import { test as base, expect, type BrowserContext } from "@playwright/test";

// One isolated employee per worker. Buyer pages always use separate contexts.
export const test = base.extend<object,{employee:BrowserContext}>({
  employee:[async({browser},provide,worker)=>{
    const {baseURL,viewport,isMobile,hasTouch}=worker.project.use;
    const origin=new URL(baseURL!).origin;
    if(origin!=="http://127.0.0.1:3100" && origin!=="http://127.0.0.1:3101")throw Error("Local demo required");
    const employee=await browser.newContext({baseURL,viewport,isMobile,hasTouch});
    try {
      expect((await (await employee.request.get("/api/v1/catalog")).json()).demo).toBe(true);
      const login=await employee.request.post("/api/v1/auth",{headers:{Origin:origin},data:{email:"employee@example.invalid",password:"fictional-test-only"}});
      expect(login.status()).toBe(200);
      await provide(employee);
    } finally { await employee.close(); }
  },{scope:"worker"}],
});
export {expect};
