import type { Ad, Post } from './types';

/** Posts between one ad and the next. */
export const AD_GAP = 8;

export type FeedItem = { key: string; post: Post; ad?: undefined } | { key: string; ad: Ad; post?: undefined };

/** Puts one ad after every eighth post, and none in a shorter feed. */
export const withAds = (posts: Post[], ads: Ad[] = []): FeedItem[] =>
  posts.flatMap((post, i): FeedItem[] => {
    const item = { key: post.id, post };
    const nth = (i + 1) / AD_GAP;
    return ads.length && Number.isInteger(nth) ? [item, { key: `ad${nth}`, ad: ads[(nth - 1) % ads.length] }] : [item];
  });
