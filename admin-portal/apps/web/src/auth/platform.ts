/**
 * Phones and installed apps sign in by redirect: popups are blocked or lost when a home-screen
 * app hands the sign-in to another browser. Desktop browsers keep the popup.
 */
export function prefersRedirectSignIn(env: {
  standalone: boolean;
  coarsePointer: boolean;
  userAgent: string;
}): boolean {
  return env.standalone || env.coarsePointer || /iPhone|iPad|iPod|Android/i.test(env.userAgent);
}

export function browserPrefersRedirectSignIn(): boolean {
  return prefersRedirectSignIn({
    standalone:
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as { standalone?: boolean }).standalone === true,
    coarsePointer: window.matchMedia('(pointer: coarse)').matches,
    userAgent: navigator.userAgent,
  });
}
