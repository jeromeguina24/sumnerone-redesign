import { FORM_TYPES, SOLUTIONS, type CleanSubmission, type FormType, type Solution, type SubmissionContext } from "./types";

export type FieldErrors = Record<string, string>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ZIP_RE = /^\d{5}(-\d{4})?$/;
const PHONE_RE = /^[0-9+().\-\s]{7,25}$/;

/** Trim, collapse control characters and cap length. Returns "" for non-strings. */
export function clean(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  // Strip control characters except newline and tab, which are fine in messages.
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max);
}

interface FieldSpec {
  max: number;
  required?: boolean;
  label: string;
}

// Type-specific fields stored in the `details` JSON column.
const DETAIL_FIELDS: Record<FormType, Record<string, FieldSpec>> = {
  contact: {},
  service: {
    equipmentId: { max: 60, required: true, label: "Equipment ID or serial number" },
    deviceLocation: { max: 200, label: "Where the device is" },
    urgency: { max: 20, required: true, label: "How urgent it is" },
  },
  supplies: {
    equipmentId: { max: 60, required: true, label: "Equipment ID or serial number" },
    shipTo: { max: 300, label: "Ship-to address" },
  },
  meter: {
    equipmentId: { max: 60, required: true, label: "Equipment ID or serial number" },
    meterBw: { max: 12, required: true, label: "Black-and-white meter" },
    meterColor: { max: 12, label: "Color meter" },
  },
};

const URGENCY = ["down", "degraded", "question"];

// Start Here chooser problem ids → solution areas.
const STEM_SOLUTION: Record<string, Solution> = {
  print: "print", comms: "comms", mail: "mail", tech: "technology", inplant: "inplant", prod: "production", unsure: "unsure",
};

// Which common fields are required per form type.
const REQUIRED: Record<FormType, string[]> = {
  contact: ["name", "email", "organization", "zip", "message"],
  service: ["name", "email", "phone", "organization", "message"],
  supplies: ["name", "email", "organization", "message"],
  meter: ["name", "email", "organization"],
};

const LABELS: Record<string, string> = {
  name: "Your name",
  email: "Email",
  phone: "Phone",
  organization: "Organization",
  zip: "ZIP code",
  message: "Message",
};

export function validateSubmission(
  input: unknown,
): { ok: true; value: CleanSubmission } | { ok: false; errors: FieldErrors } {
  const body = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const errors: FieldErrors = {};

  const type = clean(body.type, 20) as FormType;
  if (!FORM_TYPES.includes(type)) return { ok: false, errors: { type: "Unknown form type." } };

  const common = {
    name: clean(body.name, 120),
    email: clean(body.email, 200).toLowerCase(),
    phone: clean(body.phone, 25),
    organization: clean(body.organization, 200),
    zip: clean(body.zip, 10),
    message: clean(body.message, 4000),
  };

  for (const field of REQUIRED[type]) {
    if (!common[field as keyof typeof common]) errors[field] = `${LABELS[field]} is required.`;
  }
  if (common.email && !EMAIL_RE.test(common.email)) errors.email = "Enter a valid email address.";
  if (common.zip && !ZIP_RE.test(common.zip)) errors.zip = "Enter a 5-digit ZIP code.";
  if (common.phone && !PHONE_RE.test(common.phone)) errors.phone = "Enter a valid phone number.";

  const solutionRaw = clean(body.solution, 20);
  const solution = SOLUTIONS.includes(solutionRaw as Solution) ? (solutionRaw as Solution) : null;

  const detailsIn = (body.details && typeof body.details === "object" ? body.details : {}) as Record<string, unknown>;
  const details: Record<string, string> = {};
  for (const [key, spec] of Object.entries(DETAIL_FIELDS[type])) {
    const v = clean(detailsIn[key], spec.max);
    if (spec.required && !v) errors[key] = `${spec.label} is required.`;
    if (v) details[key] = v;
  }
  if (type === "service" && details.urgency && !URGENCY.includes(details.urgency)) {
    errors.urgency = "Pick how urgent it is.";
  }
  if (type === "meter") {
    for (const key of ["meterBw", "meterColor"]) {
      if (details[key] && !/^\d{1,12}$/.test(details[key])) errors[key] = "Enter the number shown on the device.";
    }
  }

  const ctxIn = (body.context && typeof body.context === "object" ? body.context : {}) as Record<string, unknown>;
  const context: SubmissionContext = {};
  const page = clean(ctxIn.page, 80);
  const cta = clean(ctxIn.cta, 120);
  const chooserStem = clean(ctxIn.chooserStem, 20);
  const chooserAnswer = clean(ctxIn.chooserAnswer, 400);
  if (page) context.page = page;
  if (cta) context.cta = cta;
  if (chooserStem) context.chooserStem = chooserStem;
  if (chooserAnswer) context.chooserAnswer = chooserAnswer;

  if (Object.keys(errors).length) return { ok: false, errors };

  return {
    ok: true,
    value: {
      type,
      name: common.name,
      email: common.email,
      phone: common.phone || null,
      organization: common.organization,
      zip: common.zip || null,
      solution: solution ?? STEM_SOLUTION[chooserStem] ?? null,
      message: common.message || null,
      details,
      context,
    },
  };
}
