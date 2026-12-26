import { useLocalSearchParams } from 'expo-router';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Header, IconButton, T } from '@/ui/kit';
import { goBack } from '@/ui/nav';

const UPDATED = 'December 26, 2026';
const CONTACT = 'https://github.com/clizxxy1412/kairo-mvp/issues';

const PRIVACY: [string, string][] = [
    ['What Kairo keeps', 'Your email and password (stored scrambled, so nobody can read it), name, username, bio and profile photo. Your split, the days you trained, and the workouts you post. Your friends, props, comments, nudges, chat messages, and any reports or blocks you make.'],
    ['Who sees it', 'Workouts you post to friends are visible to people in your crew. A workout set to Only me stays yours, though your crew can still see that you trained that day. Chat messages are visible to the people in that chat. Anyone signed in can find your name, username, bio and photo, so they can add you. The Kairo team can look at stored content when that is needed to fix a problem or handle a report.'],
    ['What Kairo does not do', 'No ads, no selling your data, and no tracking you across other apps or sites. The camera is only used while you are on the filming screen, and Kairo does not record sound.'],
    ['Cookies and storage', 'Kairo saves your sign-in and any unfinished workout on your own device so they survive a reload. It does not use tracking cookies.'],
    ['Companies that run it', 'Supabase stores accounts, workouts and messages. GitHub hosts the website. Both see basic connection details, such as your IP address, when you use Kairo.'],
    ['Deleting your data', 'You can delete any workout, comment or message you made. Settings, then Delete account, erases your account and everything in it. Backups kept by our storage company can take a little longer to clear.'],
    ['Age', 'You need to be at least 13 to use Kairo.'],
    ['Questions', `Ask us at ${CONTACT}. That page is public, so leave out anything private.`],
];

const TERMS: [string, string][] = [
    ['Your account', 'You need to be at least 13. Keep your password to yourself; what happens on your account is on you.'],
    ['What you post', 'It stays yours. By posting, you let Kairo store it and show it to the people you chose to share it with, and nothing more.'],
    ['Filming at the gym', 'Follow your gym\'s rules, and do not post someone who has asked not to be filmed.'],
    ['Not allowed', 'Harassment, hate, threats, nudity, anything illegal, pretending to be someone else, or trying to break into Kairo or other accounts. You can report or block anyone in the app. We can remove content or close accounts that break these rules.'],
    ['Train smart', 'Kairo is not medical or coaching advice. You decide what is safe for you.'],
    ['The service', 'Kairo is free and still early. It comes as it is, and things may change, break or stop. As far as the law allows, we are not responsible for losses that come from using it.'],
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
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 0, paddingBottom: bottom + 32, gap: 8 }}>
        <T kind="small" dim>Last updated {UPDATED}</T>
        {(terms ? TERMS : PRIVACY).map(([heading, body]) => [
          <T key={heading} kind="heading" accessibilityRole="header" style={{ marginTop: 12 }}>{heading}</T>,
          <T key={`${heading} text`} selectable>{body}</T>,
        ])}
      </ScrollView>
    </>
  );
}
