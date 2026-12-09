import { isStill } from "@/lib/use-still";

/**
 * Play the `animate-shake` utility on an element once (restarting it if it is mid-shake).
 * Use it only beside a visible error message: under reduced motion or `?static` it does
 * nothing, and the colour and text must still say what went wrong.
 */
export function shake(el: HTMLElement | null) {
  if (!el || isStill()) return;
  el.classList.remove("animate-shake");
  void el.offsetWidth; // restart the animation
  el.classList.add("animate-shake");
  el.addEventListener("animationend", () => el.classList.remove("animate-shake"), { once: true });
}
