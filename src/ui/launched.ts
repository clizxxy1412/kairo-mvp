let tell: () => void;
/** Resolves once the opening animation is out of the way, so nothing plays behind it. */
export const launched = new Promise<void>((resolve) => (tell = resolve));
export const setLaunched = () => tell();
