import { waLink } from '@/lib/whatsapp';

export interface WhatsAppButtonProps {
  /** The message text. The link carries text only: no phone number is ever added. */
  message: string;
  label: string;
}

/** A link that opens WhatsApp with the message ready. The person chooses who to send it to inside WhatsApp. */
export function WhatsAppButton({ message, label }: WhatsAppButtonProps) {
  return (
    <a className="button" href={waLink(message)} target="_blank" rel="noopener noreferrer">
      {label}
    </a>
  );
}