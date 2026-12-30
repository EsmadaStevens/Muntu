// The law guide's entries: the text of the law, and Muntu's summary of each section.
// The text is word for word from law/sources (a test checks every entry). Every summary is a draft. The app shows a summary only when it is
// approved: the owner sets status: 'approved', approvedBy: 'Esmada Zimba' and approvedAt: 'YYYY-MM-DD' on that entry in this file.
// The SI 49 text is the owner-checked transcription of the scan (law/sources/si-49-2023.txt). The Employment Code Act text comes from a third-party copy of the Act. If an official copy replaces it, swap law/pdfs and law/sources, and run the tests.
import type { LawEntry, LawQuestion } from '@/lib/law';

const SI_49_URL = 'https://www.zambialaws.com/PDF/Bulletin/Subsidiary-Legislation/2023/049.pdf';
const ACT_URL = 'https://www.hcwpolicylab.org/wp-content/uploads/2024/04/2019_Zambia_Employment-code-act.pdf';

export const LAW_ENTRIES: readonly LawEntry[] = [
  {
    id: 'act-2019-s35',
    act: 'employment-code-2019',
    section: '35',
    heading: 'Paid Public Holidays',
    text: `(1) The Minister may, by statutory instrument, designate a public holiday under the Public Holidays Act as a paid public holiday and an employee shall be entitled to a holiday with full pay if the employee is not absent from duty without the permission of the employer or for a reasonable excuse, either on the day immediately preceding or on the day following the public holiday.
(2) Despite subsection (1), an employee or class of employees shall, where by virtue of any agreement or custom it is normal for an employee or class of employees to work on a day declared to be a paid public holiday, be entitled to payment of wages at a rate that may be agreed under a collective agreement, contract of employment or as prescribed.`,
    sourceUrl: ACT_URL,
    sourceKind: 'third-party copy',
    summary: {
      text: 'A public holiday that the Minister has designated as a paid public holiday is a day off on full pay, unless the employee was away without permission or a good reason on the day before or the day after. Where it is normal for the worker to work on that day, the pay is as agreed or as prescribed.',
      status: 'draft',
    },
    keywords: ['public holiday', 'holiday', 'paid holiday'],
  },
  {
    id: 'act-2019-s36',
    act: 'employment-code-2019',
    section: '36',
    heading: 'Annual leave',
    text: `(1) An employee, other than a temporary or casual employee, who remains in continuous employment with the same employer for a period of twelve consecutive months shall be granted, during each subsequent period of twelve months while the employee remains in continuous employment, annual leave on full pay at a rate of at least two days per month.
(2) The leave referred to under subsection (1) is in addition to any public holiday or weekly rest period, whether fixed by any law, agreement or custom.
(3) An employer shall in consultation with an employee, at the beginning of each year prepare an annual leave plan specifying when the leave under this section is to be taken by employees in the undertaking.
(4) Where an employer does not grant an employee leave, or an employer grants the employee leave less than the total leave  due under this section, the employer shall pay the employee wages in respect of the leave still due at the end of the period of twelve consecutive months.
(5) Despite subsection (1), an employer may, with the agreement of the employee, pay wages to the employee in lieu of any annual leave due to the employee under that subsection, and if any leave has been accumulated by an employee whose contract of employment has terminated or expired, the employer shall pay wages to the employee for the period of the accumulated leave.`,
    sourceUrl: ACT_URL,
    sourceKind: 'third-party copy',
    summary: {
      text: 'After twelve months of continuous work, an employee other than a temporary or casual one gets annual leave on full pay of at least two days for each month. This is on top of public holidays and weekly rest. If leave is not given, or is less than what is due, the employer pays wages for what is still due. Wages in place of leave need the employee\'s agreement, and leave built up is paid when the job ends.',
      status: 'draft',
    },
    keywords: ['leave', 'annual leave', 'holiday', 'days off', 'two days'],
  },
  {
    id: 'act-2019-s38',
    act: 'employment-code-2019',
    section: '38',
    heading: 'Sick leave and medical discharge',
    text: `(1) An employee who is unable to perform that employee’s normal duties due to illness or injury not occasioned by the employee’s default shall notify the employer of the illness or injury and proceed on sick leave on production of a medical certificate from a health practitioner.
(2) Where an employee is incapacitated due to illness or injury not occasioned by the employee’s default, the employee is entilted to sick leave under subsection (1), and—
(a) an employee on a short-term contract shall be paid full pay for the equivalent of twenty-six working days of the sick leave and thereafter, half pay for the equivalent of the next twenty-six working days of the sick leave; or
(b) an employee on a long-term contract shall be paid full pay during the first three months of the sick leave and thereafter, half pay for the next three months of the sick leave.
(3) Despite subsection (2), this section shall not apply where the incapacity arises from an occupational related accident or disease as provided for under the Workers Compesation Act, 2019; and
(4) Despite subsection (2), the wages payable to an employee under this section shall be reduced by the amount of any compensation received by the employee during the period of incapacity under the Workers Compensation Act, 2019.
(5) An employer may, on the recommendation of a medical doctor, discharge an employee on medical grounds where the employee does not recover from the illness or injury, under subsection (1), after six months of the date of the illness or injury, and the employee’s entitlement to sick leave shall cease. 
(6) An employee whose employment is terminated on medical grounds under subsection (4) is, in addition to any other accrued benefits, entitled to a lump sum of not less than three months’ basic pay for each completed year of service.
(7) Subject to the provisions of any other written law, an employer shall not terminate a contract of an employee while any of the provisions of this section apply unless otherwise agreed between the employee and employer.
(8) Despite subsection (6), an agreement between the parties to a contract of employment shall not be less favourable than the provisions of this section.`,
    sourceUrl: ACT_URL,
    sourceKind: 'third-party copy',
    summary: {
      text: 'An employee who cannot work because of illness or injury tells the employer and takes sick leave on a medical certificate. On a short-term contract, pay is full for 26 working days and then half for the next 26. On a long-term contract, pay is full for the first three months and then half for the next three. Work-related injury or disease falls under the Workers Compensation Act, and sick pay is reduced by any compensation received. After six months without recovery, the employer may end the job on a doctor\'s recommendation, with a lump sum of at least three months\' basic pay for each completed year of service.',
      status: 'draft',
    },
    keywords: ['sick', 'sick leave', 'illness', 'injury', 'medical certificate'],
  },
  {
    id: 'act-2019-s41',
    act: 'employment-code-2019',
    section: '41',
    heading: 'Maternity leave',
    text: `(1) Subject to an agreement between an employer and an employee which is more favourable to the employee than the provisions of this section or a written law providing for maternity benefits, a female employee is, on production of a medical certificate, entitled to fourteen weeks maternity leave to be taken—
(a) immediately preceding the expected date of delivery, except that at least six weeks maternity leave shall be taken immediately after delivery; or
(b) after the delivery.
(2) The maternity leave under subsection (1) shall, in the case of a multiple birth be extended for a further period of four weeks. 
(3) Where a female employee remains in continuous employment with the same employer for a period of twenty-four months immediately preceding the beginning of leave under this section, the maternity leave under subsection (1) shall be with full pay where the maternity benefits are not paid under a written law providing for maternity benefits.
(4) Where there is more than one employer from whom, or a third-party scheme from which, a female employee is entitled to claim maternity benefits, an employer who pays the maternity benefit is entitled to recover from the other employer or third-party scheme, as a civil debt—
(a) in the case of another employer, a contribution which shall bear a proportion to the amount of the maternity benefit paid to the employee as the number of days the employee worked for the other employer; or
(b) in the case of a third-party scheme, the reimbursement of the maternity benefit as may be prescribed.
(5) Despite subsection (1), a female employee who gives birth to a premature child is entitled to an extension of the maternity leave for a period that shall be recommended by a medical doctor.
(6) A female employee who remains in continuous employment with the same employer for a period of twelve months and suffers a miscarriage during the third trimester of pregnancy or bears a still born child is entitled to six weeks leave on full pay immediately after the miscarriage or still birth, except that the miscarriage or still birth shall be duly certified by a medical officer.
(7) On expiry of a female employee’s maternity leave under subsection (1), the employee shall return to the job which the employee held immediately before the maternity leave or to a reasonably suitable job on terms and conditions not less favourable than those which applied to the employee before the maternity leave.
(8) Afemale employee may, immediately on expiry of maternity leave before resuming duties and with the approval of the employer, proceed on sick, annual, compassionate or other leave to which the employee is entitled.
(9) A female employee shall give notice in writing as may be reasonable in the circumstances, to the employer, of that employee’s intention to proceed on maternity leave on a specified date and to return to work thereafter. 
(10) Afemale employee shall not forfeit that employee’s annual leave entitlement under section 37 because of having taken maternity leave.
(11) In this section, “premature child” means a child born before thirty-seven weeks of gestation counting from the first day of the last menstrual cycle.`,
    sourceUrl: ACT_URL,
    sourceKind: 'third-party copy',
    summary: {
      text: 'A female employee with a medical certificate is entitled to fourteen weeks of maternity leave, with at least six weeks taken after the birth. Multiple births add four weeks. Maternity leave is on full pay after 24 months of continuous work with the same employer, where no other maternity benefit is paid under a written law. She returns to the same job or a reasonably suitable one, gives written notice, and keeps her annual leave. A miscarriage in the third trimester or a stillbirth after twelve months of work gives six weeks on full pay.',
      status: 'draft',
    },
    keywords: ['maternity', 'pregnant', 'baby', 'birth', 'leave'],
  },
  {
    id: 'act-2019-s53',
    act: 'employment-code-2019',
    section: '53',
    heading: 'Notice for termination of contract of employment',
    text: `(1) An employee whose contract of employment is intended to be terminated is entitled to a period of notice, or compensation in lieu of notice, unless the employee is guilty of misconduct of a nature that it would be unreasonable to require the employer to continue the employment relationship.
(2) An employer shall, where the contract of employment does not provide for a period of notice, give—
(a) twenty-four hours for a contract of employment not exceeding one month;
(b) fourteen days for a contract of employment of more than one month but not exceeding three months; and
(c) thirty days for a contract of employment of more than three months, except that notice to terminate a contract of employment of more than six months shall be in writing.
(3) An employer shall not give a notice of termination—
(a) during a period of leave taken under this Act; or
(b) to run concurrently with any period of leave taken under this Act.
(4) An employer who does not give notice to an employee shall pay the employee the wages that the employee would have received if the employee had worked during the notice period.
(5) Where an employee refuses to work during the notice period under subsection (2), an employer may deduct, from any money due to the employee on termination, the amount that would have been due to the employee if the employee had worked during the notice period.
(6) Where an employer terminates a long-term contract of employment under this section, the employer shall pay the employee gratuity which is prorated according to the period of employment.`,
    sourceUrl: ACT_URL,
    sourceKind: 'third-party copy',
    summary: {
      text: 'An employee whose job is to end is entitled to notice, or pay instead of notice, unless the employee is guilty of misconduct serious enough that continuing would be unreasonable. Where the contract sets no notice, it is 24 hours for a contract of up to one month, 14 days for more than one month up to three months, and 30 days for more than three months. Notice for a contract of more than six months must be in writing. Notice cannot be given during leave. An employer who gives no notice pays the wages for the notice period.',
      status: 'draft',
    },
    keywords: ['notice', 'terminate', 'termination', 'dismiss', 'end the job'],
  },
  {
    id: 'act-2019-s66',
    act: 'employment-code-2019',
    section: '66',
    heading: 'When wages due and payable',
    text: `(1) Subject to subsections (3) and (4) an employer shall pay the wages of an employee—
(a) in the case of a monthly contract of employment, each month, from the last day of payment; 
(b) in the case of a fortnightly contract of employment from fortnight to fortnight, on the last day of each fortnight;
(c) in the case of a contract of employment from week to week, on the last day of each week;
(d) in the case of an employee employed for a task or piece work, on the completion of the task or piece work, except that where an employee is employed to do piece work, an employer may, with the consent of the employee, accumulate the wages due to the employee for the period not exceeding one month, as may be agreed by the parties;
(e) in the case of an employee employed to perform a journey, on the completion of the journey; or
(f) in any other case, in accordance with the terms of the contract of employment.
(2) The wages of an employee shall fall due and be paid at regular intervals not being later than the fifth day following the date on which they fall due under subsection (1).
(3) Despite subsection (2), in the case of an employee who is engaged on a contract of employment for payment of wages at a daily or an hourly rate, the employer may accumulate the wages for a period not exceeding one month with the consent of the employee except that an employer shall pay an employee on demand any accumulated wages due to the employee in the event of the contract of employment being terminated by either party to the contract.
(4) An employer shall on the termination of a contract of employment, pay an employee all wages additional to basic pay including overtime pay and allowances on the date of termination of the contract of employment.
(5) An employer who fails to comply with subsection (4) is liable to an administrative penalty.
(6) Subsections (1), (2) and (3) do not apply to the payment of an allowance or bonus where the allowance or bonus does not form part of any payment due under the contract of employment.`,
    sourceUrl: ACT_URL,
    sourceKind: 'third-party copy',
    summary: {
      text: 'Wages are paid each month, fortnight or week, or on finishing a task, depending on the contract. They are paid at regular intervals and not later than the fifth day after they fall due. When a job ends, the employer pays all wages on top of basic pay, including overtime and allowances, on the date it ends.',
      status: 'draft',
    },
    keywords: ['wages', 'pay day', 'payment', 'when to pay', 'late'],
  },
  {
    id: 'act-2019-s68',
    act: 'employment-code-2019',
    section: '68',
    heading: 'Authorised deductions',
    text: `(1) Despite any other provisions of this Code, an employer may make deductions from the wages payable to an employee in respect of—
(a) taxation and other deductions under a written law;
(b) contributions to any registered social security, medical or other fund or scheme to which the employee is required by law or has agreed in writing to contribute;
(c) any salary advance made to the employee by the employer on the terms agreed to by the employer and employee;
(d) any amount due to a third party to whom, on the terms consented to in writing by the employee or as required by a judgment of the Court, the employer has given assurance or security from any money owed to the employee by the employer;
(e) an amount paid to the employee in error, in excess of wages due to the employee;
(f) a reasonable amount for any damage done to, or loss of, any property lawfully owned by or in the custody of the employer, where the damage or loss is occasioned by  any deliberate or negligent action or omission on the employee’s part as proved through the employers disciplinary process; and
(g) an amount equal to any shortage of money or goods entrusted to the employee by the employer, which shortage arose through the employee’s negligence or dishonesty as proved through the employer’s disciplinary process.
(2) An employer shall remit a deduction made in respect of a contribution under subsection (1) to the fund or scheme in accordance with a written law.`,
    sourceUrl: ACT_URL,
    sourceKind: 'third-party copy',
    summary: {
      text: 'An employer may deduct only certain things from wages: taxes and other deductions under a written law, contributions to a fund or scheme the employee must or has agreed in writing to pay into, a salary advance on agreed terms, amounts due to a third party that the employee agreed to in writing, money paid by mistake, a reasonable amount for damage to or loss of property caused deliberately or by negligence, shown through the employer\'s disciplinary process, and a shortage caused by negligence or dishonesty, shown the same way. Contributions deducted must be passed on to the fund or scheme.',
      status: 'draft',
    },
    keywords: ['deduction', 'deduct', 'advance', 'broken', 'damage', 'loss', 'plate', 'salary advance'],
  },
  {
    id: 'act-2019-s69',
    act: 'employment-code-2019',
    section: '69',
    heading: 'Unauthorised deductions',
    text: `An employer shall not make any deductions from wages payable to an employee or any amount paid to the employee as an advance of wages in consideration of, or as a reward for, providing employment for the employee or for retaining that employee in employment.`,
    sourceUrl: ACT_URL,
    sourceKind: 'third-party copy',
    summary: {
      text: 'An employer may not take a deduction from wages, or an advance of wages, as a price or reward for giving the job or for keeping the employee in it.',
      status: 'draft',
    },
    keywords: ['deduction', 'deduct', 'advance', 'reward', 'job fee'],
  },
  {
    id: 'act-2019-s71',
    act: 'employment-code-2019',
    section: '71',
    heading: 'Record of wage payments to be kept by employer',
    text: `(1) An employer shall keep a record of the wages paid to each employee and of every deduction from the wages and the reason for the deduction.
(2) An employer shall, during normal working hours make the record under subsection (1) available for inspection by an authorised officer.`,
    sourceUrl: ACT_URL,
    sourceKind: 'third-party copy',
    summary: {
      text: 'An employer keeps a record of the wages paid to each employee and of every deduction and the reason for it. During normal working hours, the record is made available to an authorised officer who asks to inspect it.',
      status: 'draft',
    },
    keywords: ['record', 'records', 'payslip', 'wage record', 'inspection'],
  },
  {
    id: 'act-2019-s73',
    act: 'employment-code-2019',
    section: '73',
    heading: 'Payment of gratuity',
    text: `(1) An employer shall, at the end of a long-term contract period, pay an employee gratuity at a rate of not less than twenty-five percent of the employee’s basic pay earned during the contract period.
(2) Where an employee’s contract of employment is terminated in accordance with this Code, the employee shall be paid gratuity prorated in accordance with the period of employment. `,
    sourceUrl: ACT_URL,
    sourceKind: 'third-party copy',
    summary: {
      text: 'At the end of a long-term contract, the employer pays gratuity of not less than 25 percent of the basic pay earned during the contract. If the contract is ended under the Code, the gratuity is worked out for the time actually served.',
      status: 'draft',
    },
    keywords: ['gratuity', 'end of contract', 'bonus', 'twenty-five percent', '25%'],
  },
  {
    id: 'act-2019-s74',
    act: 'employment-code-2019',
    section: '74',
    heading: 'Hours of work',
    text: `(1) The normal days’ work of a full-time employee—
(a) shall consist of eight hours of actual work; and
(b) may begin on any day of the week, including a public holiday, where that employee works on a public holiday.
(2) An employer and an employee, other than a part-time employee, may agree that the employee works in excess of the stipulated hours without added remuneration if the number of hours covered in a week does not exceed forty-eight hours or a lesser number of hours that may be specified in a contract of employment or collective agreement.
(3) Where a casual employee, other than a part-time employee, has completed forty-eight hours of work or a lesser number of hours as specified in a contract of employment in less than six days in a week, the employer shall pay the employee six normal days basic wages in respect of that week.`,
    sourceUrl: ACT_URL,
    sourceKind: 'third-party copy',
    summary: {
      text: 'A normal working day for a full-time employee is eight hours of actual work. The employer and employee may agree to work longer without added pay, as long as the hours in a week do not go over 48 (or fewer, if the contract or a collective agreement says so). A casual employee who completes 48 hours (or the lower number in the contract) in fewer than six days in a week is paid six normal days\' basic wages for that week.',
      status: 'draft',
    },
    keywords: ['hours', 'hours of work', 'working day', 'eight hours', '48 hours', 'overtime'],
  },
  {
    id: 'act-2019-s75',
    act: 'employment-code-2019',
    section: '75',
    heading: 'Over time',
    text: `(1) Subject to subsection (2), an employer shall pay an employee who works in excess of forty-eight hours in a week, one and half times the employee’s hourly rate of pay.
(2) An employer shall pay a watchperson or guard who works in excess of sixty hours a week one and half times the watchperson’s or guard’s hourly rate of pay.
(3) An employer shall pay an employee who works on a public holiday or on a weekly rest day, where the public holiday or weekly rest day does not form part of the employee’s normal working week, double the employee’s hourly rate of pay.
(4) An employer shall, in calculating the hourly rate of pay in a month, divide the actual amount received by the employee in basic wages for that month—
(a) by two hundred and eight hours for a full-time employee, other than a watchperson or guard; and
(b) by two hundred and forty hours for a full-time watchperson or guard.`,
    sourceUrl: ACT_URL,
    sourceKind: 'third-party copy',
    summary: {
      text: 'Holiday pay is in subsection (3): an employee who works on a public holiday or on a weekly rest day that is not part of the normal working week is paid double the hourly rate. Under subsection (4), the hourly rate is the month\'s basic wages divided by 208 hours for a full-time employee, or by 240 hours for a full-time watchperson or guard. Work over 48 hours a week is paid at one and a half times the hourly rate (over 60 hours for a watchperson or guard).',
      status: 'draft',
    },
    keywords: ['holiday pay', 'public holiday', 'overtime', 'double', 'hourly rate', '208', '240', 'guard', 'watchperson'],
  },
  {
    id: 'act-2019-s76',
    act: 'employment-code-2019',
    section: '76',
    heading: 'Weekly rest',
    text: `(1) An employee is entitled to a rest day of at least twenty-four consecutive hours in every period of seven consecutive days.
(2) The weekly rest day under subsection (1) shall be any day in respect of which the employee is not required to work under the employee’s contract of employment. `,
    sourceUrl: ACT_URL,
    sourceKind: 'third-party copy',
    summary: {
      text: 'An employee is entitled to a rest day of at least 24 consecutive hours in every seven days. It can be any day the employee is not required to work under the contract.',
      status: 'draft',
    },
    keywords: ['rest day', 'weekly rest', 'day off', 'twenty-four hours'],
  },
  {
    id: 'si-49-2023-p4',
    act: 'si-49-2023',
    section: 'para 4',
    heading: 'Wages',
    text: `(1) The minimum wage for a domestic worker, excluding an amount paid in lieu of rations, shall not be less than five Kwacha and twenty nine ngwee (K5.29) per hour or one thousand, one hundred Kwacha (K1,100.00) per month.
(2) A domestic worker shall, where the domestic worker was in receipt of a wage in excess of the minimum wage prior to the commencement of this Order, retain the wage on the commencement of this Order.
(3) A domestic worker shall be paid wages at regular intervals as follows—
(a) in the case of a monthly paid domestic worker, on the last day of each month; and
(b) in the case of a domestic worker who is employed to perform a task, on completion of the task.
`,
    sourceUrl: SI_49_URL,
    sourceKind: 'third-party copy',
    summary: {
      text: 'The minimum wage for a domestic worker is K5.29 an hour or K1,100.00 a month, not counting any amount paid in place of rations. A worker who was paid more than the minimum before 1 January 2024 keeps that wage. A monthly paid worker is paid on the last day of each month, and a worker engaged to do a task is paid when the task is finished.',
      status: 'draft',
    },
    keywords: ['minimum wage', 'wages', 'K1,100', 'K5.29', 'rations', 'last day of the month', 'domestic worker'],
  },
  {
    id: 'si-49-2023-p5',
    act: 'si-49-2023',
    section: 'para 5',
    heading: 'Separation package',
    text: `(1) A domestic worker shall, where a domestic worker's contract of employment is terminated, be entitled to separation benefits of not less than one month's basic pay for every two completed years of service and any other dues.
(2) Despite subparagraph (1), a domestic worker shall not be entitled to both separation benefits and gratuity.
`,
    sourceUrl: SI_49_URL,
    sourceKind: 'third-party copy',
    summary: {
      text: 'When a domestic worker\'s contract ends, the worker is entitled to separation benefits of at least one month\'s basic pay for every two completed years of service, and any other dues. A worker cannot have both separation benefits and gratuity.',
      status: 'draft',
    },
    keywords: ['separation', 'separation benefits', 'termination', 'end of contract', 'gratuity', 'two years'],
  },
  {
    id: 'si-49-2023-p6',
    act: 'si-49-2023',
    section: 'para 6',
    heading: 'Transport allowance',
    text: `A domestic worker who resides beyond a three kilometre radius from the place of work shall be paid a monthly allowance of two hundred Kwacha (K200.00) for transport expenses unless the employer provides transport for that domestic worker.
`,
    sourceUrl: SI_49_URL,
    sourceKind: 'third-party copy',
    summary: {
      text: 'A domestic worker who lives more than three kilometres from the place of work is paid K200.00 a month for transport, unless the employer provides transport.',
      status: 'draft',
    },
    keywords: ['transport', 'transport allowance', 'K200', '3 km', 'three kilometre', 'distance'],
  },
];

/** Common questions. Each points to the section that answers it. */
export const LAW_QUESTIONS: readonly LawQuestion[] = [
  { text: 'How much leave?', entryId: 'act-2019-s36' },
  { text: 'Can I deduct for a broken plate?', entryId: 'act-2019-s68' },
  { text: 'How much notice?', entryId: 'act-2019-s53' },
  { text: 'Do I pay more on a public holiday?', entryId: 'act-2019-s75', focus: '(3)' },
];
