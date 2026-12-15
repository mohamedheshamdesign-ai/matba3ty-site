import { stagingFixtures } from "../src/lib/staging-fixtures";
import { stagingConfig } from "../src/lib/staging-server";
import { checkBackup, shopBackup } from "../src/lib/backup";
import { supabase, type State } from "../src/lib/storage";
import { staffSchema } from "../src/lib/schema";

// Operator-only. Never include this script or its inputs in the hosted package.
async function main() {
  const { project } = stagingConfig();
  const password = process.env.STAGING_ADMIN_PASSWORD;
  const command = process.argv[2];
  if (project !== process.env.CONFIRMED_EMPTY_STAGING_PROJECT || !password || password.length < 32 ||
      !["seed", "verify", "reset"].includes(command)) throw new Error("configuration");
  const client = supabase();
  const bucket = client.storage.from("private-designs");
  const {data:settings,error:bucketError} = await client.storage.getBucket("private-designs");
  if (bucketError || !settings || settings.public) throw new Error("private bucket");
  const {data:row,error} = await client.from("shop_state").select("value,revision").eq("id",1).maybeSingle();
  if (error || (row && row.value.stagingProject !== project) || (command === "seed" ? !!row : !row)) throw new Error("database marker");
  const email = "preview-owner@example.invalid";
  const users = await client.auth.admin.listUsers();
  if (users.error || users.data.users.length > 1 || users.data.users.some(user => user.email !== email)) throw new Error("unexpected users");
  let id = users.data.users[0]?.id;
  if (!id && command === "seed") {
    const result = await client.auth.admin.createUser({email,password,email_confirm:true});
    if (result.error || !result.data.user) throw new Error(`owner creation ${result.error?.code ?? "failed"}`);
    id = result.data.user.id;
  }
  if (!id || (row && (row.value.staff.length !== 1 || row.value.staff[0].id !== id))) throw new Error("owner mismatch");
  const owner = staffSchema.parse({id,role:"owner",name:"Preview owner",username:"preview-owner",active:true,permissions:[]});
  const {state, objects} = stagingFixtures(owner);
  state.stagingProject = project;
  checkBackup(shopBackup(state));
  if (command === "reset" && process.argv[3] !== `confirm-revision-${row?.revision}`) throw new Error("review revision before reset");
  if (command !== "verify") {
    for (const object of objects) {
      const previous = await bucket.download(object.path);
      if (!previous.data) {
        const write = await bucket.upload(object.path, object.bytes, {contentType:object.contentType,upsert:false});
        if (write.error) throw new Error("upload");
      }
      const check = previous.data ?? (await bucket.download(object.path)).data;
      if (!check || !Buffer.from(await check.arrayBuffer()).equals(object.bytes)) throw new Error("object mismatch");
    }
    if (!row) {
      const result = await client.from("shop_state").insert({ id:1, value:state, revision:1 });
      if (result.error) throw new Error("seed insert");
    } else {
      const result = await client.rpc("save_shop_state", {expected_revision:row.revision,next_value:state});
      if (result.error || result.data !== true) throw new Error("reset conflict");
    }
  }
  const {data:saved} = await client.from("shop_state").select("value,revision").eq("id",1).single();
  if (!saved || saved.value.stagingProject !== project) throw new Error("readback");
  const snapshot:State = saved.value;
  const report = checkBackup(shopBackup(snapshot));
  console.log(JSON.stringify({ ...report, revision:saved.revision, products:snapshot.config.products.length,
    jobs:snapshot.orders.filter(o=>o.job).length, verifiedPayments:snapshot.orders.filter(o=>o.paymentVerified).length,
    simulations:snapshot.orders.filter(o=>o.demoPayment).length, auditedMessages:snapshot.audit.filter(a=>a.action==="notification.preview").length }));
}
main().catch(error => {
  const message = error instanceof Error && /^[a-z_ ]{1,60}$/.test(error.message) ? error.message : "unexpected error";
  console.error("Private staging data check stopped at",message);
  process.exitCode = 1;
});
