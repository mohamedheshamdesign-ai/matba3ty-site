import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { QuoteSummary, quoteMessage } from "../src/components/quote-summary";
import { customerView, requestQuote, staffView } from "../src/lib/quotations";
import { digest } from "../src/lib/security";
import { demoConfig } from "../src/lib/seed";
import type { State } from "../src/lib/storage";

const identity = digest("fake guest");

/** A fictional product where the customer has to pick a size. */
function sample(notes = "") {
  const config = structuredClone(demoConfig);
  config.choiceGroups = [{
    id: "test-size", name: "المقاس", description: "", active: true, defaultValueId: "small",
    values: [["small", "صغير"], ["medium", "وسط"]].map(([id, label]) => ({
      id, label, hint: "", priceDelta: "0", paperId: "", finishingIds: [],
    })),
  }];
  const product = config.products.find((item) => item.id === "flyers")!;
  product.customerChoices = [{ groupId: "test-size" }] as typeof product.customerChoices;
  const state: State = {
    config, orders: [], staff: [], audit: [], priceHistory: [], uploads: [],
  };
  const { number } = requestQuote(state, {
    key: randomUUID(), name: "عميل تجريبي", phone: "01000000000", destination: "القاهرة",
    items: [{
      product: "flyers", quantity: 300, notes, files: [],
      selectedChoices: [{ groupId: "test-size", valueId: "medium" }],
    }],
  }, identity);
  return state.quotations!.find((quote) => quote.number === number)!;
}

const html = (quote: Parameters<typeof QuoteSummary>[0]["quote"]) =>
  renderToStaticMarkup(createElement(QuoteSummary, { quote }));
const count = (text: string, part: string) => text.split(part).length - 1;

it("shows the picked choices under the item, for staff and for the customer", () => {
  const quote = sample();
  for (const view of [customerView(quote), staffView(quote)])
    expect(html(view)).toContain("المقاس: وسط");
});

it("puts the picked choices in the WhatsApp text of the quote", () => {
  const text = decodeURIComponent(quoteMessage(customerView(sample()), "201000000000"));
  expect(text).toContain("المقاس: وسط");
});

it("says the choices once when the customer's notes already start with them", () => {
  const shown = html(customerView(sample("المقاس: وسط — لون كحلي")));
  expect(count(shown, "المقاس: وسط")).toBe(1);
  expect(shown).toContain("لون كحلي");
});
