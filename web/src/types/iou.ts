/** Which way the money flows, from the user's point of view. */
export type IouDirection = "owesMe" | "iOwe";

/** Optional repayment schedule with interest. */
export interface InterestPlan {
  /** Annual interest rate as a percentage, e.g. 5 for 5%. */
  annualRate: number;
  /** Number of monthly repayments. */
  months: number;
  /** ISO date (YYYY-MM-DD) of the first repayment. */
  firstPaymentDate: string;
}

/** One IOU between the user and another person. Stored on this device only. */
export interface Iou {
  id: string;
  /** The other person's name. */
  person: string;
  /** Amount in the user's currency, e.g. 25.5. */
  amount: number;
  note: string;
  /** ISO date (YYYY-MM-DD) the IOU was created. */
  date: string;
  direction: IouDirection;
  paid: boolean;
  /** ISO date (YYYY-MM-DD) it was marked paid. Only set while `paid` is true. */
  paidDate?: string;
  interest?: InterestPlan;
}
