import type { InviteState } from './types';

/** Finds the code in whatever someone pasted: a whole link, a message with one in it, or the code itself. */
export function codeIn(text: string): string {
  const link = /\/add\/([a-z0-9]+)/i.exec(text);
  return (link ? link[1] : text.replace(/[^a-z0-9]/gi, '')).toLowerCase().slice(0, 40);
}

export const INVITE_PROBLEM: Record<Exclude<InviteState, 'ok'>, string> = {
  unknown: 'That code does not work. Check it, or ask your friend to send it again.',
  used_up: 'That invite has been used up. Ask for another one, or join the waitlist.',
  ended: 'That code has ended. Ask for another one, or join the waitlist.',
  wait: 'Too many tries. Wait 15 minutes and try again.',
};
