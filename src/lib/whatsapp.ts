// WhatsApp links. They carry text only: no phone number is ever an input, so none can be stored or sent.
import { copy } from './copy';

/** `https://wa.me/?text=...`. The employer chooses the chat inside WhatsApp. */
export const waLink = (text: string): string => `https://wa.me/?text=${encodeURIComponent(text)}`;

/** The first word of a name, or a neutral word when there is none. */
export function firstNameOf(name: string): string {
  const first = name.trim().split(/\s+/)[0];
  return first ? first : copy.whatsapp.fallbackName;
}

export function advanceMessage(args: { workerName: string; amountNgwee: number; dateGiven: string; repayPerMonthNgwee?: number | null }): string {
  return copy.whatsapp.advance(firstNameOf(args.workerName), args.amountNgwee, args.dateGiven, args.repayPerMonthNgwee);
}

export function shareMessage(args: { workerName: string; month: string; link: string; expiresOn: string }): string {
  return copy.whatsapp.share(firstNameOf(args.workerName), args.month, args.link, args.expiresOn);
}
