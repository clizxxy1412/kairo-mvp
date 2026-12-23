import { shareInvite } from '@/lib/share';
import { toast } from './kit';

export const invite = async () => {
  try {
    if ((await shareInvite()) === 'copied') toast('Invite link copied. Send it to a friend.');
  } catch (e) {
    toast(e as Error);
  }
};
