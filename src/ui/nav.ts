import { router } from 'expo-router';

/** Back, or home when the page was opened directly from a link. */
export const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
export const openPerson = (id: string) => router.push({ pathname: '/u/[id]', params: { id } });
