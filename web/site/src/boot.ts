/**
 * The theme, before the page paints: the one this device chose here, else the system's. A script of
 * its own, loaded first, so no page flashes the other theme and the policy needs no inline script.
 * Written out as text: the build saves it as it is.
 */
export const THEME_KEY = 'unlease.site.theme';

export const BOOT = `(function(){var t=null;try{t=localStorage.getItem(${JSON.stringify(THEME_KEY)})}catch(e){}if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=t;document.documentElement.classList.add('js')})();\n`;
