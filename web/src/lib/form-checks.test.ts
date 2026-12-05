import { describe, expect, it } from "vitest";
import { amountProblem, previewMissing, previewPrompt } from "./repayments";

describe("amount checks (shown while typing or on leaving the field)", () => {
  it("flag empty, 0 and negative amounts, and accept anything above 0", () => {
    expect(amountProblem("", "amount")).toBe("Enter an amount, like 12.50.");
    expect(amountProblem("0", "amount")).toBe("The amount must be more than 0.");
    expect(amountProblem("-5", "amount")).toBe("The amount must be more than 0.");
    expect(amountProblem("abc", "amount")).toBe("Enter an amount, like 12.50.");
    expect(amountProblem("12,50", "amount")).toBeUndefined();
    expect(amountProblem("0.01", "amount")).toBeUndefined();
  });

  it("word the repayment amount's problems for 'They'll pay back'", () => {
    expect(amountProblem(" ", "repay")).toBe("Enter what will be paid back, like 120.");
    expect(amountProblem("0", "repay")).toBe("What's paid back must be more than 0.");
    expect(amountProblem("120", "repay")).toBeUndefined();
  });
});

describe("the instalment preview's prompt", () => {
  const ok = { amount: "100", rate: "0", months: "12", firstPayment: "2026-12-01" };

  it("names exactly what's missing", () => {
    expect(previewMissing({ ...ok, amount: "", months: "" })).toEqual(["an amount", "number of months"]);
    expect(previewPrompt(previewMissing({ ...ok, amount: "", months: "" }))).toBe("Enter an amount and number of months to see the repayments.");
    expect(previewPrompt(previewMissing({ amount: "", rate: "", months: "", firstPayment: "" }))).toBe(
      "Enter an amount, an interest rate, number of months and a first payment date to see the repayments.",
    );
    expect(previewPrompt(["an interest rate"])).toBe("Enter an interest rate to see the repayments.");
  });

  it("treats an amount of 0 or a months value out of range as missing, and 0% as given", () => {
    expect(previewMissing({ ...ok, amount: "0", months: "400" })).toEqual(["an amount", "number of months"]);
    expect(previewMissing(ok)).toEqual([]);
  });
});
