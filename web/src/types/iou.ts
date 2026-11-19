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

/** Someone the user lends to or borrows from. Stored on this device only. */
export interface Person {
  id: string;
  /** Unique ignoring case and extra spaces: "Sam Lee" and " sam  lee" are one person. */
  name: string;
  nickname?: string;
  phone?: string;
  email?: string;
  note?: string;
}

/** The parts of a person the profile form edits. */
export type PersonProfile = Omit<Person, "id">;

/** One IOU between the user and another person. Stored on this device only. */
export interface Iou {
  id: string;
  /** The Person this IOU is with. */
  personId: string;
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

/** Everything PayBack saves. Every IOU's personId points at one of these people. */
export interface PayBackData {
  people: Person[];
  ious: Iou[];
}

/** An IOU as saved before people were records: the person was a typed name. */
export type LegacyIou = Omit<Iou, "personId"> & { person: string };
