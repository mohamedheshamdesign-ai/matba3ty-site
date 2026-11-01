export type Numeric = string | number;
export type PricingStrategy = "detailed" | "table" | "hybrid";

export interface Tier {
  from: Numeric;
  to?: Numeric | null;
  value: Numeric;
}

export interface PaperPrice {
  price: Numeric;
  effectiveFrom: string;
  createdAt?: string;
}

export interface Paper {
  id: string;
  name: string;
  type?: string | null;
  gsm?: Numeric | null;
  widthCm?: Numeric | null;
  heightCm?: Numeric | null;
  unit: "sheet" | "ream" | "kg" | "";
  sheetsPerUnit?: Numeric | null;
  supplier?: string | null;
  active?: boolean;
  isSample?: boolean;
  prices?: PaperPrice[];
}

export interface PlateRule {
  mode: "per_color_per_side" | "per_color" | "fixed" | "none";
  perPlate?: Numeric;
  setup?: Numeric;
  fixedCount?: Numeric;
}

export interface PrintRule {
  basis:
    | "per_sheet"
    | "per_1000_sheets"
    | "per_unit"
    | "per_1000_units"
    | "tiered_sheets"
    | "tiered_units";
  rate?: Numeric;
  thousandRounding?: "ceil" | "exact";
  tierPriceType?: "flat" | "rate";
  tiers?: Tier[];
  perColor?: boolean;
  backFactor?: Numeric;
  setup?: Numeric;
  extras?: { name?: string; amount: Numeric }[];
  minCharge?: Numeric;
}

export interface Machine {
  id: string;
  name: string;
  method?: string | null;
  active?: boolean;
  isSample?: boolean;
  plateRule?: PlateRule | null;
  printRule?: PrintRule | null;
}

export interface FinishingOp {
  id: string;
  name: string;
  method?: string | null;
  fixed?: Numeric | null;
  perSheet?: Numeric | null;
  perUnit?: Numeric | null;
  perOperation?: Numeric | null;
  minCharge?: Numeric | null;
  repeatMode?: "variable" | "all" | "none";
  tierBasis?: "sheets" | "units" | null;
  tierPriceType?: "flat" | "rate" | null;
  tiers?: Tier[];
  active?: boolean;
  isSample?: boolean;
}

export interface PriceTable {
  id: string;
  name: string;
  priceType: "total" | "per_unit";
  valueType: "selling" | "cost";
  entries: { qty: Numeric; variant?: string | null; price: Numeric }[];
  active?: boolean;
  isSample?: boolean;
}

export interface RoundingBand {
  upTo?: Numeric | null;
  increment: Numeric;
  direction?: "up" | "nearest";
}

export interface RoundingPolicy {
  id: string;
  name: string;
  mode:
    | "none"
    | "up_unit"
    | "nearest_unit"
    | "up_increment"
    | "nearest_increment"
    | "bands";
  increment?: Numeric | null;
  bands?: RoundingBand[];
  active?: boolean;
  isSample?: boolean;
}

export interface ProductExtra {
  name?: string;
  basis: "fixed" | "per_unit" | "per_sheet";
  amount: Numeric;
}

export interface PricingProduct {
  id: string;
  name: string;
  strategy: PricingStrategy;
  unitLabel?: string;
  active?: boolean;
  components?: {
    paper?: boolean;
    plates?: boolean;
    printing?: boolean;
    finishing?: boolean;
  };
  allowedMachines?: string[];
  allowedFinishing?: string[];
  requiredFinishing?: string[];
  extras?: ProductExtra[];
  multiplier?: Numeric;
  minPrice?: Numeric | null;
  roundingPolicyId?: string | null;
  tableId?: string | null;
}

export interface FinishingSelection {
  opId: string;
  repeats?: Numeric | null;
  sheets?: Numeric | null;
  units?: Numeric | null;
}

export interface PricingInput {
  quantity: Numeric;
  paperId?: string | null;
  paperSheets?: Numeric | null;
  printSheets?: Numeric | null;
  machineId?: string | null;
  sides?: Numeric | null;
  colorsFront?: Numeric | null;
  colorsBack?: Numeric | null;
  variant?: string | null;
  finishing?: FinishingSelection[];
  paperPriceOverride?: Numeric | null;
  paperOverrideReason?: string | null;
  manualPrice?: Numeric | null;
  manualReason?: string | null;
}

export interface EngineSettings {
  currency: string;
  lowMarginPct?: Numeric;
}

export interface EngineConfig {
  calcDate: string;
  settings: EngineSettings;
  product: PricingProduct;
  paper?: Paper | null;
  machine?: Machine | null;
  finishingOps?: Record<string, FinishingOp>;
  table?: PriceTable | null;
  rounding?: RoundingPolicy | null;
}

export interface PricingError {
  code: string;
  message: string;
  field?: string | null;
}

export interface PricingWarning {
  code: string;
  message: string;
}

export interface PricingComponent {
  key: string;
  label: string;
  amount: string;
  explain: string[];
}

export interface PricingResult {
  engineVersion: string;
  ok: boolean;
  errors: PricingError[];
  warnings: PricingWarning[];
  components: PricingComponent[];
  strategy: string | null;
  costKnown?: boolean;
  productionCost?: string;
  multiplierText?: string;
  multiplier?: string;
  suggestedBeforeRounding?: string;
  roundingText?: string;
  suggestedAfterRounding?: string;
  finalSuggested?: string;
  minPriceApplied?: boolean;
  manualPrice?: string;
  actualPrice?: string;
  unitPrice?: string;
  profit?: string;
  marginPct?: string;
  markupPct?: string | null;
}

export interface PricingRuleConfig {
  product: Partial<PricingProduct>;
  paperId?: string | null;
  machineId?: string | null;
  tableId?: string | null;
  roundingPolicyId?: string | null;
  notes?: string;
}

export interface PublicPriceResult {
  ok: boolean;
  errors: { code: string; message: string }[];
  price?: string;
  unitPrice?: string;
  quantity: number;
  currency: string;
  pricingRuleVersion?: number;
  warnings: { code: string; message: string }[];
  calculatedAt: string;
}
