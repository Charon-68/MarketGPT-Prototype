/**
 * Runs in <head> before first paint.
 * - `?static` (screenshots, demos): adds `static-motion` to <html>, which stops the CSS-only
 *   effects (collapsibles, shake, starfield fade). Motion's own animations are stopped by
 *   MotionGlobalConfig.skipAnimations in Providers.
 * - On the landing page's first visit per browser session it adds `wm-play`, which plays the
 *   nav wordmark's letter reveal in pure CSS, so there is no flash between server HTML and
 *   hydration. Skipped under reduced motion and `?static`. The class is removed after the
 *   reveal so client-side navigation back to "/" doesn't replay it.
 */
export const MOTION_BOOT_SCRIPT = `(function(){try{
var d=document.documentElement;
if(new URLSearchParams(location.search).has("static")){d.classList.add("static-motion");return;}
if(location.pathname!=="/")return;
if(sessionStorage.getItem("mg-wordmark"))return;
sessionStorage.setItem("mg-wordmark","1");
if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
d.classList.add("wm-play");
setTimeout(function(){d.classList.remove("wm-play")},1200);
}catch(e){}})();`;
