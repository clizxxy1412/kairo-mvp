import { api } from '@/lib/api';
import { shareInvite } from '@/lib/share';
import { toast } from './kit';

export const invite = async () => {
  try {
    const how = await shareInvite();
    if (how) api.note('invite_sent');
    if (how === 'copied') toast('Invite link copied. Send it to a friend.');
  } catch (e) {
    toast(e as Error);
  }
};
