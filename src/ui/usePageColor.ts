import { useEffect } from 'react';
import { Platform } from 'react-native';
import { color } from './theme';

/**
 * The browser paints its own strip under the page and behind its bars. While a
 * dark screen is open that strip has to be dark too, or it shows as a pale line.
 */
export function usePageColor(dark: boolean) {
  useEffect(() => {
    if (Platform.OS !== 'web' || !dark) return;
    const theme = document.querySelector('meta[name="theme-color"]');
    const paint = (c: string) => {
      document.documentElement.style.background = document.body.style.background = c;
      theme?.setAttribute('content', c);
    };
    paint(color.media);
    return () => paint(color.background);
  }, [dark]);
}
