import { useLocalSearchParams } from 'expo-router';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { APP_NAME } from '@/lib/brand';
import { Header, IconButton, T } from '@/ui/kit';
import { goBack } from '@/ui/nav';
import { space } from '@/ui/theme';

const UPDATED = 'January 1, 2027';
const CONTACT = 'https://github.com/clizxxy1412/kairo-mvp/issues';

const PRIVACY: [string, string][] = [
    [`What ${APP_NAME} keeps`, 'Your email and password (stored scrambled, so nobody can read it), name, username, bio and profile photo. The clips you film, the days you filmed, and the workouts you post. Your time zone, so your streak follows your own days. If you set a weekly split before version 2, it is still stored but no longer shown. Your friends, props, comments, likes, nudges, chat messages, and any reports or blocks you make. When you last had the app open, unless you turn that off. Who invited you, or your email address if you join the waitlist. If you buy Premium: which plan, when it ends and the store\'s number for it, but never your card.'],
    ['Who sees it', `Workouts you post to friends are visible to people in your crew. Clips are only yours until you post the day they belong to. A workout set to Only me stays yours, though your crew can still see that you trained that day. Chat messages are visible to the people in that chat. If you have a creator account, a post you set to Public can be seen by anyone signed in, in Discover and on your profile. Comments on it, and who gave it props, are still only shown between friends. Anyone signed in can find your name, username, bio and photo, so they can add you. Friends can see when you are online, which you can turn off in Settings. A post that two people report is hidden until the team has looked at it. The ${APP_NAME} team can look at stored content when that is needed to fix a problem or handle a report.`],
    [`What ${APP_NAME} does not do`, `No selling your data, and no tracking you across other apps or sites. There are no ads today. If that changes, they will be clearly marked, everyone who sees ads will see the same ones, and nothing about you will go to the companies behind them. The camera is only used while you are on the filming screen, and ${APP_NAME} does not record sound.`],
    ['Counting how the app is used', `To see whether ${APP_NAME} is getting better, we count simple things once a day for each person: that you opened the app, sent an invite, looked at Premium, opened Discover, or saw or tapped an ad. To order Discover we use how new a post is, the props it gets, whether you saw it already, and the words you use for your own focus. Never anything about anyone\'s body. We also add up clips, daily videos, props and streaks. We never look at what is in your videos, captions, comments or messages for this. It stays in our own database and goes when you delete your account.`],
    ['Cookies and storage', `${APP_NAME} saves your sign-in and any clip that has not been uploaded on your own device so they survive a reload. It does not use tracking cookies.`],
    ['Companies that run it', `Supabase stores accounts, workouts and messages. GitHub hosts the website. If you buy Premium, Apple or Google takes the payment and tells us whether it is active. Supabase and GitHub see basic connection details, such as your IP address, when you use ${APP_NAME}. To stop people guessing invite codes, we keep a scrambled form of the address a wrong guess came from for about a day.`],
    ['Deleting your data', 'You can delete any workout, comment or message you made. Settings, then Delete account, erases your account and everything in it. Backups kept by our storage company can take a little longer to clear.'],
    ['Age', `You need to be at least 13 to use ${APP_NAME}.`],
    ['Questions', `Ask us at ${CONTACT}. That page is public, so leave out anything private.`],
];

const TERMS: [string, string][] = [
    ['Your account', 'You need to be at least 13. Keep your password to yourself; what happens on your account is on you.'],
    ['What you post', `It stays yours. By posting, you let ${APP_NAME} store it and show it to the people you chose to share it with, and nothing more.`],
    ['Filming at the gym', 'Follow your gym\'s rules, and do not post someone who has asked not to be filmed.'],
    ['Not allowed', `Harassment, hate, threats, nudity, anything illegal, pretending to be someone else, or trying to break into ${APP_NAME} or other accounts. You can report or block anyone in the app. Some words are refused outright. We review reports, and can remove content, pause posting or close accounts that break these rules.`],
    ['Creators', 'The team approves creator accounts, for adults with Premium, and can close them. If anyone paid you for a post or gave you something for it, you have to turn on Paid partnership. Public posts follow the same rules as the rest, and nothing about weight loss products or diet pills is allowed.'],
    ['Premium', 'Premium is an optional subscription, monthly or yearly, sold by the App Store or Google Play. The price and any free trial are shown before you pay. It renews by itself until you cancel, which you do in your store account at least 24 hours before it renews. After cancelling you keep it until the end of what you paid for. Refunds are decided by the store you bought it from. Deleting your account does not cancel it, so cancel in the store first.'],
    ['Train smart', `${APP_NAME} is not medical or coaching advice. You decide what is safe for you.`],
    ['The service', `${APP_NAME} is still early, and filming, your daily video, your friends' feed, comments, likes and your streak are free. It comes as it is, and things may change, break or stop. As far as the law allows, we are not responsible for losses that come from using it.`],
    ['Changes', 'If these terms change in a way that matters, the app will say so.'],
    ['Questions', `Ask us at ${CONTACT}. That page is public, so leave out anything private.`],
];

/**
 * /legal/privacy and /legal/terms, open to people who are not signed in. One
 * page with a parameter on purpose: the router opens a plain page that needs no
 * sign-in instead of the welcome screen.
 */
export default function Legal() {
  const terms = useLocalSearchParams<{ page: string }>().page === 'terms';
  const { bottom } = useSafeAreaInsets();
  return (
    <>
      <Header title={terms ? 'Terms' : 'Privacy policy'} left={<IconButton name="back" label="Back" onPress={goBack} />} />
      <ScrollView contentContainerStyle={{ padding: space.l, paddingTop: 0, paddingBottom: bottom + space.xxl, gap: space.s }}>
        <T kind="small" dim>Last updated {UPDATED}</T>
        {(terms ? TERMS : PRIVACY).map(([heading, body]) => [
          <T key={heading} kind="heading" accessibilityRole="header" style={{ marginTop: space.m }}>{heading}</T>,
          <T key={`${heading} text`} selectable>{body}</T>,
        ])}
      </ScrollView>
    </>
  );
}
