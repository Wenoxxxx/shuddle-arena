/** Reveal a theme change from the bottom-left corner, matching dashboard motion. */
export function revealThemeChange(apply, transitioning) {
  if (transitioning.current) return;
  if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    apply();
    return;
  }

  transitioning.current = true;
  const transition = document.startViewTransition(apply);
  transition.ready.then(() => {
    const x = 0;
    const y = window.innerHeight;
    const radius = Math.hypot(window.innerWidth, window.innerHeight);
    document.documentElement.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 700, easing: 'cubic-bezier(.32,.72,0,1)', pseudoElement: '::view-transition-new(root)' },
    );
  }).catch(() => {
    // Transition may be skipped if document becomes hidden.
  });
  transition.finished.finally(() => { transitioning.current = false; });
}
