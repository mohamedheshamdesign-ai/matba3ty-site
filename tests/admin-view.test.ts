import { describe, expect, it } from "vitest";
import { orderView, report } from "../src/lib/admin";
import { publicOrder } from "../src/lib/orders";
import type { Order, State } from "../src/lib/storage";

const fixture = {
  id: "00000000-0000-4000-8000-000000000008",
  number: "MT-FAKE123",
  tokenHash: "private-token-hash",
  sessionHash: "private-session-hash",
  idempotencyKey: "private-idempotency-key",
  checkoutHash: "private-checkout-hash",
  customer: { name: "Fictional Person", phone: "01000000000", email: "fictional@example.invalid", address: "Fictional Street Cairo 123" },
  lines: [{
    productName: "Fake business cards", options: "Fake 350 gsm",
    quantity: 250, price: "100", unitPrice: "0.40", cost: "60", profit: "40", snapshot: { machine: "private cost inputs" },
    input: { productId: "business-cards", sizeId: "card", paperId: "coated-350", sides: 2 as const,
      finishingIds: [], quantity: 250, artworkNote: "private fictional artwork note", uploadId: "private-design-file" },
  }],
  subtotal: "100", shipping: "15", shippingName: "Fictional zone", discount: "0", total: "115",
  payment: "transfer" as const, receiptId: "private-receipt-file", paymentVerified: false,
  proof: { id: "private-proof-file", sentAt: "2026-12-14T12:00:00.000Z", feedback: "private proof feedback" },
  salesAgent: "Fake Agent", status: "design_review" as const,
  createdAt: "2026-12-14T12:00:00.000Z", history: [{ status: "design_review" as const, date: "2026-12-14T12:00:00.000Z" }],
} satisfies Order;

describe("finance-only order projection", () => {
  it('counts delivered jobs, multi-line products and quote decisions independently',()=>{
    const delivered:Order = {...fixture,status:'delivered',lines:[...fixture.lines,...fixture.lines],total:'205',subtotal:'200',discount:'10'};
    const result = report({orders:[delivered,delivered,{...delivered,paymentReversed:true},{...delivered,status:'cancelled'}],quotations:(['accepted','declined','pending','offered'] as const).map(status=>({status}))});
    expect(result).toMatchObject({reversed:1,reversedValue:'205',revenue:'380',average:'190.00',cost:'360',repeatPhones:1,accepted:1,decisions:2,acceptance:'50.0',products:[{orders:2,quantity:1000,value:'400'}]});
    expect(JSON.stringify(result)).not.toContain(fixture.customer.phone);
    expect(report({orders:[]})).toMatchObject({average:null,acceptance:null});
  });
  it('shows payment reversal separately and retains incurred production cost',()=>{
    const order:Order={...fixture,status:'delivered',payment:'paymob',paymentReversed:true};
    expect(publicOrder(order).paymentReversed).toBe(true);
    expect(orderView(order,true,false).paymentReversed).toBe(true);
    expect(report({orders:[order]} as State)).toMatchObject({delivered:1,booked:'0',revenue:'0',cost:'60',profit:'-60'});
  });
  it("keeps payment verification fields while omitting buyer, artwork and cost details", () => {
    const serialized = JSON.stringify(orderView(fixture, true, false));
    expect(serialized).toContain('"receiptId":"private-receipt-file"');
    expect(serialized).toContain('"total":"115"');
    for (const value of ["Fictional Person", "01000000000", "fictional@example.invalid", "Fictional Street", "private-design-file", "private-proof-file", fixture.lines[0].input.artworkNote, "private proof feedback", "private cost inputs", "\"cost\"", "\"profit\""]) {
      expect(serialized).not.toContain(value);
    }
  });

  it("preserves operational details for order staff and removes identity digests", () => {
    const serialized = JSON.stringify(orderView(fixture, false, true));
    expect(serialized).toContain("Fictional Person");
    expect(serialized).toContain("private-design-file");
    expect(serialized).toContain(fixture.lines[0].input.artworkNote);
    expect(serialized).not.toContain("receiptId");
    expect(serialized).not.toContain("private-token-hash");
    expect(serialized).not.toContain("private-session-hash");
  });

  it("keeps internal figures out of customer and operations responses", () => {
    expect(() => orderView(fixture, false, false)).toThrow();
    for (const view of [publicOrder(fixture), orderView(fixture, false, true)]) {
      for (const key of ["cost", "profit", "snapshot"]) expect(view.lines[0]).not.toHaveProperty(key);
    }
    expect(orderView(fixture, true, true).lines[0]).toMatchObject({cost: "60", profit: "40"});
    expect(orderView({...fixture, proof: undefined}, true, false).proof).toBeUndefined();
  });
});
