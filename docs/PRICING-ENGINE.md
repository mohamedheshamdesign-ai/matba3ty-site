# محرك وخدمة التسعير — Matba3ty

آخر تحديث: 2026-11-02

## 1. المصدر والنسخة

- المرجع الأصلي: `reference/Print-Calc.html` → `makePricingEngine` (كتلة script 6). **لا يُعدَّل.**
- النسخة المنقولة: `lib/pricing/engine.ts`، إصدار `1.0.0`.
- الاختبار الحاكم: `tests/engine-parity.test.ts` يشغّل دالة الحاسبة الأصلية ويقارن مخرجات حالات متعددة حرفياً.
- `decimal.js@10.4.3` بدقة 50 خانة و`ROUND_HALF_UP`.

> أي تعديل في الصيغ أو الترتيب يجب أن يكون قرار عمل مقصوداً، موثقاً، ومغطى باختبار تطابق جديد. لا تُعدّل المعادلات «للتنظيف».

## 2. الطبقات

| الملف | المسؤولية |
| --- | --- |
| `lib/pricing/engine.ts` | حساب نقي من `PricingInput + EngineConfig` إلى `PricingResult` |
| `lib/pricing/types.ts` | عقود الأنواع |
| `lib/pricing/service.ts` | تحميل القاعدة/الورق/الماكينة/الجدول/التقريب، النشر، تنقية مدخلات العميل، تحويل الأخطاء العامة |
| `lib/pricing-admin.ts` | تحقق وحفظ بيانات التسعير (ورق، ماكينات، تشطيبات، جداول، تقريب) |
| `app/admin/(dashboard)/pricing/data/` | واجهة إدارة بيانات التسعير + سجل أسعار الورق |
| `lib/cart.ts` | إعادة حساب السلة على الخادم |
| `lib/orders.ts` | إعادة الحساب ولقطة السعر عند إنشاء الطلب |
| `tests/pricing-service.test.ts` | تكامل الخدمة مع قاعدة بيانات مؤقتة |

## 3. الاستراتيجيات

| الاستراتيجية | البنود |
| --- | --- |
| `detailed` | ورق + زنكات + طباعة + تشطيبات + إضافات |
| `table` | جدول أسعار فقط؛ يمكن أن يكون سعر بيع أو تكلفة |
| `hybrid` | جدول + ورق/طباعة/تشطيب، ثم معامل ربح |

- `table` + `valueType: "selling"`: الجدول سعر بيع نهائي، **لا يُطبق معامل ربح**، و`costKnown = false`.
- `table`/`hybrid` + `valueType: "cost"`: الجدول تكلفة، ويُطبق معامل الربح.
- `detailed` بلا أي بند مفعّل = خطأ إعداد.

## 4. المدخلات

```ts
type PricingInput = {
  quantity: number|string;
  paperId?; paperSheets?; printSheets?;
  machineId?; sides?; colorsFront?; colorsBack?;
  variant?;
  finishing?: { opId; repeats?; sheets?; units? }[];
  // إدارة فقط:
  paperPriceOverride?; paperOverrideReason?;
  manualPrice?; manualReason?;
};
```

### تنقية العميل

`sanitizeCustomerInput` يمرر فقط:

- `quantity`, `paperId`, `paperSheets`, `printSheets`, `machineId`, `sides`, `colorsFront`, `colorsBack`, `variant`, و`finishing`.

ويحذف `manualPrice` و`paperPriceOverride` وأسبابها. حتى لو أرسلها المتصفح، لا تصل للمحرك.

### قائمة الخيارات البيضاء

بعد التنقية، يتحقق `validateCustomerOptions` من `product.options_json.fields`:

- أي مفتاح غير معلن في المنتج → `INVALID_INPUT`.
- قيمة `select` خارج الخيارات المتاحة → `INVALID_INPUT`.
- `number` أقل من `min` أو أكبر من `max` أو لا يطابق `step` → `INVALID_INPUT`.
- حقل `required` غائب/فارغ → `INVALID_INPUT`.
- اختيارات التشطيب يجب أن تكون داخل `allowedFinishing` / `requiredFinishing` للقاعدة.

مسار الإدارة فقط يتجاوز هذا التحقق لأنه يتحكم في القاعدة نفسها. الهدف: منع المتصفح من تمرير مفاتيح أو قيم تُغيّر التسعير خارج ما عرضه المنتج.

## 5. ترتيب الحساب

### أ. الورق

1. اختيار آخر سعر `effective_from <= calcDate`، ثم الأحدث `createdAt`.
2. لا يوجد سعر ساري → خطأ `MISSING_CONFIG`.
3. تحويل السعر إلى سعر الفرخ:
   - `sheet`: السعر لكل فرخ.
   - `ream`: `price / sheetsPerUnit`.
   - `kg`: `price × gsm × (width/100) × (height/100) / 1000`.
4. `amount = pricePerSheet × paperSheets`.

> `paperSheets` مطلوب عند تفعيل الورق. لا يُستنتج من الكمية تلقائياً.

### ب. الزنكات

- `per_color_per_side`: عدد = ألوان الوجه + ألوان الظهر (إن وُجد).
- `per_color`: عدد = أكبر عدد ألوان بين الوجهين.
- `fixed`: عدد ثابت.
- `none`: صفر.
- `amount = count × perPlate + setup` (إن وُجد).

### ج. الطباعة

- عدد الأفرخ = `printSheets` وإلا `paperSheets` (مع تحذير `PRINT_SHEETS_DEFAULTED`)، وإلا خطأ.
- الأساس:
  - `per_sheet` / `per_unit`: العدد × السعر.
  - `per_1000_sheets` / `per_1000_units`: (العدد ÷ 1000، حسب `thousandRounding`: `ceil` أو `exact`) × السعر.
  - `tiered_sheets` / `tiered_units`: شريحة تغطي العدد، ثم `flat` أو `rate`.
- `perColor`: يضرب أساس الوجه في عدد ألوان الوجه.
- الوجهان: يضاف `base × colorsBack × backFactor` أو `base × backFactor`.
- يضاف `setup` و`extras`، ثم يُطبق `minCharge` إن لزم.

### د. التشطيبات

- كل عملية لها: `fixed`، `perSheet`، `perUnit`، `perOperation`، شرائح، حد أدنى.
- الأفرخ تُؤخذ من `selection.sheets` أو أفرخ الطباعة؛ الوحدات من `selection.units` أو الكمية.
- `repeatMode`:
  - `variable` (الافتراضي): ثابت مرة واحدة + متغير × التكرارات.
  - `all`: (ثابت + متغير) × التكرارات.
  - `none`: التكرار لا يؤثر، مع تحذير `REPEAT_IGNORED`.
- `perOperation × repeats` يضاف بعد ذلك.
- `minCharge` يُطبق في النهاية.
- `requiredFinishing` يفرض وجود العملية، و`allowedFinishing` يمنع غير المسموح.

### هـ. الإضافات

`product.extras[]` بأساس `fixed` أو `per_unit` أو `per_sheet`. تُضاف كبنود منفصلة.

### و. الجدول

- مطابقة **دقيقة** للكمية و`variant`؛ لا تقريب لأقرب كمية.
- لا يوجد صف → `MISSING_TABLE_ENTRY` مع الكميات المتاحة.
- أكثر من صف → `CONFLICTING_RULE`.
- `priceType`: `total` أو `per_unit` (× الكمية).

### ز. الربح والتقريب

```text
total = sum(components)
if selling table: suggested = total
else: suggested = total × multiplier   // معامل > 0
suggestedBeforeRounding = suggested
afterRounding = applyRounding(policy, suggested)
finalSuggested = max(afterRounding, minPrice)   // minPrice اختياري
actualPrice = manualPrice ?? finalSuggested      // إدارة فقط
unitPrice = actualPrice / quantity
profit = actualPrice - total
marginPct = profit / actualPrice × 100
markupPct = profit / total × 100
```

- معامل أقل من 1 → تحذير `MULTIPLIER_BELOW_ONE`.
- السعر أقل من التكلفة → تحذير `BELOW_COST`.
- هامش أقل من `lowMarginPct` → تحذير `LOW_MARGIN`.
- سعر نهائي ≤ 0 → خطأ `INVALID_PRICE`.
- `manualPrice` يتطلب سبباً، ومتاح فقط لمسار الإدارة.

## 6. سياسات التقريب

| الوضع | السلوك |
| --- | --- |
| `none` | بدون تغيير |
| `up_unit` | `ceil` لأقرب وحدة عملة |
| `nearest_unit` | `ROUND_HALF_UP` لأقرب وحدة |
| `up_increment` | `ceil(value / increment) × increment` |
| `nearest_increment` | أقرب مضاعف بـ`ROUND_HALF_UP` |
| `bands` | أول شريحة `upTo` تغطي القيمة؛ آخر شريحة يمكن أن تكون مفتوحة |

الشرائح تُتحقق من التداخل والفجوات. الفجوة تحذير `TIER_GAP`؛ التداخل خطأ `CONFLICTING_RULE`.

## 7. الأخطاء والتحذيرات

### أخطاء تمنع السعر

`INVALID_INPUT`, `NON_POSITIVE_QTY`, `MISSING_CONFIG`, `INVALID_CONFIG`, `UNSUPPORTED_RULE`, `CONFLICTING_RULE`, `MISSING_TABLE_ENTRY`, `INVALID_UNIT`, `DIVISION_BY_ZERO`, `INVALID_PRICE`.

### تحذيرات لا تمنع السعر

`PRINT_SHEETS_DEFAULTED`, `REPEAT_IGNORED`, `TIER_GAP`, `MULTIPLIER_BELOW_ONE`, `MIN_PRICE_APPLIED`, `BELOW_COST`, `LOW_MARGIN`.

### ما يراه العميل

- أخطاء الإعداد (`MISSING_CONFIG`, `INVALID_CONFIG`, `UNSUPPORTED_RULE`, `CONFLICTING_RULE`, `MISSING_TABLE_ENTRY`, `INVALID_UNIT`) تُحوَّل إلى `PRICING_INCOMPLETE` ورسالة: «هذا المنتج يحتاج مراجعة سعرية قبل البيع المباشر. يمكنك طلب عرض سعر.»
- التحذيرات العامة المعروضة: `PRINT_SHEETS_DEFAULTED`, `REPEAT_IGNORED` فقط.
- لا يُعرض للعميل تفصيل التكلفة أو هامش الربح.

## 8. دورة حياة القاعدة

1. إنشاء قاعدة `draft` عبر `/admin/pricing/new`.
2. حفظ `config_json` — أي تعديل:
   - يزيد `version`،
   - يعيد الحالة إلى `draft`،
   - يمسح `published_at`.
3. `validatePricingRule` يفحص:
   - الاستراتيجية مدعومة.
   - `multiplier` مطلوب لغير `table`.
   - الجدول موجود وله شرائح عند الحاجة.
   - الورق موجود وله سعر ساري اليوم.
   - الماكينة موجودة وشرائحها سليمة.
   - سياسة التقريب موجودة وسليمة.
4. النشر ممنوع مع أي مشكلة. بعد النشر تُستخدم القاعدة فوراً في `/api/price` والسلة والطلبات.
5. إيقاف النشر يعيد المنتج إلى «عرض سعر» إن لم توجد قاعدة منشورة بديلة.
6. بيانات التسعير (ورق/ماكينات/تشطيبات/جداول/تقريب) تُدار من `/admin/pricing/data`، وكل حفظ يتطلب صلاحية admin ويُسجَّل في التدقيق. تعديل سعر ورقة يُضاف كسجل جديد بتاريخ سريان (append-only)، ولا يغيّر الأسعار السابقة بأثر رجعي.
7. تعديل بيانات تسعير مستخدمة في قاعدة منشورة لا يعيد نشر القاعدة تلقائياً؛ السعر الجديد يُستخدم في الحسابات الجديدة فوراً حسب تاريخ السريان. راجع القاعدة وأعد نشرها إذا كان التغيير جوهرياً.

## 9. الربط بالمنتج

- `products.pricing_mode = 'direct'` + `pricing_rule_id` + قاعدة `published` = تسعير فوري.
- أي شيء آخر = `quote` أو `PRICING_INCOMPLETE`:
  - `pricing_mode != direct` → `QUOTE_ONLY`.
  - لا قاعدة منشورة → `PRICING_INCOMPLETE`.
- صفحة المنتج تعرض الحاسبة فقط إذا `isProductDirectReady(product)` **و** للمنتج حقول اختيار (`options.fields`) — وإلا تعرض نموذج عرض سعر.

## 10. لقطة الطلب

عند إنشاء الطلب يُعاد الحساب ويُخزَّن:

- `options_json` — اختيارات العميل.
- `config_snapshot_json` — إعدادات المحرك.
- `public_pricing_json` — ما يراه العميل.
- `internal_pricing_json` — النتيجة الكاملة (تكلفة/هامش) للإدارة.
- `pricing_rule_id` و`pricing_rule_version`.
- `unit_price_cents` و`total_cents`.

هذا يحفظ قابلية المراجعة حتى لو تغيّرت القاعدة لاحقاً.

قبل الحفظ يعيد `lib/orders.ts` حساب كل بند، ويقارن الإجمالي بالسلة المُسعّرة. أي اختلاف يُرفض بـ`PRICE_CHANGED` ولا يُنشأ طلب بسعر قديم. إعادة الإرسال بنفس `idempotencyKey` تُرجع الطلب الأصلي بدلاً من إنشاء نسخة ثانية.

## 11. بيانات تجريبية

`npm run db:demo` يضيف:

- ورق `demo-paper` بسعر 1 (سعر تجريبي).
- ماكينة `demo-machine`.
- تشطيب `demo-cutting`.
- تقريب `demo-rounding`.
- قاعدة `demo-rule` **draft**.
- منتج `demo-product` **غير منشور**.

كلها `is_sample = 1` (أو مرتبطة ببيانات sample). **لا تُنشر ولا تُستخدم كأسعار حقيقية.**

## 12. كيف تختبر أي تعديل

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
```

- اختبار التطابق يقارن حالات: detailed، table، hybrid، bands، manual price، واستراتيجية غير مدعومة، إضافة إلى حدود الكمية، الورق حسب الوحدة/التاريخ، قيود الماكينة/التشطيب، الجدول، كل أوضاع التقريب، الحد الأدنى، وأساسات الطباعة.
- اختبار الخدمة يتحقق من: القاعدة المنشورة، تجاهل `manualPrice` من العميل، `QUOTE_ONLY`، المسودة = `PRICING_INCOMPLETE`، وقائمة الخيارات البيضاء.
- اختبار `pricing-admin` يتحقق من رفض بيانات التسعير غير الصالحة قبل الحفظ.
- `npm run test:e2e` يثبت التدفق الكامل عبر HTTP على بناء إنتاجي.

## 13. قيود معروفة

- توجد واجهة إدارة للورق/الماكينات/التشطيبات/الجداول/التقريب، لكنها نماذج منظمة وليست محرراً رسومياً.
- لا حساب تلقائي لأفرخ الورق من الكمية/المقاس؛ يجب توفيرها في اختيارات المنتج أو القاعدة.
- الجداول لا تدعم «أقرب كمية» أو نطاقات؛ تطابق دقيق فقط.
- لا ضريبة/خصم تلقائي في المحرك؛ الطلب يدعم `discount_cents` كحقل لكن لا توجد واجهة خصم.
- لا أسعار عملات متعددة؛ العملة إعداد واحد.
- `PRICING_INCOMPLETE` رسالة عامة مقصودة، لكنها تعني أن المالك يحتاج إكمال بيانات.
