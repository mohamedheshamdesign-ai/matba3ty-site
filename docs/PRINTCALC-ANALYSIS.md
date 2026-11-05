# PrintCalc Reference Analysis

## Source
- File: `reference/Print-Calc.html`
- Version: v1.0.0 (embedded `ENGINE_VERSION` constant)
- Architecture: Standalone JavaScript pricing engine using `decimal.js` for arbitrary-precision financial calculations
- License: MIT-licensed decimal.js library embedded within the application

## Screens and Workflows

### Home Dashboard
- Overview of products, papers, machines, finishing operations, tables, quotes
- KPI counts for each entity category
- Navigation sidebar with entity-specific pages

### Products Management
- List/manage printing products
- Each product has a pricing strategy: `detailed`, `table`, or `hybrid`
- Products can have components: paper, plates, printing, finishing
- Products can have extras (fixed/per-unit/per-sheet costs)
- Products have multiplier (profit margin), minPrice, roundingPolicyId
- Products can be active/inactive
- Products can reference pricing rules (config_json)

### Papers (Materials)
- Paper types with specifications:
  - `unit`: sheet / ream / kg
  - `gsm`: grammage (grams per square meter)
  - `widthCm`, `heightCm`: dimensions
  - `sheetsPerUnit`: number of sheets in a ream
- Paper prices have `effectiveFrom` dates (time-series pricing)
- Per-unit pricing calculation based on weight: `kg = gsm × width × height / 100000`
- Price per sheet = `centralPrice / sheetsPerUnit` (for ream) or direct (for sheet)

### Machines
- Machine types with printing and plate rules:
  - `plateRule`: mode (`per_color_per_side`/`per_color`/`fixed`/`none`), `perPlate` unit price, `setup` fee, `fixedCount`
  - `printRule`: basis (`per_sheet`/`per_1000_sheets`/`per_unit`/`per_1000_units`/`tiered_sheets`/`tiered_units`), `rate`, `thousandRounding`, `tierPriceType` (`flat`/`rate`), `tiers`, `perColor`, `backFactor`, `setup`, `extras`, `minCharge`
- Plate cost calculation:
  - Fixed mode: `fixedCount × perPlate + setup`
  - Per-color-per-side: `(colorsFront + colorsBack) × perPlate` (if sides=2)
  - Per-color: `max(colorsFront, colorsBack) × perPlate` (if sides=2)
  - Otherwise: `colorsFront × perPlate`
- Print cost calculation:
  - Basis `per_sheet`: `printSheets × rate`
  - Basis `per_1000_sheets`: `blocks × rate` where blocks = ceil/exact division of count by 1000
  - Basis `per_unit`: `units × rate`
  - Basis `per_1000_units`: similar to per_1000_sheets
  - Basis `tiered_sheets`/`tiered_units`: tiered pricing based on quantity ranges
  - Color multiplication: `base × colorsFront` (face), `base × colorsBack × backFactor` (back if sides=2)

### Finishing Operations
- Each finishing operation has:
  - `fixed`: flat fee per request
  - `perSheet`: cost per sheet
  - `perUnit`: cost per unit
  - `perOperation`: cost per machine run
  - `repeatMode`: `variable`/`all`/`none` (whether repeat count affects cost)
  - `tierBasis`: `sheets` or `units` (what the tiers apply to)
  - `tierPriceType`: `flat` (fixed amount per tier) or `rate` (amount per unit × tier value)
  - `tiers`: array of `{from, to, value}` ranges
  - Minimum charge (`minCharge`)
- Repeat cost calculation:
  - `repeatMode === "none"`: repeat count ignored, cost = fixed + variable
  - `repeatMode === "all"`: `(fixed + variable) × repeats`
  - `repeatMode === "variable"`: `fixed + variable × repeats`
- Per-operation cost: `perOperation × repeats`

### Size and Quantity Calculations
- Quantity input: positive integer (`quantity`)
- Paper sheets: number of sheets (afrakh)
- Print sheets: calculated from paper sheets or explicitly entered
- Sides: 1 or 2 (required if plates/printing configured)
- Colors front/back: 1-12 per side

### Finishing Operations (detailed)
- Each operation specifies cost basis:
  - `fixed`: fixed amount per request
  - `perSheet`: per sheet of paper
  - `perUnit`: per unit of product
  - `perOperation`: per machine run
- Tiers support quantity-based pricing:
  - `tierBasis`: determines whether tiers apply to sheets or units
  - `tierPriceType`: `flat` = fixed amount for the tier, `rate` = unit value × quantity in tier

### Waste and Setup Costs
- Setup costs appear in:
  - Plate component: `r.setup`
  - Print component: `r.setup`
  - Finishing operation: `op.fixed`
- These are one-time fees added to the total cost

### Cost Calculations

#### 1. Paper Cost
```
perSheet = centralPaperPrice / sheetsPerUnit   (for ream unit)
         = centralPaperPrice                (for sheet unit)
         
kgPerSheet = gsm × widthCm × heightCm / 100000

paperCostPerSheet = perSheet × kgPerSheet   (for kg unit)

totalPaperCost = paperCostPerSheet × numberOfSheets
```

#### 2. Plate Cost
```
plateCount = determined by plateRule.mode and colors/sides
perPlateCost = plateCount × perPlate + setup (if setup > 0)
```

#### 3. Print Cost
```
baseCost = determined by printRule.basis and rate/tiers
frontCost = baseCost × colorsFront (if perColor)
backCost = baseCost × colorsBack × backFactor (if sides=2 and perColor)
printCost = frontCost + backCost + setup (if setup > 0) + extras
```

#### 4. Finishing Cost
```
variableCost = perSheet × sheets + perUnit × units + 
               tiered cost (if tiers configured)
fixedCost = fixed (if configured)
repeatAdjustedCost = depends on repeatMode:
  - none: fixed + variable
  - all: (fixed + variable) × repeats
  - variable: fixed + variable × repeats
perOperationCost = perOperation × repeats
totalFinishingCost = adjustedVariable + perOperationCost + minCharge (if applicable)
```

#### 5. Total Production Cost
```
totalCost = paperCost + plateCost + printCost + finishingCost + extras
```

#### 6. Selling Price (with multiplier)
```
suggestedBeforeRounding = totalCost × multiplier
suggestedAfterRounding = apply rounding policy to suggestedBeforeRounding
finalSuggested = max(suggestedAfterRounding, minPrice) (if minPrice configured)
actualPrice = manualPrice if provided, else suggestedAfterRounding

profit = actualPrice - totalCost
marginPct = profit / actualPrice × 100
markupPct = profit / totalCost × 100  (if totalCost > 0)
```

### Export and Quotation Features
- Export functionality: transfers data including products, papers, machines, finishing ops, tables, rounding, quotes, audit
- Transfer format: `matba3ty-transfer` version 1 with engine version
- Quotes: tracked separately via `quote_requests` table with status lifecycle
- Each quote has access token, customer info, product reference, quoted amount

### Configurable Tables and Imported Spreadsheets
- Price tables with entries keyed by quantity and optional variant
- Table entries: `{qty, variant, price}` where qty is the exact quantity match
- Value types: `selling` (price = selling price, no multiplier applied) or `cost` (price = cost, multiplier applied)
- Rounding policies with modes: `none`, `up_unit`, `nearest_unit`, `up_increment`, `nearest_increment`, `bands`
- Tiers for quantity-based pricing with `from`, `to`, `value` per tier

## Actual Formulas and Dependencies (Extracted from Source)

### 1. Paper Weight Calculation (kg per sheet)
```
kg = gsm × (width_cm / 100) × (height_cm / 100) / 1000
   = gsm × width_cm × height_cm / 100000
```
*Source: lines 5819-5826 in Print-Calc.html, function paperComponent*

### 2. Paper Price Per Sheet
- For `unit === "sheet"`: `perSheet = paperPrice`
- For `unit === "ream"`: `perSheet = paperPrice / sheetsPerUnit`
- For `unit === "kg"`: `perSheet = paperPrice × kgPerSheet`

*Source: lines 5812-5827 in Print-Calc.html*

### 3. Plate Cost Calculation
```
if plateRule.mode === "fixed":
  count = fixedCount
  amount = count × perPlate + setup (if setup > 0)

if plateRule.mode === "per_color_per_side":
  count = sides === 2 ? colorsFront + colorsBack : colorsFront
  amount = count × perPlate + setup (if setup > 0)

if plateRule.mode === "per_color":
  count = sides === 2 ? max(colorsFront, colorsBack) : colorsFront
  amount = count × perPlate + setup (if setup > 0)

if plateRule.mode === "none":
  amount = 0
```

*Source: lines 5840-5861 in Print-Calc.html, function plateComponent*

### 4. Print Cost Calculation
```
if printRule.basis startsWith("tiered"):
  tier = findTier(printRule.tiers, quantity)
  if tierPriceType === "flat": base = tier.value
  if tierPriceType === "rate": base = quantity × tier.value

if printRule.basis does NOT startWith("tiered"):
  rate = printRule.rate
  if basis startsWith("per_1000"):
    blocks = quantity / 1000 (with thousandRounding: ceil or exact)
    base = blocks × rate
  else: base = quantity × rate

if printRule.perColor: front = base × colorsFront
if sides === 2:
  if printRule.perColor and not colorsBack: error
  backFactor = printRule.backFactor
  back = (perColor ? base × colorsBack : base) × backFactor

printCost = front + back + setup (if setup > 0) + extras
minCharge applied if printCost < minCharge
```

*Source: lines 5874-5921 in Print-Calc.html, function printComponent*

### 5. Finishing Cost Calculation
```
reps = repeats (or 1 if not specified)
fixed = op.fixed (or 0)
perSheet = op.perSheet (or null)
perUnit = op.perUnit (or null)
perOperation = op.perOperation (or null)
hasTiers = op.tiers.length > 0

variable = 0
if perSheet !== null:
  sheets = input.sheets || printSheets
  variable += sheets × perSheet

if perUnit !== null:
  units = input.units || quantity
  variable += units × perUnit

if hasTiers:
  basis = op.tierBasis === "sheets" ? sheets : op.tierBasis === "units" ? units : null
  tier = findTier(op.tiers, basis)
  if tierPriceType === "flat": variable += tier.value
  if tierPriceType === "rate": variable += basis × tier.value

fx = fixed (or 0)
if reps > 1:
  repeatMode = op.repeatMode (or "variable")
  if repeatMode === "none": amount = fx + variable (with warning)
  if repeatMode === "all": amount = (fx + variable) × reps
  if repeatMode === "variable": amount = fx + variable × reps
else: amount = fx + variable

if perOperation !== null: amount += perOperation × reps

if minCharge > 0 and amount < minCharge: amount = minCharge
```

*Source: lines 5924-5971 in Print-Calc.html, function finishingComponent*

### 6. Full Calculation Flow (finalize function)
```
total = sum of all component amounts (paper + plates + printing + finishing + extras + table)

if strategy === "table" and table.valueType === "selling":
  costKnown = false
  suggested = total  (no multiplier applied)
  multiplierText = "سعر الجدول سعر بيع؛ لا يُطبق معامل"

else (default detailed/hybrid):
  costKnown = true
  productionCost = total
  
  multiplier = product.multiplier (must exist and > 0)
  suggestedBeforeRounding = total × multiplier
  
  rounding = apply rounding policy to suggestedBeforeRounding
  suggestedAfterRounding = rounded value
  
  finalSuggested = suggestedAfterRounding
  if minPrice configured and finalSuggested < minPrice:
    finalSuggested = minPrice
    warn "MIN_PRICE_APPLIED"
  
  if manualPrice provided by customer:
    actualPrice = manualPrice (requires manualReason)
  else: actualPrice = finalSuggested
  
  if actualPrice ≤ 0: error INVALID_PRICE
  
  profit = actualPrice - totalCost
  marginPct = profit / actualPrice × 100 (4 decimal places)
  markupPct = profit / totalCost × 100 (4 decimal places, if totalCost > 0)
  
  if profit < 0: warn BELOW_COST
  if marginPct < lowMarginPct (from settings): warn LOW_MARGIN
```

*Source: lines 6129-6190 in Print-Calc.html, function finalize*

### 7. Rounding Applied
```
roundTo(value, increment, dir):
  q = value / increment
  if dir === "up": result = ceil(q) × increment
  if dir === "nearest": result = round(q) × increment  (toDecimalPlaces 0 with ROUND_HALF_UP)

applyRounding modes:
  none: no change
  up_unit: ceil to nearest unit
  nearest_unit: round to nearest unit (HALF_UP)
  up_increment / nearest_increment: round to nearest multiple of increment
  bands: find applicable band with upTo limit, increment, and direction
```

*Source: lines 5998-6035 in Print-Calc.html*

### 8. Tier Lookup
```
findTier(tiers, quantity):
  filter tiers where quantity >= from AND (to is null OR quantity <= to)
  return first matching tier
```

*Source: lines 5772-5783 in Print-Calc.html, function findTier*

### 9. Effective Paper Price
```
effectivePaperPrice(paper, onDate):
  filter paper.prices where effectiveFrom <= onDate
  sort by effectiveFrom descending, then createdAt descending
  return first (most recent) entry
```

*Source: lines 5787-5791 in Print-Calc.html, function effectivePaperPrice*

### 10. Weight-Based Paper Pricing (kg unit)
```
kgPerSheet = gsm × width_cm × height_cm / 100000
perSheet = paperPrice × kgPerSheet
```

*Source: lines 5818-5826 in Print-Calc.html*

## Worked Examples

### Example 1: Simple Product Calculation
**Product**: Business cards, strategy = `detailed`
**Inputs**:
- quantity = 500
- paper: unit = "sheet", price = 200 EGP per sheet (central price)
- paperSheets = 1 (one sheet per business card set)
- no plates, no printing, no finishing
- multiplier = 1.5 (50% profit margin)
- no rounding (mode = "none")

**Calculation**:
```
paperCost = 200 × 1 = 200 EGP
totalCost = 200 EGP
suggestedBeforeRounding = 200 × 1.5 = 300 EGP
suggestedAfterRounding = 300 EGP (no rounding)
finalSuggested = 300 EGP
actualPrice = 300 EGP
profit = 300 - 200 = 100 EGP
marginPct = 100/300 × 100 = 33.3333%
markupPct = 100/200 × 100 = 50%
```

### Example 2: Product with Paper (kg unit) and Plates
**Product**: Flyers, strategy = `detailed`
**Inputs**:
- quantity = 1000
- paper: unit = "kg", gsm = 200, widthCm = 60, heightCm = 30, price = 500 EGP per kg
- printSheets = 2000 (explicitly entered)
- machine: plateRule.mode = "per_color_per_side", perPlate = 5, setup = 20
  - colorsFront = 2, colorsBack = 2, sides = 2
- no finishing, no extras
- multiplier = 1.3

**Calculation**:
```
kgPerSheet = 200 × 60 × 30 / 100000 = 36000 / 100000 = 0.36 kg
paperCost = 500 × 0.36 = 180 EGP

plateCount = colorsFront + colorsBack = 2 + 2 = 4 (per_color_per_side, sides=2)
plateCost = 4 × 5 + 2 = 22 EGP

printRate = need to determine from machine printRule (assume rate = 10 EGP per sheet)
printBase = 2000 × 10 = 20000 EGP
front = 20000 × 2 = 40000 EGP (colorsFront)
back = 20000 × 2 × backFactor (assume backFactor = 1) = 20000 EGP
printCost = 40000 + 20000 + 22 (plate setup already added) = 60022 EGP

totalCost = 180 + 22 + 60022 = 60224 EGP
suggestedBeforeRounding = 60224 × 1.3 = 78291.2 EGP
finalSuggested = 78291.2 EGP
actualPrice = 78291.2 EGP
profit = 78291.2 - 60224 = 18067.2 EGP
marginPct = 18067.2/78291.2 × 100 = 23.08%
```

### Example 3: Product with Tiered Printing
**Product**: Large format prints, strategy = `detailed`
**Inputs**:
- quantity = 500
- paper: unit = "sheet", price = 100 EGP per sheet, paperSheets = 5
- machine: printRule.basis = "tiered_sheets", tierPriceType = "rate"
  - tiers: [{from: 100, to: 500, value: 8}, {from: 501, to: 1000, value: 7}, {from: 1001, to: null, value: 5}]
  - rate = null (handled by tiers)
- colorsFront = 1, sides = 1, no plates
- finishing: one operation with perSheet = 5, repeats = 2, repeatMode = "variable"
- multiplier = 1.4

**Calculation**:
```
paperCost = 100 × 5 = 500 EGP

tier = findTier([{from:100,to:500,value:8},…], 500) = {from:100,to:500,value:8}
printBase = 500 × 8 = 4000 EGP (tiered rate: quantity × tier.value)

finishing:
  perSheet = 5, sheets = 5, reps = 2, repeatMode = "variable"
  variable = 5 × 5 = 25 EGP
  fx = 0 (no fixed)
  repeatMode = "variable": amount = 0 + 25 × 2 = 50 EGP
  (perOperation not configured)

totalCost = 500 + 4000 + 50 = 4550 EGP
suggestedBeforeRounding = 4550 × 1.4 = 6370 EGP
finalSuggested = 6370 EGP
actualPrice = 6370 EGP
profit = 6370 - 4550 = 1820 EGP
marginPct = 1820/6370 × 100 = 28.5714%
```

### Example 4: Table Strategy Product
**Product**: Catalog product, strategy = `table`
**Inputs**:
- quantity = 100
- price table with entry: {qty: 100, variant: "", price: 2500}
- table.valueType = "selling"
- multiplier not applied (special handling)

**Calculation**:
```
table lookup finds entry for qty=100
price = 2500 EGP
table priceType = "selling" → amount = price (not price × qty)
totalCost = 2500 EGP (this is the selling price, not cost)
costKnown = false
suggested = 2500 EGP (from table, no multiplier)
multiplierText = "سعر الجدول سعر بيع؛ لا يُطبق معامل"
```

*Source: lines 769-841 in Print-Calc.html, function tableComponent*

### Example 5: Rounding Application
**Scenario**: suggestedBeforeRounding = 333.3333 EGP, rounding policy mode = "up_increment", increment = 5

**Calculation**:
```
q = 333.3333 / 5 = 66.66666
dir = "up" (for up_increment)
result = ceil(66.66666) × 5 = 67 × 5 = 335 EGP

text: "لأعلى مضاعف 5"
```

*Source: lines 853-858 in engine.ts, function roundTo*

### Example 6: Band Rounding
**Scenario**: suggested = 427 EGP, bands = [{upTo: 500, increment: 10, direction: "nearest"}]

**Calculation**:
```
find band where upTo >= value: band {upTo: 500, increment: 10, direction: "nearest"}
value.lte(upTo) → 427 lte 500 → true → this band applies
roundTo(427, 10, "nearest") = round(427/10) × 10 = round(42.7) × 10 = 43 × 10 = 430 EGP

text: "حتى 500 ← أقرب مضاعف 10"
```

*Source: lines 898-954 in engine.ts, function applyRounding*

## Summary of Dependencies

| Component | Depends On | Key Formula |
|-----------|-----------|-------------|
| Paper per-sheet price | Paper central price, sheetsPerUnit, unit type | `price / sheetsPerUnit` (ream) or `price` (sheet) |
| Paper weight | gsm, width_cm, height_cm | `gsm × width × height / 100000` kg |
| Plate count | plateRule.mode, colors, sides | Varies by mode (fixed/count/side) |
| Plate cost | plateCount, perPlate, setup | `count × perPlate + setup` |
| Print base | printRule.basis, rate/tiers, quantity, colors | Varies by basis type |
| Print cost | front, back, setup, extras | `front + back + setup + extras` |
| Finishing variable | perSheet/perUnit, sheets/units, tiers | `perSheet×sheets + perUnit×units + tier adjustments` |
| Finishing repeat | repeatMode, reps, variable, fixed, perOperation | Varies: none/all/variable |
| Total cost | paper + plates + printing + finishing + extras | Sum of all components |
| Selling price | totalCost × multiplier | `totalCost × multiplier` |
| Rounding | suggestedBeforeRounding, policy mode/increment/bands | Varies by mode |
| Final price | suggestedAfterRounding, minPrice | `max(suggestedAfterRounding, minPrice)` |
| Profit | actualPrice - totalCost | `actualPrice - totalCost` |
| Margin % | profit / actualPrice × 100 | `profit ÷ actualPrice × 100` |
| Markup % | profit / totalCost × 100 | `profit ÷ totalCost × 100` |

All calculations use `Decimal` arithmetic for precise financial computation, avoiding JavaScript floating-point issues.