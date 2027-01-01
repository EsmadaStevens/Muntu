// Every sentence the household screens show lives here, so one test can read all of it.
// Plain English, short sentences, kwacha as K1,300.00. Nothing here says a figure is guaranteed,
// compliant, legal, approved or correct, and nothing says Muntu files with or is approved by
// NAPSA, NHIMA, ZRA, the Workers' Compensation Fund or the Ministry of Labour.
import { lusakaClock } from './clock';
import { MONTH_NAMES, formatDate, formatMonth } from './dates';
import { formatKwacha, type KwachaError } from './kwacha';

const money = (ngwee: number) => formatKwacha(ngwee);

/** "3 months marked as fully paid and 2 schemes in other months", or either part alone. */
function paidPhrase(fullMonths: number, otherSchemes: number): string {
  const months = `${fullMonths} ${fullMonths === 1 ? 'month' : 'months'} marked as fully paid`;
  const schemes = `${otherSchemes} ${otherSchemes === 1 ? 'scheme' : 'schemes'}`;
  if (fullMonths > 0 && otherSchemes > 0) return `${months} and ${schemes} in other months`;
  if (fullMonths > 0) return months;
  return `${schemes} marked as paid`;
}

export const copy = {
  appName: 'Muntu',

  gate: {
    checking: 'Checking your sign-in...',
    signedOutHeading: 'Sign in to Muntu',
    tagline: 'Employ your worker legally and fairly. Sign in to start.',
  },

  /** The page a signed-out visitor sees first. */
  landing: {
    eyebrow: 'For households in Lusaka',
    heading: 'Employ your worker legally and fairly.',
    lead: "Muntu works out your worker's pay, NAPSA, NHIMA and Workers' Compensation from dated, sourced rates, makes the payslip, and shows you the law behind every figure.",
    signInLink: 'Sign in',
    featuresHeading: 'What Muntu does',
    features: [
      { title: 'Payslips in minutes', text: "Enter the month's pay. Muntu adds holiday pay, takes advances on the terms agreed, and makes a payslip you can print or send by WhatsApp." },
      { title: 'See what may be unpaid', text: "Estimate NAPSA, NHIMA and Workers' Compensation contributions month by month, from the day your worker started." },
      { title: 'The law, word for word', text: "Read the Employment Code and the domestic workers' order as written, linked from every rule Muntu uses." },
      { title: 'Private by design', text: 'No NRC, phone or bank numbers. Payslip links expire and can be turned off at any time.' },
    ],
    stepsHeading: 'How it works',
    steps: ['Add your worker and their pay.', "Run the month's pay and check the figures.", 'Print the payslip or share it by WhatsApp.'],
    footer: "Muntu's summaries are not legal advice. Each payslip shows the rates it used.",
  },

  signIn: {
    signInHeading: 'Sign in',
    signUpHeading: 'Create an account',
    email: 'Email',
    password: 'Password',
    signInButton: 'Sign in',
    signUpButton: 'Create account',
    switchToSignUp: 'Create an account',
    switchToSignIn: 'I already have an account',
    working: 'One moment...',
  },

  setup: {
    heading: 'Set up your household',
    body: 'Muntu keeps the records for one household: yours. Confirm to set it up. You only do this once.',
    confirm: 'Set up my household',
    confirming: 'Setting up...',
  },

  householdName: {
    label: 'Household name',
    hint: 'Optional. For example, Zimba household. It is shown on payslips.',
    tooLong: 'The household name can have at most 60 characters.',
    show: (name: string) => `Household: ${name}`,
    add: 'Add a household name',
    change: 'Change the household name',
    save: 'Save the name',
    saving: 'Saving...',
    cancel: 'Cancel',
  },

  shell: {
    navLaw: 'The law',
    navPay: 'Pay',
    signOut: 'Sign out',
    signIn: 'Sign in',
    sampleHousehold: 'Sample household',
    navHome: 'Home',
    navWorkers: 'Workers',
    navAddWorker: 'Add a worker',
    signedInAs: (email: string) => `Signed in as ${email}`,
    demoBanner: (expiresAtIso: string) => `Sample household · deleted at ${lusakaClock(expiresAtIso).time} on ${lusakaClock(expiresAtIso).day} ${MONTH_NAMES[lusakaClock(expiresAtIso).month - 1]}.`,
    menu: 'Menu',
    closeMenu: 'Close menu',
  },
  /** The small status pills. */
  badges: {
    registered: 'Registered',
    actionNeeded: 'Action needed',
    rateNotVerified: 'Rate not verified',
    payslipReady: 'Payslip ready',
    notRunYet: 'Not run yet',
  },
  /** "Try a sample household" on the sign-in page. */
  demo: {
    button: 'Try a sample household',
    hint: 'A sample household of your own, deleted after 24 hours. No account needed.',
    working: 'Making a sample household...',
    failed: 'We could not make a sample household. Please try again.',
    tooMany: 'Too many sample households were made just now. Please try again later.',
    unavailable: 'Sample households are not available right now.',
  },

  common: {
    loading: 'Loading...',
    tryAgain: 'Try again',
  },

  dashboard: {
    heading: 'Your household',
    workerCount: (n: number) => (n === 1 ? '1 worker' : `${n} workers`),
    tiles: { workers: 'Workers', payTotal: 'Monthly pay total', actions: 'Actions needed' },
    openTile: (label: string) => `Open: ${label}`,
    payTotalNote: 'Pay in force this month, all workers',
    payTotalUnknown: 'Not calculated',
    todoHeading: 'To do',
    todoNone: 'Nothing to do right now.',
    todoNapsa: (name: string) => `Register ${name} with NAPSA`,
    todoAdvance: (name: string, amountNgwee: number, dateIso: string) => `Ask ${name} to confirm the ${money(amountNgwee)} advance of ${formatDate(dateIso)}`,
    todoPayRun: (name: string, monthIso: string) => `Run pay for ${name} for ${formatMonth(monthIso)}`,
    addWorker: 'Add a worker',
    seeWorkers: 'See my workers',
    emptyPrompt: 'You have not added a worker yet. Add your first worker to get started.',
    loadError: 'We could not load your household. Please try again.',
  },

  /** Added to a holiday pay line that says rate not verified because the worker is marked as a guard or watchperson. */
  holidayGuardNote: 's.75(4)(b) uses 240 hours; not yet supported.',


  workerList: {
    heading: 'Your workers',
    emptyPrompt: 'You have not added a worker yet. Add your first worker to get started.',
    loadError: 'We could not load your workers. Please try again.',
    workerType: { regular: 'Regular job', shortTerm: 'Short-term job' },
    startedOn: (isoDate: string) => `Started ${formatDate(isoDate)}`,
    payInForce: (totalNgwee: number, appliesFromIso: string) =>
      `Pay: ${money(totalNgwee)} a month (applies from ${formatMonth(appliesFromIso)})`,
    payStartsLater: (startsOnIso: string) => `Pay starts ${formatMonth(startsOnIso)}`,
    payAmount: (totalNgwee: number) => `${money(totalNgwee)} a month`,
    payFrom: (appliesFromIso: string) => `Applies from ${formatMonth(appliesFromIso)}`,
    noPay: 'No pay recorded yet',
    napsa: {
      yes: 'Registered with NAPSA (you told us)',
      notYet: 'Not yet registered with NAPSA.',
      deadline: (name: string) => `The employer must register ${name} within one month of starting work.`,
      howTo: 'How to register →',
    },
    shortTermNote: 'This may need review.',
    guard: 'Guard or watchperson',
    advancesLink: 'Advances',
    advancesLinkFor: (name: string) => `Advances for ${name}`,
    runPayLink: 'Run pay',
    runPayLinkFor: (name: string) => `Run pay for ${name}`,
    editLink: 'Edit',
    editLinkFor: (name: string) => `Edit ${name}`,
  },
  editWorker: {
    heading: (name: string) => `Edit ${name}`,
    intro: 'You can change the role, the job type and the answers below. The name, the start date and the pay are not changed here.',
    jobTypeNote: 'Changing the job type changes how pay runs and estimates are worked out from now on. Payslips already made keep what they say.',
    save: 'Save changes',
    saved: 'Saved.',
    back: 'Back to workers',
    notFound: 'We could not find that worker.',
    errorSummary: 'Please fix the problems below. Nothing has been saved.',
  },

  addWorker: {
    heading: 'Add a worker',
    fields: {
      name: 'Name',
      role: 'Role',
      otherRole: 'Other role',
      workerType: 'How long is the job?',
      startDate: 'Start date',
      appliesFrom: 'This pay applies from',
      appliesFromMonth: 'Month',
      appliesFromYear: 'Year',
      basic: 'Basic pay for a month',
      transport: 'Transport allowance',
      housing: 'Housing allowance',
      meals: 'Meals allowance',
      other: 'Other allowance',
      napsa: 'Is the worker registered with NAPSA?',
      livesFar: 'Does the worker live more than 3 km from work, with no transport from you?',
    },
    guardNote: 'Holiday pay for a guard or watchperson uses 240 hours (s.75(4)(b)), which is not yet supported, so it will say rate not verified.',
    payHeading: 'Pay',
    allowancesHeading: 'Allowances (leave empty if none)',
    roles: ['Maid', 'Housekeeper', 'Gardener', 'Guard or watchperson', 'Nanny', 'Cook', 'Driver'],
    /** The role in the list that marks a worker as a guard or watchperson. */
    guardRole: 'Guard or watchperson',
    otherRoleOption: 'Other',
    chooseRole: 'Choose a role',
    workerTypeOptions: { regular: 'Regular job', shortTerm: 'Short-term job' },
    napsaOptions: { yes: 'Yes', no: 'No', unsure: 'Not sure' },
    transportOptions: { yes: 'Yes', no: 'No', unsure: 'Not sure' },
    transportHelp: 'SI 49 paragraph 6: a worker who lives more than 3 km from work is paid K200.00 a month for transport, unless you provide transport.',
    napsaHelp: 'This is what you tell us. Muntu does not check it with anyone.',
    save: 'Save worker',
    saving: 'Saving...',
    cancel: 'Cancel',
    errorSummary: 'Please fix the problems below. Nothing has been saved.',
    futureStartNote: 'This start date is in the future. You can still save it.',
    shortTermNote: 'This may need review.',
  },

  /** What to say when a kwacha field cannot be read. The text names the field. */
  kwachaError: (reason: KwachaError, label: string): string => {
    switch (reason) {
      case 'empty':
        return `Enter ${label.toLowerCase()}.`;
      case 'letters':
        return `${label} must be a number, like 1300 or 1,300.50.`;
      case 'negative':
        return `${label} cannot be less than zero.`;
      case 'tooManyDecimals':
        return `${label} can have at most two decimal places, like 1300.50.`;
      case 'badCommas':
        return `${label} has a comma in the wrong place. Write 1,300 or 1300.`;
      case 'tooLarge':
        return `${label} is too large.`;
    }
  },

  /** The two messages a person sends from WhatsApp. They hold text only: no phone number, no link to the app (except the payslip link). */
  whatsapp: {
    fallbackName: 'there',
    advance: (firstName: string, amountNgwee: number, dateGivenIso: string, repayPerMonthNgwee?: number | null) =>
      repayPerMonthNgwee
        ? `Hello ${firstName}. I gave you an advance of ${money(amountNgwee)} on ${formatDate(dateGivenIso)}, to be repaid ${money(repayPerMonthNgwee)} a month from your pay. Please reply YES if you received it and agree to this.`
        : `Hello ${firstName}. I gave you an advance of ${money(amountNgwee)} on ${formatDate(dateGivenIso)}, to be repaid from your next pay. Please reply YES if you received it and agree to this.`,
    share: (firstName: string, monthIso: string, link: string, expiresIso: string) =>
      `Hello ${firstName}. Here is your payslip for ${formatMonth(monthIso)}: ${link} The link works until ${formatDate(expiresIso)}. I can turn it off at any time.`,
  },

  advance: {
    fields: { amount: 'Amount', repay: 'Repay per month', dateGiven: 'Date given', note: 'Note' },
    repayHint: 'Optional. Leave it empty to take the whole advance from pay, as far as pay allows. Whatever is left carries forward to the next month.',
    errors: {
      amountZero: 'The amount must be more than zero.',
      repayZero: 'The monthly repayment must be more than zero.',
      repayTooMuch: 'The monthly repayment cannot be more than the advance.',
      dateInvalid: 'Enter the date given as a real date.',
      dateTooEarly: 'The date given cannot be before 1 January 1990.',
      dateInFuture: 'The date given cannot be in the future.',
      noteTooLong: 'The note can have at most 200 characters.',
    },
  },

  /**
   * The estimate of contributions that may not have been paid. This is the only block of text that may use the words "exposure",
   * "penalty" and "assessment", and only in its set phrases (see `arrearsProblems` in src/test/wording.ts).
   */
  arrears: {
    linkText: 'Past contributions',
    linkFor: (name: string) => `Check past contributions for ${name}`,
    heading: (name: string) => `Past contributions: ${name}`,
    intro:
      "This is an estimate of NAPSA, NHIMA and Workers' Compensation contributions that may not have been paid, worked out from the rates Muntu holds and the pay you enter. Nothing is saved.",
    notFound: 'We could not find that worker.',
    startedThisMonth: 'This worker started this month, so there are no past months to estimate yet.',
    back: 'Back to the workers',
    fields: {
      fromMonth: 'From',
      toMonth: 'To',
      month: 'Month',
      year: 'Year',
      periodFrom: 'Pay applies from',
      basic: 'Basic pay for a month',
      other: 'Other pay for a month (allowances)',
    },
    errors: {
      fromTooEarly: 'The estimate cannot start before January 2024, which is where the NAPSA rates Muntu holds begin.',
      fromInvalid: 'Choose the month to start from.',
      toInvalid: 'Choose the month to end with.',
      fromAfterTo: 'The from month cannot be after the to month.',
      toTooLate: 'The to month cannot be later than last month.',
      tooLong: 'An estimate can cover at most 60 months.',
      noPeriods: 'Enter the pay for the period.',
      periodFromInvalid: (n: number) => `Choose the month pay period ${n} applies from.`,
      periodOrder: 'Each pay period must start in a different month.',
      firstPeriodLate: 'Enter the pay from the first month of the estimate. The first pay period must start in or before the from month.',
      engine: 'We could not work out this month. Please check the pay entered.',
    },
    payHeading: 'Pay for the period',
    payHint: 'This starts from the pay you recorded. Change it for months before you used Muntu.',
    periodHeading: (n: number) => `Pay period ${n}`,
    addPeriod: 'Add a pay period',
    removePeriod: (n: number) => `Remove pay period ${n}`,
    periodLine: (money: string, fromIso: string) => `${money} from ${formatMonth(fromIso)}`,
    edit: 'Edit',
    editPeriod: (n: number) => `Edit pay period ${n}`,
    assumedPayNote: 'Change this if the pay was different then.',
    startsFrom: (monthIso: string, name: string) => `Starts from ${formatMonth(monthIso)}, when ${name} started.`,
    earlierPayAsk: 'The pay recorded starts after the first month of the estimate. Enter the pay from that month.',
    paid: {
      heading: 'Already paid? (tick only what was paid)',
      hint: 'Tick what you say was already paid. Muntu does not check this with anyone. A paid scheme is left out of that month.',
      tick: (monthIso: string, scheme: string) => `${scheme}, ${formatMonth(monthIso)}: already paid`,
      all: 'All',
      monthColumn: 'Month',
      tableCaption: 'Contributions already paid, by month',
      tickAllFor: (monthIso: string) => `Tick all for ${formatMonth(monthIso)}`,
      question: 'Were any contributions already paid?',
      modes: { none: 'None', all: 'All', some: 'Some months' },
      tickYear: (year: number) => `Tick the whole of ${year}`,
      yearSummary: (year: number, ticked: number, total: number) => `${year}: ${ticked} of ${total} ticked`,
    },
    working: 'Working out the estimate...',
    missing: 'The estimate shows when the form is complete. Please fix:',
    errorSummary: 'Please fix the problems below.',
    schemes: { napsa: 'NAPSA', nhima: 'NHIMA', wcfcb: "Workers' Compensation" },
    employeeShare: 'Employee share',
    employerShare: 'Employer share',
    summary: {
      heading: 'Summary',
      headline: (ngwee: number) => `Estimated exposure: ${money(ngwee)}`,
      bySchemeHeading: 'By scheme',
      byScheme: (scheme: string) => scheme,
      total: 'Total',
      employeeTotal: 'Employee shares in total',
      employerTotal: 'Employer shares in total',
      errorsHeading: 'Could not be worked out',
      monthsIncluded: (n: number) => (n === 1 ? '1 month included' : `${n} months included`),
      leftOutHeading: 'Left out: rate not verified',
      leftOutItem: (scheme: string, fromIso: string, toIso: string, months: number) =>
        months === 1 ? `${scheme}: ${formatMonth(fromIso)}` : `${scheme}: ${formatMonth(fromIso)} to ${formatMonth(toIso)} (${months} months)`,
      leftOutNote: 'These are not in this total.',
      markedPaid: (fullMonths: number, otherSchemes: number) => `${paidPhrase(fullMonths, otherSchemes)}. They are left out of the total.`,
      allPaid: "You marked every month as paid, so there is nothing to estimate. Untick any month that wasn't paid.",
      nothingCounted: 'No month could be counted, so there is no figure to show.',
    },
    rangeLine: (fromIso: string, toIso: string) => `${formatMonth(fromIso)} to ${formatMonth(toIso)}`,
    ratesHeading: 'Rates used',
    ratesToggle: 'Show the rules used',
    monthHeading: (monthIso: string) => formatMonth(monthIso),
    grossUsed: (ngwee: number) => `Pay used: ${money(ngwee)}`,
    rateNotVerified: 'Rate not verified',
    markedPaid: 'Marked as paid by the employer',
    rulesDated: (scheme: string, dateIso: string) => `${scheme}: calculated using the rules dated ${formatDate(dateIso)}`,
    penalty: 'NAPSA charges a late penalty on unpaid contributions. Muntu does not calculate penalties. NAPSA makes the final assessment.',
    closing: 'This is an estimate from the figures you entered. It does not show what has been paid.',
    print: 'Print or save as PDF',
    printRange: (fromIso: string, toIso: string, fullMonths: number, otherSchemes: number) =>
      `Months ${formatMonth(fromIso)} to ${formatMonth(toIso)}.${fullMonths + otherSchemes > 0 ? ` ${paidPhrase(fullMonths, otherSchemes)}.` : ''}`,
    monthByMonth: 'Show month by month',
    paidRun: (fromIso: string, toIso: string) => {
      const a = Number(fromIso.slice(5, 7));
      const b = Number(toIso.slice(5, 7));
      if (fromIso.slice(0, 7) === toIso.slice(0, 7)) return `${formatMonth(fromIso)}: all marked as paid`;
      if (fromIso.slice(0, 4) === toIso.slice(0, 4)) return `${MONTH_NAMES[a - 1]}\u2013${MONTH_NAMES[b - 1]} ${fromIso.slice(0, 4)}: all marked as paid`;
      return `${formatMonth(fromIso)}\u2013${formatMonth(toIso)}: all marked as paid`;
    },
    table: { month: 'Month', total: 'Month total', paidShort: 'Paid', gapShort: 'Rate not verified', errorShort: 'Not worked out', caption: 'Estimate by month' },
  },

  /** The public payslip page, opened from a link. */
  publicPayslip: {
    notAvailable: 'This link is not available. Ask the person who sent it for a new one.',
    unreachable: 'We could not open this payslip. Please try again later.',
  },

  share: {
    heading: 'Share this payslip',
    button: 'Share',
    making: 'Saving...',
    linkHeading: 'Link to this payslip',
    onceNote: 'This link is shown once. Copy it or send it now. It cannot be shown again.',
    copy: 'Copy the link',
    copied: 'The link is copied.',
    copyFailed: 'We could not copy the link. Select it and copy it by hand.',
    whatsapp: 'Send by WhatsApp',
    hide: 'Hide the link',
    listHeading: 'Links you made',
    empty: 'You have not made a link yet.',
    item: (madeIso: string, expiresIso: string, status: 'active' | 'expired' | 'revoked') =>
      `Made ${formatDate(madeIso)}. Works until ${formatDate(expiresIso)}. ${status === 'active' ? 'Active' : status === 'expired' ? 'Expired' : 'Turned off'}.`,
    turnOff: 'Turn off this link',
    limit: 'This payslip already has 5 links that work. Turn one off first.',
  },

  payslip: {
    title: 'Payslip',
    month: (monthIso: string) => formatMonth(monthIso),
    worker: (name: string, role: string) => `${name}, ${role}`,
    signedRecord: 'Employer-signed record',
    ratesLine: (monthIso: string) => `Calculated with the rates in force for ${formatMonth(monthIso)}.`,
    referenceLabel: 'Payment reference (entered by the employer)',
    closing:
      'This is a record signed by the employer. It does not show that any payment was made or that the worker is registered with NAPSA or any other body. Contributions shown are amounts calculated, not amounts paid.',
    print: 'Print or save as PDF',
    employerSignature: 'Employer signature',
    workerReceipt: 'Received by worker',
    signatureDate: 'Date',
    notFound: 'We could not find that pay run.',
    isDraft: 'This pay run is still a draft. Finish it in the pay-run form.',
    backToForm: 'Open the pay-run form',
  },

  finalise: {
    changed: 'The figures changed since you looked. Please check them and confirm again.',
    invalid: 'We could not use what was sent. Please check the pay run and try again.',
    refused: 'We could not find that worker.',
    button: 'Finalise',
    heading: 'Finalise this pay run?',
    body: 'You cannot change this pay run afterwards.',
    confirm: 'Yes, finalise',
    cancel: 'Cancel',
    saving: 'Saving...',
    notReady: 'Wait for the figures to show, then try again.',
  },

  advances: {
    heading: (name: string) => `Advances: ${name}`,
    newHeading: (name: string) => `Log an advance for ${name}`,
    empty: 'No advances have been logged for this worker.',
    logButton: 'Log an advance',
    backToList: 'Back to the advances',
    backToWorkers: 'Back to the workers',
    workerNotFound: 'We could not find that worker.',
    given: (dateIso: string) => `Given ${formatDate(dateIso)}`,
    amount: (ngwee: number) => money(ngwee),
    noteLine: (note: string) => `Note: ${note}`,
    outstanding: (ngwee: number) => `Still to be taken from pay: ${money(ngwee)}`,
    settled: 'Nothing is left to take from pay.',
    notConfirmed: 'The worker has not confirmed yet.',
    confirmed: (dateIso: string) => `Employer says the worker confirmed receipt and agreed to the terms on ${formatDate(dateIso)}.`,
    confirmButton: 'Record that they confirmed and agreed',
    confirmButtonFor: (name: string, dateIso: string) => `Record that they confirmed and agreed (${name}, advance given ${formatDate(dateIso)})`,
    confirming: 'Saving...',
    save: 'Save the advance',
    saving: 'Saving...',
    cancel: 'Cancel',
    saved: 'The advance is saved.',
    whatsappButton: 'Open WhatsApp with a message',
    whatsappHint: 'WhatsApp opens with the message ready. You choose who to send it to. Muntu does not keep any phone number.',
    terms: (repayPerMonthNgwee: number | null) =>
      repayPerMonthNgwee === null ? 'Repayment: the whole advance, as far as pay allows.' : `Repayment: ${money(repayPerMonthNgwee)} a month from pay.`,
    changeRepay: 'Change the monthly repayment',
    saveRepay: 'Save the repayment',
    repayLocked: 'Part of this advance has been taken from pay, so its repayment and cancelling are locked.',
    cancelButton: 'Cancel this advance',
    cancelAsk: 'Cancel this advance? It will not be taken from pay. This cannot be undone.',
    cancelYes: 'Yes, cancel it',
    cancelNo: 'No, keep it',
    cancelled: (dateIso: string) => `Cancelled on ${formatDate(dateIso)}. It will not be taken from pay.`,
    confirmNote: 'When the worker replies YES, record it here. The message states the terms, so a YES means they received the money and agree to them.',
  },

  /** The lines of a result, on the preview and on the payslip. "Rate not verified" and "Not calculated" stand in for a figure that could not be worked out. */
  payResult: {
    payHeading: 'Pay',
    basic: 'Basic pay',
    holiday: (name: string, dateIso: string, hours: string) => `${name} (${formatDate(dateIso)}, ${hours} hours)`,
    holidayPay: 'Holiday pay',
    gross: 'Gross pay',
    contributionsHeading: 'Contributions',
    employeeShare: 'Employee share (taken from pay)',
    employerShare: 'Employer share',
    employerShareNote: 'Paid by the employer, not taken from your pay',
    feesHeading: 'Fixed fees',
    fee: (name: string, party: string) =>
      party === 'employer' ? `${name} (employer)` : `${name} (taken from pay)`,
    deductionsHeading: 'Other deductions',
    deductionAskedFor: (label: string) => `${label}: asked for`,
    deductionTaken: (label: string) => `${label}: taken`,
    deductionExcess: (label: string) => `${label}: not taken`,
    advancesHeading: 'Advances',
    advanceName: (n: number) => `Advance ${n}`,
    advanceOutstanding: (n: number) => `Advance ${n}: outstanding before this month`,
    advanceDeducted: (n: number) => `Advance ${n}: taken from this month's pay`,
    advanceCarried: (n: number) => `Advance ${n}: still outstanding after this month`,
    totalsHeading: 'Totals',
    advancesTaken: "Advances taken from this month's pay",
    employeeTotal: 'Taken from pay in total',
    net: 'Net pay',
    employerSharesTotal: 'Employer shares in total',
    employerTotalCost: 'Employer total cost',
    rateNotVerified: 'Rate not verified',
    notCalculated: 'Not calculated',
    rateNotVerifiedHeading: 'Rates not verified',
    rateNotVerifiedItem: (name: string, party: string | null, reason: 'missing' | 'unverified') =>
      `${name}${party === null ? '' : ` (${party} share)`}: ${reason === 'unverified' ? 'the rule has not been checked by a person yet' : 'no rule is held for this month'}`,
    rulesHeading: 'Rules used',
    rulesToggle: 'Show the rules used',
    rulesDated: (name: string, dateIso: string) => `Calculated using the rules dated ${formatDate(dateIso)}: ${name}`,
    flags: {
      netPayFloorReached: 'Deductions were limited so that pay did not go below zero.',
      deductionCapExceeded: 'The deductions were more than the limit allows, so some were not taken.',
      employeeFeeSkippedZeroPay: 'No fee was taken from pay because gross pay was zero.',
    },
  },

  payPage: {
    heading: 'Pay',
    monthHeading: (monthIso: string) => formatMonth(monthIso),
    open: 'Open the payslip',
    openFor: (name: string, monthIso: string) => `Open the payslip of ${name} for ${formatMonth(monthIso)}`,
    run: 'Run pay',
    older: 'Show older months',
    runFor: (name: string, monthIso: string) => `Run pay for ${name} for ${formatMonth(monthIso)}`,
  },
  payRunPage: {
    heading: 'Run pay',
    figures: {
      heading: 'This month',
      deductions: 'Taken from pay',
      waiting: 'The figures show when the pay is filled in.',
      wageLabel: 'Minimum wage:',
      wagePass: 'at or above the minimum',
      wageShort: (shortNgwee: number) => `${money(shortNgwee)} short`,
      wageEmpty: 'enter the pay to see the check',
    },
    worker: 'Worker',
    chooseWorker: 'Choose a worker',
    change: 'Change',
    changeFor: (name: string) => `Change the worker (now ${name})`,
    noWorkers: 'You have not added a worker yet. Add a worker first.',
    month: 'Month and year of this pay run',
    monthMonth: 'Month',
    monthYear: 'Year',
    loadError: 'We could not load this pay run. Please try again.',
    alreadyFinal: 'A payslip already exists for this month.',
    openPayslip: 'Open the payslip',
    noPayInForce: 'No pay is recorded for this month, so the pay fields start empty.',
    partMonthHint: 'Change this if they worked part of the month.',
    minimumWageHeading: 'Minimum wage check',
    minimumWagePartMonth: 'This compares the pay above with the monthly minimum. If the worker worked part of the month, a shortfall here may not apply.',
    holidaysHeading: 'Public holidays worked this month',
    holidaysNone: 'There are no public holidays in this month.',
    holidayChoice: (name: string, dateIso: string) => `${name}, ${formatDate(dateIso)}`,
    holidayHoursHint: 'Leave empty for a standard day.',
    otherPayHeading: 'Other pay',
    addOtherPay: 'Add other pay',
    removeOtherPay: (n: number) => `Remove other pay ${n}`,
    deductionsHeading: 'Other deductions',
    addDeduction: 'Add a deduction',
    removeDeduction: (n: number) => `Remove deduction ${n}`,
    referenceHint: 'Entered by you. It is not checked.',
    advancesHeading: "Advances taken from this month's pay",
    advancesNone: 'No advance is outstanding.',
    advanceItem: (amountNgwee: number, dateIso: string, outstandingNgwee: number) =>
      `Advance of ${money(amountNgwee)} given ${formatDate(dateIso)}. ${money(outstandingNgwee)} outstanding.`,
    advanceRepay: (repayNgwee: number) => `Agreed repayment: ${money(repayNgwee)} a month.`,
    advancesHint: 'These come in automatically. The most that can be taken is what is outstanding.',
    previewHeading: 'Figures for this month',
    previewMissing: 'The figures show when the form is complete. Please fix:',
    previewWorking: 'Working out the figures...',
    saveDraft: 'Save draft',
    savingDraft: 'Saving...',
    draftSaved: 'The draft is saved.',
    deleteDraft: 'Delete draft',
    deletingDraft: 'Deleting...',
    draftDeleted: 'The draft is deleted.',
    errorSummary: 'Please fix the problems below. Nothing has been saved.',
  },

  payRun: {
    fields: {
      basic: 'Basic pay for the month',
      otherPayName: 'Name of the other pay',
      otherPayAmount: 'Other pay amount',
      holidayHours: 'Hours worked',
      deductionLabel: 'Name of the deduction',
      deductionAmount: 'Deduction amount',
      reference: 'Payment reference',
    },
    errors: {
      monthInvalid: 'Choose a month.',
      monthBeforeStart: 'The pay run cannot be for a month before the worker started.',
      monthInFuture: 'The pay run cannot be for a month that has not started yet.',
      tooManyItems: 'There are too many items. The most allowed is 40.',
      otherPayNameEmpty: 'Enter a name for each other pay item.',
      otherPayNameTooLong: 'A name for other pay can have at most 40 characters.',
      deductionLabelEmpty: 'Enter a name for each deduction.',
      deductionLabelTooLong: 'A name for a deduction can have at most 40 characters.',
      hoursInvalid: 'Hours worked must be a number from 0.25 to 24, like 8 or 6.5.',
      referenceTooLong: 'The payment reference can have at most 40 characters.',
      engineFailed: 'We could not work out the figures. Please check what you entered.',
    },
  },

  /** Messages for the add-worker fields. Each names its field. */
  fieldError: {
    nameEmpty: 'Enter the worker\u2019s name.',
    nameTooLong: 'The name can have at most 100 characters.',
    roleEmpty: 'Choose a role.',
    otherRoleEmpty: 'Enter the role.',
    roleTooLong: 'The role can have at most 60 characters.',
    startDateInvalid: 'Enter the start date as a real date.',
    startDateTooEarly: 'The start date cannot be before 1 January 1990.',
    appliesFromInvalid: 'Choose the month this pay applies from.',
    appliesFromBeforeStart: 'This pay cannot apply from a month before the start date.',
  },

  /** The four states of the live minimum-wage check, and the empty state. */
  minimumWageCheck: {
    empty: 'Enter the pay to see the check.',
    unverified: (ruleName: string) =>
      `Rate not verified. We have a minimum wage for this month ('${ruleName}'), but a person has not checked it yet, so we cannot say whether this pay is enough.`,
    missing:
      'Rate not verified. The rules we hold have no minimum wage for this month or this kind of job, so we cannot say whether this pay is enough.',
    transportSeparateNote: 'Show the K200 transport allowance separately on the payslip.',
    transportUnsureNote: "K200 transport is due if the worker lives more than 3 km away and you don't provide transport (SI 49 para 6).",
    pass: (rulesDatedIso: string) =>
      `Calculated using the rules dated ${formatDate(rulesDatedIso)}, this pay is at or above the minimum.`,
    shortfall: (rulesDatedIso: string, totalShortNgwee: number) =>
      `Calculated using the rules dated ${formatDate(rulesDatedIso)}, this pay is ${money(totalShortNgwee)} below the minimum.`,
    shortfallParts: (rulesDatedIso: string) =>
      `Calculated using the rules dated ${formatDate(rulesDatedIso)}, the total meets the minimum, but some parts of the pay are below their own minimum.`,
    shortComponent: (label: string, shortNgwee: number) => `${label}: ${money(shortNgwee)} short`,
    total: (shortNgwee: number) => `Total: ${money(shortNgwee)} short`,
    transportDueShort: (shortNgwee: number, transportNgwee: number, totalMinimumNgwee: number) =>
      `${money(shortNgwee)} short. With ${money(transportNgwee)} transport due (SI 49 para 6), pay should total at least ${money(totalMinimumNgwee)}.`,
    componentLabels: {
      basic: 'Basic pay',
      transport: 'Transport allowance',
      housing: 'Housing allowance',
      meals: 'Meals allowance',
      other: 'Other allowance',
    },
  },

  /** The law guide (/law). The text of the law itself is quoted in src/law/entries.ts and is not part of this scan. */
  law: {
    heading: 'The law',
    intro: 'The parts of the law that matter most to a household with a domestic worker.',
    notLegalAdvice: "This is the text of the law. Muntu's summary is not legal advice.",
    searchLabel: 'Search the law',
    searchHint: 'For example: leave, notice, deduction',
    noResults: 'Nothing found. Try another word.',
    resultCount: (n: number) => (n === 1 ? '1 section found' : `${n} sections found`),
    questionsHeading: 'Common questions',
    sectionsHeading: 'Sections',
    textHeading: 'Text of the law',
    summaryHeading: "Muntu's summary",
    sourceLink: 'Read the source',
    thirdPartyCopy: 'This link is a third-party copy of the Act.',
    backToLaw: 'Back to the law',
    notFound: 'We could not find that section.',
    actNames: { 'employment-code-2019': 'Employment Code Act, 2019', 'si-49-2023': 'Statutory Instrument No. 49 of 2023' },
    entryTitle: (act: string, section: string, heading: string) =>
      `${act}, ${section.startsWith('para ') ? `paragraph ${section.slice(5)}` : `section ${section}`}: ${heading}`,
    /** A line in the grouped list: "Section 36: Annual leave" or "Paragraph 4: Wages". */
    entryLabel: (section: string, heading: string) => `${section.startsWith('para ') ? `Paragraph ${section.slice(5)}` : `Section ${section}`}: ${heading}`,
    groups: { 'employment-code-2019': 'Employment Code Act, 2019', 'si-49-2023': 'Domestic Workers Order (SI 49 of 2023)' },
    /** The links from other screens into the law guide. */
    links: {
      holidayPay: 'What the law says about holiday pay (s.75)',
      advances: 'What the law says about advances and deductions (s.68)',
      napsa: 'How to register with NAPSA',
    },
    register: {
      heading: 'How to register',
      intro: 'Registering your worker with NAPSA and NHIMA.',
      schemes: { napsa: 'NAPSA', nhima: 'NHIMA' },
      notYet: 'Not yet available.',
      sourceLabel: 'Source:',
      portalLink: (name: string) => `${name} website`,
      workerCardLink: 'How to register with NAPSA',
      workerCardLinkFor: (name: string) => `How to register ${name} with NAPSA`,
      indexLink: 'How to register with NAPSA and NHIMA',
      notAdvice: "Muntu's guidance is not legal advice.",
    },
    questionTarget: (section: string, focus?: string) =>
      section.startsWith('para ') ? `SI 49 paragraph ${section.slice(5)}${focus ?? ''}` : `Section ${section}${focus ?? ''}`,
  },
  /** Plain sentences for failures. No code, status or database text ever appears. */
  errors: {
    network: 'We cannot reach the server. Check your connection and try again.',
    signedOut: 'Your sign-in has run out. Please sign in again.',
    refused: 'We could not save that. Please check it and try again.',
    noHousehold: 'Your household is not set up yet. Please set it up first.',
    payBeforeStart: 'The pay cannot apply from a month before the start date.',
    failed: 'Something went wrong. Please try again.',
    invalidLogin: 'The email or password is not right.',
    passwordTooShort: 'The password must be at least 8 characters.',
    emailTaken: 'An account with this email already exists. Try signing in.',
    payRunFinal: 'This pay run is final and cannot be changed.',
    alreadyFinal: 'This pay run has already been finalised.',
    shareLimit: 'This payslip already has 5 links that work. Turn one off first.',
    shareRevoked: 'That link is already turned off.',
    advanceDateInFuture: 'The date cannot be in the future.',
    advanceAckSet: 'The worker is already recorded as having confirmed this advance.',
    advanceHasDeductions: 'Part of this advance has already been taken from pay, so this cannot be changed.',
    advanceConfirmed: 'The worker has confirmed this advance, so it cannot be cancelled.',
    advanceCancelled: 'This advance is cancelled and cannot be changed.',
  },
} as const;
