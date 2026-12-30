import { isDate, isMonth } from "./dates";
import type { Field } from "./resources";

type Value = string | number | null;
const EMPTY_STRING_TYPES = new Set(["text", "textarea", "select", "url", "time"]);

/** Validates one submitted field. Throws a message that is safe to show. */
export function parseField(field: Field, raw: unknown): Value {
  const text = typeof raw === "string" ? raw.trim() : "";
  const fail = (why: string): never => {
    throw new Error(`${field.label}: ${why}`);
  };
  if (!text) {
    if (field.required) fail("is required");
    return EMPTY_STRING_TYPES.has(field.type) ? "" : null;
  }
  if (text.length > (field.type === "textarea" ? 10_000 : 500)) fail("is too long");

  switch (field.type) {
    case "date":
      return isDate(text) ? text : fail("is not a valid date");
    case "month":
      return isMonth(text) ? text : fail("is not a valid month");
    case "time":
      return /^([01]\d|2[0-3]):[0-5]\d$/.test(text) ? text : fail("is not a valid time");
    case "select":
      return field.options?.includes(text) ? text : fail("is not one of the choices");
    case "url":
      return /^https?:\/\/\S+$/i.test(text) ? text : fail("must start with http:// or https://");
    case "int":
    case "decimal":
    case "money": {
      const n = Number(text);
      const min = field.min ?? 0;
      const max = field.max ?? 1_000_000_000;
      if (!Number.isFinite(n) || n < min || n > max) fail(`must be between ${min} and ${max}`);
      if (field.type === "int") return Number.isInteger(n) ? n : fail("must be a whole number");
      return field.type === "money" ? Math.round(n * 100) : text;
    }
    default:
      return text;
  }
}
