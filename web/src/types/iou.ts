/** Which way the money flows, from the user's point of view. */
export type IouDirection = "owesMe" | "iOwe";

/** One monthly repayment the user has marked paid. */
export interface PaidPayment {
  /** Which payment, from 1 to the plan's `months`. */
  number: number;
  /** ISO date (YYYY-MM-DD) it was marked paid. */
  date: string;
}

/**
 * Optional monthly repayments with interest. The schedule itself is never
 * saved: it is worked out from these values and the IOU's amount.
 */
export interface InterestPlan {
  /** Annual interest rate as a percentage, e.g. 5 for 5%. */
  annualRate: number;
  /** Number of monthly repayments. */
  months: number;
  /** ISO date (YYYY-MM-DD) of the first repayment. */
  firstPaymentDate: string;
  /** Payments marked paid. Missing in data saved before payments could be marked. */
  paidPayments?: PaidPayment[];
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
  /** With a plan, true exactly when every payment is paid. */
  paid: boolean;
  /** ISO date (YYYY-MM-DD) it was marked paid. Only set while `paid` is true. */
  paidDate?: string;
  interest?: InterestPlan;
  /**
   * ISO date (YYYY-MM-DD) to be reminded on, for an IOU without a plan (a plan's
   * payments are its reminders). Shown in Home's Upcoming card and calendar files.
   */
  remindOn?: string;
  /**
   * What they'll actually pay back, when it differs from `amount` ("A different
   * amount"). Only on an IOU without a plan. This, not `amount`, is what's owed.
   */
  repayAmount?: number;
  /**
   * Local time ("HH:MM", 24-hour) for the reminder date or every payment date,
   * in the device's time zone. Missing means DEFAULT_REMIND_AT.
   */
  remindAt?: string;
  /** A longer note about the IOU, up to NOTE_MAX characters. */
  details?: string;
}

/** The reminder time when none was chosen, including on IOUs saved before times existed. */
export const DEFAULT_REMIND_AT = "09:00";

/** The longest a note (`details`) may be. */
export const NOTE_MAX = 500;

/** Everything PayBack saves. Every IOU's personId points at one of these people. */
export interface PayBackData {
  people: Person[];
  ious: Iou[];
}

/** An IOU as saved before people were records: the person was a typed name. */
export type LegacyIou = Omit<Iou, "personId"> & { person: string };
