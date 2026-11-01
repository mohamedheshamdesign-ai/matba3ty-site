import { safeJson } from "@/lib/validation";

export type ConfigField = {
  key: string;
  label: string;
  type: "select" | "number";
  required?: boolean;
  min?: number;
  max?: number;
  step?: number;
  help?: string;
  options?: { value: string; label: string }[];
};

export type ProductOptions = {
  specs: string[];
  note: string;
  fields: ConfigField[];
};

const ALLOWED_KEYS = new Set([
  "paperId",
  "paperSheets",
  "printSheets",
  "machineId",
  "sides",
  "colorsFront",
  "colorsBack",
  "variant",
]);

function parseFields(value: unknown): ConfigField[] {
  if (!Array.isArray(value)) return [];
  const fields: ConfigField[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const field = raw as Record<string, unknown>;
    const key = typeof field.key === "string" ? field.key : "";
    if (!ALLOWED_KEYS.has(key)) continue;
    const type = field.type === "number" ? "number" : "select";
    const options =
      type === "select" && Array.isArray(field.options)
        ? field.options
            .map((option) => {
              if (!option || typeof option !== "object") return null;
              const item = option as Record<string, unknown>;
              if (typeof item.value !== "string") return null;
              return {
                value: item.value,
                label:
                  typeof item.label === "string" && item.label.trim()
                    ? item.label
                    : item.value,
              };
            })
            .filter(Boolean)
        : undefined;
    if (type === "select" && (!options || options.length === 0)) continue;
    fields.push({
      key,
      label:
        typeof field.label === "string" && field.label.trim()
          ? field.label
          : key,
      type,
      required: field.required === true,
      min: typeof field.min === "number" ? field.min : undefined,
      max: typeof field.max === "number" ? field.max : undefined,
      step: typeof field.step === "number" ? field.step : undefined,
      help: typeof field.help === "string" ? field.help : undefined,
      options: options as ConfigField["options"],
    });
    if (fields.length >= 12) break;
  }
  return fields;
}

export function parseProductOptions(json: string | null | undefined): ProductOptions {
  const parsed = safeJson<Record<string, unknown>>(json, {});
  const specs = Array.isArray(parsed.specs)
    ? parsed.specs.filter((item): item is string => typeof item === "string")
    : [];
  return {
    specs: specs.slice(0, 12),
    note: typeof parsed.note === "string" ? parsed.note : "",
    fields: parseFields(parsed.fields),
  };
}
