/**
 * The website's stylesheet, written out from the apps' data: each app's inks by day and at night,
 * where its form and its pieces lie, which screen its phone shows. One file for both languages and
 * both themes; nothing here is set inline, so the page's policy can refuse every inline style.
 *
 * The page is one scene at a time (`body[data-scene]`, set by the script from the part crossing the
 * middle of the window): the scene gives the ground its ink, shows its app's form, pieces and screen,
 * and colours the suite's sign. Without the script the page reads whole on the home's ground.
 *
 * Drawn for a phone's frame budget: no filter anywhere, the ground a few still layers that never
 * repaint as the page scrolls, a scene's colour changed on the one layer that holds it (never through
 * an inherited property, which restyles the whole page on every frame of its transition), and what
 * loops only while its scene is in view.
 */
import { SITE_APPS, INK, NIGHT_INK, PAPER, inks, type SiteApp } from './apps';
import { HOOKS } from './art';
import { LOCALES } from './copy';

const DAY = `--ink:${INK};--muted:#5A574E;--paper:#F8F5E6;--action:#A75C2A;--on-action:#F9F4ED;--link:#8C491A;--hair:rgba(32,30,29,.14);--outline:rgba(32,30,29,.22);--slip:#2E2B25;--home-top:#F4F0E2;--home-bottom:#E8D9B5;--grain:.9;--speck:.2;--glow:.5;--lift:0 4px 10px rgba(46,43,37,.12),0 14px 30px rgba(46,43,37,.14);color-scheme:light`;
const NIGHT = `--ink:#F9F4ED;--muted:#B4B0AC;--paper:#34312E;--action:#F6A06B;--on-action:${NIGHT_INK};--link:#FFC6A5;--hair:rgba(249,244,237,.13);--outline:rgba(249,244,237,.19);--slip:#44403D;--home-top:#292725;--home-bottom:#11100F;--grain:.5;--speck:.5;--glow:.1;--lift:0 6px 20px rgba(0,0,0,.6);color-scheme:dark`;
/** How each card of the deck leans on a narrow screen, in the suite's order. */
const TILTS = [-3, 2, -1.5, 2.5, -2.5, 1.5, -2, 3];
/** The angle between two cards of the hand on a wide window. */
const FAN_STEP = 5.8;

const each = (rule: (app: SiteApp, index: number) => string): string => SITE_APPS.map(rule).join('\n');
const scenes = (rest: string): string => SITE_APPS.map(app => `body[data-scene='${app.key}'] ${rest.replaceAll('$', app.key)}`).join(',');

export function styles(): string {
  return `
@font-face{font-family:Signika;src:url(signika-variable.woff2) format('woff2');font-weight:300 700;font-display:swap}
:root{${DAY};--on-slip:#F9F4ED;--on-slip-muted:#C0B6A5;--slip-action:#BFE08A;--out:cubic-bezier(.05,.7,.1,1);--spring:cubic-bezier(.42,1.67,.21,.9);--side:clamp(20px,5vw,72px)}
:root[data-theme='dark']{${NIGHT}}
*{box-sizing:border-box}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%;overflow-x:clip;scroll-padding-top:72px}
body{margin:0;overflow-x:clip;font-family:Signika,ui-sans-serif,system-ui,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased;--g-top:var(--home-top);--g-bottom:var(--home-bottom);--logo:#A75C2A;--btn:var(--action);--on-btn:var(--on-action)}
${each(app => {
  const ink = inks(app.seed);
  return `body[data-scene='${app.key}']{--g-top:${ink.light.field};--g-bottom:${ink.light.field}}[data-theme='dark'] body[data-scene='${app.key}']{--g-top:${ink.dark.field};--g-bottom:${ink.dark.field}}
body[data-scene='${app.key}'],body[data-scene='home'][data-card='${app.key}']{--logo:${ink.light.logo}}[data-theme='dark'] body[data-scene='${app.key}'],[data-theme='dark'] body[data-scene='home'][data-card='${app.key}']{--logo:${ink.dark.logo}}`;
})}
body:not([data-scene='home']){--muted:color-mix(in srgb,var(--ink) 76%,transparent);--btn:var(--ink);--on-btn:var(--g-top);--hair:color-mix(in srgb,var(--ink) 18%,transparent)}
::selection{background:var(--ink);color:var(--g-top)}
.defs{position:absolute;width:0;height:0}
/* The ground: the scene's ink, a grainy shade rising from one corner and a grainy light from the other.
   Still layers of their own: scrolling never paints them again, and a scene only fades its colour. */
.ground{position:fixed;inset:0;z-index:-1;background-color:var(--g-top);transition:background-color .6s ease;contain:strict}
.ground i{position:absolute;inset:0}
/* Three layers in all: the scene's colour (a flat fill, cheap to fade), the home's gradient (fades by opacity alone), and the textures, drawn once into a layer of their own. */
.ground .home{background:linear-gradient(var(--home-top),var(--home-bottom));transition:opacity .6s ease;will-change:opacity}
.ground .tex{will-change:transform}
body:not([data-scene='home']) .ground .home{opacity:0}
.ground .shade{background:radial-gradient(90% 90% at 104% 108%,rgba(0,0,0,.62),transparent 78%);opacity:var(--speck);-webkit-mask:url(speck.png) 0 0/256px 256px;mask:url(speck.png) 0 0/256px 256px}
.ground .light{background:radial-gradient(80% 80% at -6% -10%,rgba(255,255,255,.6),transparent 85%);opacity:var(--glow);-webkit-mask:url(speck.png) 128px 64px/256px 256px;mask:url(speck.png) 128px 64px/256px 256px}
.ground .tex::after{content:'';position:absolute;inset:0;background:url(ground-grain.png) 0 0/256px 256px;opacity:var(--grain)}
p,h1,h2,h3,ul,ol,figure{margin:0;padding:0}ul,ol{list-style:none}a{color:inherit;text-decoration:none}
button{font:inherit;color:inherit}
a:focus-visible,button:focus-visible,summary:focus-visible,pre:focus-visible{outline:2px solid var(--ink);outline-offset:4px;border-radius:8px}
/* The way past the bar, for the keyboard: shown only once it is reached. */
.skip{position:fixed;left:var(--side);top:14px;z-index:20;padding:10px 18px;border-radius:12px;background:var(--ink);color:var(--g-top);font-weight:600;transform:translateY(-160%);transition:transform .25s var(--out)}
.skip:focus-visible{transform:none;outline-color:var(--ink)}
.glyph{width:24px;height:24px;display:block;flex:none}
.icon{display:block;flex:none}
.sheet{border-radius:var(--r)}
@supports (corner-shape:squircle){.sheet{corner-shape:squircle;border-radius:calc(var(--r)*1.7)}}
/* The inks of a drawing: its app's deep and pale tones, paper, ink, a second ink, and the ground showing through. */
svg .a{fill:var(--a)}svg .b{fill:var(--b)}svg .p{fill:var(--p)}svg .k{fill:var(--k)}svg .pop{fill:var(--pop)}svg .f{fill:var(--f)}
svg .sa,svg .sb,svg .sk,svg .sp,svg .sf,svg .nk,svg .hand{fill:none;stroke-linecap:round}
svg .sa{stroke:var(--a)}svg .sb{stroke:var(--b)}svg .sk,svg .nk,svg .hand{stroke:var(--k)}svg .sp{stroke:var(--p)}svg .sf{stroke:var(--f)}
svg .ga{color:var(--a)}svg .gk{color:var(--k)}svg .gp{color:var(--p)}
svg .o2{opacity:.2}svg .o3{opacity:.32}svg .o5{opacity:.55}
svg text{font-family:Signika,sans-serif}
${each(app => {
  const ink = inks(app.seed);
  return `.art-${app.key}{--a:${ink.light.a};--b:${ink.light.b};--p:${PAPER};--k:${INK};--pop:${app.pop};--f:${ink.light.field}}[data-theme='dark'] .apps .art-${app.key}{--a:${ink.dark.a};--b:${ink.dark.b};--f:${ink.dark.field}}`;
})}

/* The bar: nothing but its controls at the page's top; once content runs under it, the ground's own slice and one hairline. */
.bar{position:fixed;inset:0 0 auto;z-index:10;height:72px;padding:0 var(--side);display:flex;align-items:center;gap:24px}
.bar::before,.bar::after{content:'';position:absolute;inset:0;z-index:-1;opacity:0;transition:opacity .3s,background-color .6s ease}
.bar::before{background-color:var(--g-top);border-bottom:1px solid var(--hair)}
.bar::after{background:url(ground-grain.png) 0 0/256px 256px}
.scrolled .bar::before{opacity:1}.scrolled .bar::after{opacity:var(--grain)}
.brand{display:flex;align-items:center;gap:11px;font-weight:700;font-size:23px;letter-spacing:-.4px}
/* The suite's sign: its tile takes the deep ink of the app in view, its chain is always paper. */
.logo{width:40px;height:40px;display:block}
.logo-tile{fill:var(--logo);transition:fill .5s ease}.logo-chain{stroke:${PAPER}}
/* The broken link's halves hang from their hooks, unevenly: swung there from the closed link as the page opens, a little lower under the pointer. */
.logo-l,.logo-r{transform-box:view-box;transition:transform .6s var(--spring)}
.logo-l{transform-origin:${HOOKS.left.x}px ${HOOKS.left.y}px;transform:rotate(${HOOKS.left.droop}deg)}
.logo-r{transform-origin:${HOOKS.right.x}px ${HOOKS.right.y}px;transform:rotate(${HOOKS.right.droop}deg)}
.brand:hover .logo-l{transform:rotate(${HOOKS.left.droop + 7}deg)}.brand:hover .logo-r{transform:rotate(${HOOKS.right.droop - 5}deg)}
@keyframes hang{0%,35%{transform:none}}
.logo-l{animation:hang 1.3s var(--spring) backwards}.logo-r{animation:hang 1.5s var(--spring) .08s backwards}
.logo-spark{transform-box:fill-box;transform-origin:50% 100%;transition:transform .5s var(--spring)}
.brand:hover .logo-spark{transform:scale(1.25)}
@keyframes spark{0%,55%{opacity:0;transform:scale(.2)}}
.logo-spark{animation:spark 1.5s var(--spring) backwards}
.bar nav{display:flex;gap:clamp(18px,2.2vw,32px);margin-left:auto;font-size:16px;font-weight:500;color:var(--muted)}
.bar nav a{padding:10px 0}
.bar nav a:hover,.lang:hover{color:var(--ink)}
.lang{font-size:15px;font-weight:600;color:var(--muted)}
.theme{width:44px;height:44px;display:grid;place-items:center;background:none;border:0;border-radius:13px;cursor:pointer;color:var(--ink)}
.theme:hover{background:var(--hair)}
.theme .moon,[data-theme='dark'] .theme .sun{display:none}[data-theme='dark'] .theme .moon{display:block}
.btn{--r:14px;display:inline-flex;align-items:center;gap:10px;height:56px;padding:0 28px;font-weight:600;font-size:18px;white-space:nowrap;background:var(--btn);color:var(--on-btn);transition:transform .35s var(--spring),background-color .5s,color .5s}
.btn:hover{transform:scale(1.04) rotate(-1.2deg)}
.btn:active{transform:scale(.96)}
.bar .btn{--r:12px;height:42px;padding:0 18px;font-size:15px}
.btn .short{display:none}
.more{display:inline-flex;align-items:center;gap:8px;font-weight:600;font-size:18px;color:var(--link)}
.more .glyph,.btn .glyph{width:20px;height:20px;transition:transform .25s var(--out)}
.more:hover .glyph,.btn:hover .glyph{transform:translateX(4px)}

/* The opening: the sentence names what you stop leasing, app by app, and the suite stands under it as a hand of cards.
   The cards run past the window's foot and end on their own cut edges a little further down: no straight line under them. */
.hero{position:relative;min-height:100vh;min-height:100svh;display:flex;flex-direction:column;align-items:center;text-align:center;padding:clamp(104px,15vh,160px) var(--side) 0}
h1{font-size:clamp(44px,7.6vw,112px);font-weight:700;letter-spacing:-.04em;line-height:1}
.line{display:flex;justify-content:center;align-items:center;gap:.2em;margin-top:.06em}
.swap{position:relative;display:inline-block;height:1.16em;padding:0 .2em;white-space:nowrap;color:var(--on-action);background:var(--chip-ink,var(--action));border-radius:.17em;transform:rotate(-2.5deg);transition:width .5s var(--out),color .45s ease,background-color .45s ease}
@supports (corner-shape:squircle){.swap{corner-shape:squircle;border-radius:.3em}}
.words{position:absolute;inset:0;overflow:hidden}
.word{display:block;position:relative;line-height:1.1;transition:transform .5s var(--out),opacity .3s ease}
.swap:not(.live) .words{position:relative}
.swap.live .word{position:absolute;left:.2em;top:0}
.word.before{transform:translateY(70%);opacity:0}.word.after{transform:translateY(-70%);opacity:0}
${SITE_APPS.map(app => `.swap[data-app='${app.key}']{--chip-ink:${inks(app.seed).light.field};color:${INK}}`).join('')}
.hero .sub{margin-top:clamp(18px,3vh,30px);font-size:clamp(18px,1.7vw,24px);line-height:1.42;color:var(--muted)}
.actions{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:16px 28px;margin-top:clamp(22px,3.2vh,34px)}
/* What a visitor checks before anything else, under the two ways in. */
.facts{display:flex;flex-wrap:wrap;justify-content:center;gap:6px 22px;margin-top:clamp(16px,2.4vh,24px);font-size:15px;font-weight:500;color:var(--muted)}
.facts li{display:flex;align-items:center;gap:6px}
.facts .glyph{width:18px;height:18px;color:var(--link)}
.tiles{position:relative;align-self:stretch;margin-top:auto}
/* A card is its app's colour, clipped to its own corners: the drawing inside ends where the card does. */
.tile{--r:0deg;position:relative;display:block;overflow:hidden;border-radius:30px;background:var(--f);text-align:left;color:${INK}}
@supports (corner-shape:squircle){.tile{corner-shape:squircle;border-radius:52px}}
.tile-art{position:absolute;inset:0}
.tile .form{position:absolute;left:-18%;top:40%;width:150%;transition:transform .8s var(--spring)}
.tile .piece{position:absolute;left:28%;top:30%;width:64%;transform:rotate(9deg);transition:transform .7s var(--spring)}
.tile .piece svg{display:block;width:100%;height:auto}
.tile .piece .live{position:absolute;inset:0}
.tile .who{position:relative;display:flex;align-items:center;gap:10px;font-weight:650;letter-spacing:-.01em;white-space:nowrap}
.tile .icon{height:auto;aspect-ratio:1}
.tile .was{position:relative;display:block;margin-top:6px;font-weight:500;opacity:0;transform:translateY(6px);transition:opacity .25s,transform .4s var(--out)}
.tile:hover .was,.tile:focus-visible .was,.tile.up .was{opacity:.8;transform:none}
.tile:hover .form,.tile.up .form{transform:rotate(-6deg) scale(1.06)}
.tile:hover .piece,.tile.up .piece{transform:translateY(-12%) rotate(-3deg) scale(1.06)}
/* On a wide window the suite is held as a hand: the cards fanned on an arc round a point far below,
   each overlapping the one before by the same step, so the hand keeps its width however wide the
   window grows. Everything is measured from one card's width, itself bounded by the window's width
   and height. The card the sentence names slides up out of the hand along its own lean. */
@media (min-width:921px){
  .tiles{--w:clamp(118px,min(13.4vw,24vh),214px);--pivot:calc(var(--w) * 7.6);height:calc(var(--w) * 1.62);padding-top:clamp(36px,6vh,72px);box-sizing:content-box}
  .tile{position:absolute;left:50%;top:clamp(36px,6vh,72px);width:var(--w);height:calc(var(--w) * 1.34);margin-left:calc(var(--w) / -2);padding:calc(var(--w) * .1) calc(var(--w) * .1) 0;transform-origin:50% var(--pivot);transform:rotate(var(--a)) translateY(var(--y,0px));transition:transform .6s var(--spring);box-shadow:-6px 2px 14px rgba(46,43,37,.12)}
  [data-theme='dark'] .tile{box-shadow:-8px 2px 18px rgba(0,0,0,.42)}
  .tile .who{gap:calc(var(--w) * .045);font-size:max(14px,calc(var(--w) * .094))}
  .tile .icon{width:max(18px,calc(var(--w) * .15))}
  .tile .was{font-size:max(13px,calc(var(--w) * .066))}
  .tile:hover,.tile:focus-visible,.tile.up{--y:calc(var(--w) * -.2);z-index:9}
${SITE_APPS.map((_, index) => `  .tile:nth-child(${index + 1}){--a:${((index - (SITE_APPS.length - 1) / 2) * FAN_STEP).toFixed(2)}deg;animation-delay:${200 + index * 55}ms}`).join('\n')}
  /* The hand opens from a stack: every card dealt from the middle out to its place on the arc. */
  @keyframes fan{from{transform:rotate(0deg) translateY(calc(var(--w) * .5))}}
  .tile{animation:fan 1s var(--spring) backwards}
}
@keyframes rise{from{opacity:0;transform:translateY(18px)}}
.hero h1,.hero .sub,.hero .actions,.hero .facts{animation:rise .6s var(--out) backwards}
.hero .sub{animation-delay:.08s}.hero .actions{animation-delay:.16s}.hero .facts{animation-delay:.24s}

/* The suite, app by app: the page takes the app's ink, the words scroll, the phone stays among its pieces. */
.apps{position:relative;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:clamp(24px,7vw,120px);max-width:1360px;margin:0 auto;padding:0 var(--side)}
.app{grid-column:1;position:relative;z-index:1;min-height:100vh;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;padding:112px 0 72px}
.app h2{font-size:clamp(64px,9.4vw,132px);font-weight:700;letter-spacing:-.04em;line-height:.92}
.l{display:inline-block}
.js .app h2 .l{opacity:0;transform:translateY(.42em) rotate(9deg);transition:opacity .3s ease,transform .7s var(--spring)}
.js .app.in h2 .l{opacity:1;transform:none}
${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(nth => `.js .app.in h2 .l:nth-child(${nth}){transition-delay:${(nth - 1) * 38}ms}`).join('')}
.instead{margin-top:16px;display:flex;align-items:center;gap:12px;font-size:19px;font-weight:500;color:var(--muted)}
.instead .icon{width:34px;height:34px}
.lead{margin-top:26px;max-width:20em;font-size:clamp(20px,1.9vw,27px);line-height:1.38;text-wrap:pretty}
.points{margin-top:30px;display:grid;gap:12px}
.points li{display:flex;align-items:center;gap:16px;font-size:18px;line-height:1.35}
.chip{--r:13px;width:46px;height:46px;display:grid;place-items:center;flex:none;background:var(--chip);color:var(--on-chip);transition:transform .4s var(--spring)}
.points li:hover .chip{transform:rotate(-8deg) scale(1.1)}
.app .btn{margin-top:36px;--btn:var(--ink);--on-btn:var(--a-field)}
.js .app>:not(h2){opacity:0;transform:translateY(22px);transition:opacity .5s var(--out),transform .6s var(--out)}
.js .app.in>:not(h2){opacity:1;transform:none}
${[2, 3, 4, 5, 6].map(nth => `.js .app.in>:nth-child(${nth}){transition-delay:${120 + (nth - 1) * 60}ms}`).join('')}
${each(app => {
  const ink = inks(app.seed);
  return `#${app.key}{--a-field:${ink.light.field};--chip:${ink.light.chip};--on-chip:${ink.light.onChip}}[data-theme='dark'] #${app.key}{--a-field:${ink.dark.field};--chip:${ink.dark.chip};--on-chip:${ink.dark.onChip}}`;
})}

.stage{z-index:0;grid-column:2;grid-row:1 / span ${SITE_APPS.length};position:sticky;top:0;height:100vh;align-self:start;display:grid;place-items:center;padding-top:72px;--f:var(--g-top)}
.scene{position:relative;width:min(100%,560px);height:min(80vh,760px);display:grid;place-items:center}
.clip{position:absolute;inset:0;clip-path:inset(-100vh -100vw -100vh -34%)}
.forms{position:absolute;inset:0}
/* The giant forms are printed, not drawn: the paper shows through their ink here and there. */
.form-big{position:absolute;opacity:0;transform:scale(.84) rotate(-18deg);transition:opacity .25s ease,transform .5s var(--out);-webkit-mask:url(tooth.png) 0 0/256px 256px;mask:url(tooth.png) 0 0/256px 256px}
${each(app => `.form-${app.key}{width:${app.formAt.size}%;left:${app.formAt.x}%;top:${app.formAt.y}%}
body[data-scene='${app.key}'] .form-${app.key}{opacity:.6;transform:none;transition:opacity .4s ease .05s,transform 1.1s var(--spring) .05s}`)}
.pc{position:absolute;z-index:1;opacity:0;visibility:hidden;pointer-events:none;transform:translate3d(0,40px,0) rotate(calc(var(--rot) + 16deg)) scale(.7);transition:opacity .2s ease,transform .4s var(--out),visibility 0s .4s}
.pc.front{z-index:3}
.pc>svg{display:block;width:100%;height:auto}
.pc>.live{position:absolute;inset:0}
.pc.d1{--d:8}.pc.d2{--d:14}.pc.d3{--d:22}.pc.d4{--d:32}
${SITE_APPS.flatMap(app =>
  app.pieces.map(
    (piece, index) => `.pc-${app.key}-${index}{left:${piece.x}%;top:${piece.y}%;width:${piece.width}%;--rot:${piece.turn}deg}
body[data-scene='${app.key}'] .pc-${app.key}-${index}{opacity:1;visibility:visible;transform:rotate(var(--rot));transition:opacity .3s ease ${160 + index * 90}ms,transform .9s var(--spring) ${160 + index * 90}ms,visibility 0s}`,
  ),
).join('\n')}
@keyframes bob{from{translate:0 -5px}to{translate:0 6px}}
/* The scroll carries the scene's form and pieces, each by its depth: animations on the sections' view
   timelines, which the compositor plays as the page scrolls, with no script and no restyle per frame.
   \`translate\` and \`rotate\` here, so the entrances keep \`transform\` to themselves. Without view
   timelines the scene simply holds still. */
@supports (animation-timeline:view()){
  .apps{timeline-scope:${SITE_APPS.map(app => `--${app.key}`).join(',')}}
  /* Only the scene in view moves: each animated element is a layer of its own for the GPU, so the six
     scenes out of sight carry none. */
  ${each(app => `#${app.key}{view-timeline:--${app.key} block}body[data-scene='${app.key}'] .form-${app.key}{animation:sway linear both;animation-timeline:--${app.key}}${[0, 1, 2].map(index => `body[data-scene='${app.key}'] .pc-${app.key}-${index}`).join(',')}{animation:drift linear both;animation-timeline:--${app.key}}`)}
  @keyframes sway{from{translate:0 40px;rotate:-5deg}to{translate:0 -40px;rotate:5deg}}
  @keyframes drift{from{translate:0 calc(var(--d) * 2.4px)}to{translate:0 calc(var(--d) * -2.4px)}}
}
/* Only the pieces in view float: a loop keeps running, and costing, on what cannot be seen. */
${scenes('.pc-$-0>svg')},${scenes('.pc-$-1>svg')},${scenes('.pc-$-2>svg')}{animation:bob 5s ease-in-out infinite alternate}.pc.d1>svg{animation-duration:7s}.pc.d3>svg{animation-duration:4.2s;animation-delay:-2s}.pc.d4>svg{animation-duration:6s;animation-delay:-1s}
/* What moves inside a drawing: the alarm's hands, the sun's rays, the news coming in, a tick and a line drawing themselves, a week's days. */
.hand{transform-box:view-box;transform-origin:120px 142px}
@keyframes turn{to{transform:rotate(360deg)}}
.hour{transform:rotate(-58deg)}.minute{transform:rotate(64deg)}
body[data-scene='clock'] .pc .minute,.tile:hover .minute,.tile.up .minute{animation:turn 5s linear infinite}
body[data-scene='clock'] .pc .hour,.tile:hover .hour,.tile.up .hour{animation:turn 60s linear infinite}
.rays{transform-box:view-box;transform-origin:200px 200px}
.tile:hover .rays,.tile.up .rays{animation:turn 40s linear infinite}
body[data-scene='clock'] .form-clock .rays{animation:turn 40s linear infinite}
@keyframes wave{0%{opacity:0;transform:scale(.86)}35%{opacity:1}100%{opacity:1;transform:none}}
.wave{transform-box:view-box;transform-origin:70px 330px}
body[data-scene='radar'] .wave{animation:wave 2.6s var(--out) infinite}
body[data-scene='radar'] .w1{animation-delay:.25s}body[data-scene='radar'] .w2{animation-delay:.5s}
.js .draw{stroke-dasharray:1;stroke-dashoffset:1}
${scenes('.form-$ .draw')},.js .tile .draw,.js .app-phone .draw{stroke-dashoffset:0;transition:stroke-dashoffset 1.1s var(--out) .3s}
.js .dot{transform-box:fill-box;transform-origin:center;transform:scale(.3);transition:transform .7s var(--spring)}
${scenes('.form-$ .dot')},.js .tile .dot,.js .app-phone .dot{transform:none}
${[0, 1, 2, 3, 4, 5, 6].map(day => `.n${day}{transition-delay:${150 + day * 70}ms}`).join('')}
@keyframes today{50%{transform:scale(1.12)}}
body[data-scene='agenda'] .n3{animation:today 2.4s ease-in-out 1.2s infinite}
/* The phone is sized by its screen, which keeps the capture's own proportions: nothing of the app is cropped. */
.phone{position:relative;z-index:2;width:calc(min(74vh,700px) * .4614);border-radius:calc(min(74vh,700px)*.064);padding:calc(min(74vh,700px)*.012);background:${INK};box-shadow:var(--lift)}
[data-theme='dark'] .phone{background:#0B0A0A;outline:1px solid rgba(249,244,237,.16)}
.screens{position:relative;aspect-ratio:1280/2856;border-radius:calc(min(74vh,700px)*.052);overflow:hidden;background:var(--paper)}
.screen{position:absolute;inset:0;background-size:cover;background-position:top;opacity:0;transform:translateY(24px) scale(.98);transition:opacity .35s ease,transform .5s var(--out)}
${each(app =>
  LOCALES.map(locale => {
    const at = locale === 'en' ? '' : `[lang='${locale}'] `;
    return `${at}.shot-${app.key}{background-image:url(../screens/${app.path}-light-${locale}.webp)}${at.trim()}[data-theme='dark'] .shot-${app.key}{background-image:url(../screens/${app.path}-dark-${locale}.webp)}`;
  }).join(''),
)}
${scenes(".screen[data-app='$']")},body[data-scene='home'] .screen[data-app='${SITE_APPS[0]!.key}'],html:not(.js) .screen[data-app='${SITE_APPS[0]!.key}']{opacity:1;transform:none}
.rail{position:fixed;right:clamp(10px,1.6vw,24px);top:50%;z-index:5;transform:translateY(-50%);display:grid;gap:4px;opacity:0;transition:opacity .3s}
body:not([data-scene='home']) .rail{opacity:1}
.rail a{display:grid;place-items:center;width:20px;height:20px}
.rail a::before{content:'';width:8px;height:8px;border-radius:4px;background:var(--ink);opacity:.32;transition:height .35s var(--spring),opacity .25s}
.rail a:hover::before{opacity:.7}
${scenes(".rail a[href='#$']::before")}{height:20px;opacity:1}
.app-phone{display:none}
@media (max-width:1240px){.pc:not(.front){display:none}}

/* On a phone and in a browser: the same app in a window and on the phone before it. */
.both{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:48px clamp(32px,6vw,96px);align-items:center}
.both h2{font-size:clamp(34px,4.2vw,60px)}
.say{margin-top:22px;max-width:24em;font-size:clamp(19px,1.7vw,23px);line-height:1.45;color:var(--muted);text-wrap:pretty}
.both .chip{color:${INK}}
.two{position:relative;padding:0 9% 7% 0}
.window{--r:20px;border-radius:20px;overflow:hidden;background:var(--paper);box-shadow:var(--lift);outline:1px solid var(--hair);transform:rotate(-1.2deg)}
.address{display:flex;align-items:center;gap:7px;height:40px;padding:0 16px;border-bottom:1px solid var(--hair);font-size:13px;color:var(--muted)}
.address i{width:10px;height:10px;border-radius:5px;background:var(--outline)}
.address span{margin:0 auto;padding:4px 16px;border-radius:9px;background:var(--hair)}
.wide{aspect-ratio:16/10;background-size:cover;background-position:top left}
.two .phone{position:absolute;right:0;bottom:0;height:auto;width:25%;border-radius:calc(var(--two,560px) * .034);padding:calc(var(--two,560px) * .006);transform:rotate(3deg)}
.two .screens{border-radius:calc(var(--two,560px) * .028)}
.two .screen{opacity:1;transform:none}
${LOCALES.map(locale => { const at = locale === 'en' ? '' : `[lang='${locale}'] `; return `${at}.wide{background-image:url(../screens/wide-${SITE_APPS[0]!.path}-light-${locale}.webp)}${at.trim()}[data-theme='dark'] .wide{background-image:url(../screens/wide-${SITE_APPS[0]!.path}-dark-${locale}.webp)}`; }).join('')}

/* The household: the faces at sign-in, a list two people share, a week where another is only busy. Three sheets laid down. */
.together{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);gap:48px clamp(32px,6vw,96px);align-items:center}
.together h2{font-size:clamp(34px,4.2vw,60px)}
.together .chip{color:${INK}}
.household{position:relative;min-height:clamp(460px,38vw,520px)}
.household>.sheet{--r:24px;position:absolute;background:var(--paper);box-shadow:var(--lift);outline:1px solid var(--hair)}
.household .who{left:0;top:0;width:min(64%,360px);padding:20px 22px 24px;transform:rotate(-3deg)}
.who p{font-size:15px;font-weight:600;color:var(--muted)}
.faces{margin-top:14px;display:flex;gap:clamp(12px,2vw,22px)}
.person{display:grid;justify-items:center;gap:8px;font-size:15px;font-weight:500}
.face{--r:17px;width:58px;height:58px;display:grid;place-items:center;font-size:23px;font-weight:700;color:${INK}}
.mini{--r:10px;width:30px;height:30px;display:grid;place-items:center;font-size:13px;font-weight:700;color:${INK};box-shadow:0 0 0 2px var(--paper)}
.household .shared{right:0;top:clamp(150px,34%,190px);width:min(68%,410px);padding:22px 24px 20px;transform:rotate(1.6deg);z-index:1}
.shared header{display:flex;align-items:center;justify-content:space-between;gap:12px}
.shared h3{font-size:clamp(19px,1.8vw,23px);font-weight:700;letter-spacing:-.01em}
.stack{display:flex;flex:none}.stack .mini+.mini{margin-left:-7px}
.shared ul{margin-top:16px;display:grid;gap:11px}
.shared li{display:flex;align-items:center;gap:12px;font-size:17px}
.box{width:22px;height:22px;border-radius:7px;border:2px solid var(--outline);display:grid;place-items:center;flex:none}
.box .glyph{width:16px;height:16px}
.shared .done{color:var(--muted);text-decoration:line-through}
.shared .done .box{background:var(--ink);border-color:var(--ink);color:var(--paper)}
.by{margin-top:18px;padding-top:14px;border-top:1px solid var(--hair);display:flex;align-items:center;gap:10px;font-size:14px;color:var(--muted)}
.by .glyph{width:20px;height:20px}
.household .busy{left:5%;bottom:4%;width:min(60%,340px);padding:14px 16px;display:flex;align-items:center;gap:10px;background:var(--slip);color:var(--on-slip);outline:none;transform:rotate(-1.5deg);z-index:2}
.busy .mini{box-shadow:none}
.slot{flex:1;padding:8px 12px;border-radius:10px;font-size:14px;font-weight:600;background:repeating-linear-gradient(-45deg,rgba(249,244,237,.18) 0 6px,rgba(249,244,237,.07) 6px 12px)}
.slot.later{flex:.75}

/* What it holds to: four lines. */
.band{max-width:1360px;margin:0 auto;padding:clamp(80px,12vh,136px) var(--side)}
/* Below the apps, each section is laid out and painted only near the window; its last size holds its place. */
.band,.foot{content-visibility:auto;contain-intrinsic-size:auto 900px}
.band>h2,.run h2,.both h2{font-size:clamp(40px,5.4vw,76px);font-weight:700;letter-spacing:-.035em;line-height:1;max-width:12em;text-wrap:balance}
.holds{margin-top:clamp(36px,6vh,64px);border-top:1px solid var(--outline)}
.holds li{display:grid;grid-template-columns:auto minmax(0,1fr) minmax(0,1.1fr);gap:16px 28px;align-items:center;padding:clamp(20px,3.2vh,32px) 0;border-bottom:1px solid var(--outline)}
.holds .chip{width:56px;height:56px;--r:16px;color:${INK}}
.holds li:hover .chip{transform:rotate(-8deg) scale(1.1)}
.holds h3{font-size:clamp(28px,3.4vw,46px);font-weight:700;letter-spacing:-.025em;line-height:1.05}
.holds p{font-size:19px;line-height:1.5;color:var(--muted);max-width:30em}
${SITE_APPS.map(app => `.ink-${app.key}{background:${inks(app.seed).light.field}}`).join('')}

/* The apps together: a note, the day it lands on, the alarm that rings with it; three sheets laid down along one thread. */
.linked{text-align:center;display:grid;justify-items:center}
.linked>h2{max-width:14em}
.linked .say{max-width:30em}
.thread{position:relative;width:100%;margin-top:clamp(40px,7vh,72px);display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(20px,3vw,48px);align-items:start;text-align:left}
.string{position:absolute;left:4%;right:4%;top:72px;width:92%;height:120px;overflow:visible}
.string path{fill:none;stroke:var(--outline);stroke-width:2.5;stroke-dasharray:2 9;stroke-linecap:round;vector-effect:non-scaling-stroke}
.step{position:relative;display:grid;gap:22px;justify-items:center}
.step>.sheet{--r:24px;width:min(100%,360px);min-height:212px;padding:22px 24px 24px;background:var(--paper);box-shadow:var(--lift);outline:1px solid var(--hair)}
.step:nth-child(2)>.sheet{transform:rotate(-2.2deg)}.step:nth-child(3)>.sheet{transform:rotate(1.4deg) translateY(18px)}.step:nth-child(4)>.sheet{transform:rotate(-1deg)}
.step h3{font-size:clamp(19px,1.7vw,22px);font-weight:700;letter-spacing:-.01em}
.note p{margin-top:12px;font-size:18px;line-height:1.75}
.ref{display:inline-flex;align-items:center;gap:5px;padding:1px 10px 1px 7px;border-radius:9px;font-weight:600;color:${INK};white-space:nowrap;line-height:1.5}
.ref .glyph{width:17px;height:17px}.ref b{font-weight:700;opacity:.7}
.day ul{margin-top:14px;display:grid;gap:10px}
.day li{display:flex;align-items:center;gap:11px;font-size:16px}
.day li>span:not(.box){flex:1;min-width:0}
.day li>.glyph{width:22px;height:22px;color:var(--muted)}
.day li .icon{width:24px;height:24px}
.day .box{width:20px;height:20px;border-radius:6px;margin:0 1px}
.day .event{padding:9px 12px;border-radius:12px;color:${INK};font-weight:600}
.day .event b{font-variant-numeric:tabular-nums}
.step>.ring{background:var(--slip);color:var(--on-slip);outline:none}
.ring .at{font-size:clamp(52px,5vw,68px);font-weight:700;letter-spacing:-.04em;line-height:1;font-variant-numeric:tabular-nums}
.ring .when{margin-top:10px;display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;font-size:16px;font-weight:600}
.ring .when span{display:inline-flex;align-items:center;gap:6px;font-weight:500;color:var(--on-slip-muted)}
.ring .when .glyph{width:19px;height:19px;color:var(--slip-action)}
.ring .today{margin-top:18px;padding-top:14px;border-top:1px solid rgba(249,244,237,.14);display:flex;align-items:center;gap:9px;font-size:15px;color:var(--on-slip-muted)}
.ring .today .glyph{width:19px;height:19px}
.cap{display:flex;align-items:center;gap:10px;max-width:19em;font-size:17px;line-height:1.35;font-weight:500}
.cap .icon{width:32px;height:32px}
.js .linked .step{opacity:0;transform:translateY(26px);transition:opacity .5s var(--out),transform .8s var(--spring)}
.js .linked.in .step{opacity:1;transform:none}
.js .linked.in .step:nth-child(3){transition-delay:.12s}.js .linked.in .step:nth-child(4){transition-delay:.24s}
.js .string path{stroke-dashoffset:200;transition:stroke-dashoffset 1.6s var(--out) .2s}.js .linked.in .string path{stroke-dashoffset:0}

/* Moving in: each source, the file it gives, and the app it goes to, along a dotted way. */
.move{display:grid;grid-template-columns:minmax(0,.85fr) minmax(0,1.15fr);gap:40px clamp(32px,6vw,96px);align-items:center}
.move h2{font-size:clamp(40px,5.4vw,76px);font-weight:700;letter-spacing:-.035em;line-height:1;max-width:9em;text-wrap:balance}
.move .say{max-width:21em}
.moves{border-top:1px solid var(--outline)}
.moves li{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(48px,1fr) auto;align-items:center;gap:18px;padding:18px 0;border-bottom:1px solid var(--outline)}
.src{display:grid;gap:2px}
.src b{font-size:clamp(19px,1.7vw,23px);font-weight:650;letter-spacing:-.01em}
.src span{font-size:15px;color:var(--muted)}
.way{position:relative;height:24px;display:flex;align-items:center;justify-content:flex-end;color:var(--muted)}
.way::before{content:'';position:absolute;left:0;right:14px;top:50%;border-top:2px dotted var(--outline)}
.way .glyph{position:relative;width:20px;height:20px}
.to{--r:14px;display:inline-flex;align-items:center;gap:10px;min-width:9.5em;padding:6px 14px 6px 6px;border-radius:14px;font-size:clamp(17px,1.5vw,20px);font-weight:650;transition:background-color .2s}
.to .icon{width:36px;height:36px}
.to:hover{background:var(--hair)}
.moves li:hover .way .glyph{transform:translateX(4px);transition:transform .25s var(--out)}

/* Run it: the steps, and the commands on the slip. */
.run{display:grid;grid-template-columns:minmax(0,.85fr) minmax(0,1.15fr);gap:40px clamp(32px,6vw,96px);align-items:start}
.steps{margin-top:36px;display:grid;gap:18px;counter-reset:step}
.steps li{display:flex;gap:16px;align-items:baseline;font-size:20px;line-height:1.4;counter-increment:step}
.steps li::before{content:counter(step);font-weight:700;font-variant-numeric:tabular-nums;color:var(--muted);width:1ch}
.run .actions{justify-content:flex-start;margin-top:40px}
.slip{min-width:0;--r:22px;background:var(--slip);color:var(--on-slip);box-shadow:var(--lift);padding:22px 26px 26px;overflow:hidden;transform:rotate(1.2deg)}
.slip header{display:flex;align-items:center;justify-content:space-between;gap:16px;margin:-8px -10px 10px 0;font-size:15px;color:var(--on-slip-muted)}
.slip button{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 12px;border-radius:12px;font-weight:600;font-size:15px;color:var(--slip-action);background:none;border:0;cursor:pointer;transition:background-color .2s}
.slip button:hover{background:rgba(249,244,237,.08)}
.slip button .glyph{width:18px;height:18px}
.slip button.done{color:var(--on-slip)}
.slip button:focus-visible,.slip pre:focus-visible{outline-color:var(--slip-action)}
html:not(.js) .slip button{display:none}
/* The commands keep their lines whole: a long address scrolls sideways rather than breaking where it would no longer paste. */
.slip pre{margin:0 -26px;padding:0 26px 6px;font:14px/1.75 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:pre;overflow-x:auto;scrollbar-width:thin;scrollbar-color:rgba(249,244,237,.28) transparent}
.slip pre::selection,.slip pre ::selection{background:var(--slip-action);color:var(--slip)}
.slip pre.runs-on{-webkit-mask-image:linear-gradient(to right,#000 calc(100% - 56px),transparent);mask-image:linear-gradient(to right,#000 calc(100% - 56px),transparent)}
.slip .dim{color:var(--on-slip-muted)}
.said{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
/* The questions asked before: the heading beside them, each answer opening in place. */
.faq{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:40px clamp(32px,6vw,96px);align-items:start}
.faq h2{font-size:clamp(40px,5.4vw,76px);font-weight:700;letter-spacing:-.035em;line-height:1;max-width:8em;text-wrap:balance}
.faq>div:first-child{position:sticky;top:120px}
.faq .say{max-width:18em}
.faq .more{margin-top:28px}
.questions{border-top:1px solid var(--outline)}
.questions details{border-bottom:1px solid var(--outline)}
.questions summary{display:flex;align-items:center;justify-content:space-between;gap:24px;padding:22px 0;cursor:pointer;list-style:none}
.questions summary::-webkit-details-marker{display:none}
.questions h3{font-size:clamp(20px,1.8vw,25px);font-weight:600;letter-spacing:-.01em;line-height:1.25}
.turn{--r:12px;width:40px;height:40px;display:grid;place-items:center;flex:none;border-radius:12px;background:var(--hair);transition:transform .4s var(--spring),background-color .2s}
.turn .glyph{width:20px;height:20px}
.questions summary:hover .turn{background:var(--outline)}
.questions details[open] .turn{transform:rotate(45deg)}
.questions details p{max-width:36em;padding:0 64px 26px 0;font-size:18px;line-height:1.55;color:var(--muted);text-wrap:pretty}
.questions details[open] p{animation:rise .4s var(--out)}
/* The close: the sign large, the name's promise, the two ways in. */
.close{display:grid;justify-items:center;text-align:center;padding-top:clamp(40px,8vh,96px)}
.close .logo{width:clamp(96px,10vw,136px);height:auto;aspect-ratio:1}
.close h2{margin-top:36px}.close p{margin-top:18px;font-size:clamp(18px,1.7vw,24px);line-height:1.42;color:var(--muted)}
.foot{max-width:1360px;margin:0 auto;padding:56px var(--side) 48px;border-top:1px solid var(--outline);font-size:15px;color:var(--muted)}
.foot-top{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1.1fr) repeat(2,minmax(0,1fr));gap:36px clamp(24px,4vw,64px);align-items:start}
.foot .brand{color:var(--ink);font-size:20px}.foot .logo{width:34px;height:34px}
.foot-brand p{margin-top:14px;font-size:17px;max-width:18em}
.foot nav{display:grid;justify-items:start;gap:2px;font-weight:500}
.foot nav p{margin-bottom:8px;font-weight:600;color:var(--ink)}
.foot nav a{padding:6px 0}
.foot-apps{grid-template-columns:repeat(2,auto);column-gap:28px}.foot-apps p{grid-column:1 / -1}
.version{font-variant-numeric:tabular-nums}.version:hover{color:var(--ink)}
.foot a:hover{color:var(--ink)}
.foot-end{display:flex;flex-wrap:wrap;align-items:center;gap:8px 28px;margin-top:48px;padding-top:24px;border-top:1px solid var(--hair)}
.foot-end .lang{margin-left:auto;padding:8px 0}
.author{color:var(--ink);font-weight:600;text-decoration:underline;text-decoration-color:var(--outline);text-underline-offset:3px;transition:text-decoration-color .2s}
.author:hover{text-decoration-color:currentColor}

@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}
::view-transition-old(root),::view-transition-new(root){animation-duration:.3s}
.flipping::view-transition-old(root),.flipping::view-transition-new(root){animation:none;mix-blend-mode:normal}
html{scrollbar-color:color-mix(in srgb,var(--ink) 28%,transparent) var(--home-top)}

@media (max-width:920px){
  .bar{gap:12px}.bar nav{display:none}.bar .lang{margin-left:auto}
  .hero{min-height:0;padding-bottom:0}
  /* The hand becomes a deck dealt across the screen: swiped one card at a time, the one in the middle
     standing up straight with its name and what it replaces, the others leaning back on each side. */
  .tiles{position:relative;align-self:stretch;height:auto;margin:0 calc(var(--side) * -1);padding:32px calc(50vw - min(34vw,150px)) 12px;display:flex;justify-content:flex-start;align-items:center;overflow-x:auto;overscroll-behavior-x:contain;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-tap-highlight-color:transparent}
  .tiles::-webkit-scrollbar{display:none}
  .tile{flex:0 0 min(68vw,300px);max-width:none;height:auto;aspect-ratio:4/5;margin:0 -7px;padding:22px 22px 0;scroll-snap-align:center;scroll-snap-stop:always;animation:none;transform:rotate(var(--r)) scale(.86);transition:transform .45s var(--spring)}
  .tile.up{--r:0deg;transform:none;z-index:2}
${SITE_APPS.map((_, index) => `  .tile:nth-child(${index + 1}){--r:${TILTS[index % TILTS.length]}deg}`).join('\n')}
  .tile .who{font-size:23px;gap:12px}.tile .icon{width:40px}
  .tile .was{font-size:16px;opacity:.8;transform:none}
  .tile .form{left:-16%;top:44%;width:148%}
  .tile .piece{left:30%;top:34%;width:60%}
  .apps{display:block}.stage,.rail{display:none}
  .app{min-height:100vh;min-height:100svh;padding:72px 0 64px;justify-content:flex-start}
  .app-phone{display:grid;place-items:center;position:relative;align-self:stretch;height:500px;margin-bottom:40px;--f:var(--a-field)}
  .app-phone .form-big{position:absolute;opacity:.6;transform:none;filter:none;width:118%;left:8%;top:6%}
  .app-phone .phone{width:217px;border-radius:30px;padding:6px;transform:none}.app-phone .screens{border-radius:25px}
  .app-phone .screen{opacity:1;transform:none}
  .both{grid-template-columns:1fr}.window{transform:none}
  .together{grid-template-columns:1fr}.household{min-height:560px}.household .busy{bottom:0}.household .who{width:min(84%,360px)}.household .shared{width:min(86%,410px)}.household .busy{width:min(76%,340px)}
  .holds li{grid-template-columns:auto minmax(0,1fr)}.holds p{grid-column:1 / -1}
  .band{padding-top:72px;padding-bottom:72px}
  .thread{grid-template-columns:1fr;gap:40px;max-width:420px}.string{display:none}.step:nth-child(3)>.sheet{transform:rotate(1.4deg)}
  .move{grid-template-columns:1fr}
  .moves li{grid-template-columns:minmax(0,1fr) auto;gap:6px 14px}.way{display:none}
  .foot-top{grid-template-columns:repeat(2,minmax(0,1fr))}.foot-apps{grid-column:1 / -1}
  .run,.faq{grid-template-columns:1fr}.slip{transform:none}.faq>div:first-child{position:static}
  .questions details p{padding-right:0}
  .foot-brand{grid-column:1 / -1}
  .foot-end .lang{margin-left:0}
}
@media (max-width:480px){.bar .btn{padding:0 14px}.bar .btn .long{display:none}.bar .btn .short{display:inline}.brand{font-size:21px}.bar{gap:10px}}
@media (prefers-reduced-motion:reduce){
  html{scroll-behavior:auto}
  *,*::before,*::after{animation:none!important}
  .js .app>*,.js .app h2 .l,.screen,.form-big,.pc,.tile,.tile .form,.tile .piece,.forms,.phone,.word,.btn,.chip,.js .dot,.logo-l,.logo-r{transition:opacity .3s ease!important}
  .js .app>*,.js .app h2 .l,.forms,.phone,.word,.btn,.chip,.tile .form,.tile .piece,.js .dot,.window,.js .linked .step{transform:none!important}
  .js .linked .step{transition:opacity .3s ease!important}.js .string path{stroke-dashoffset:0}
  .turn{transition:none}
  .form-big,.pc{animation:none!important}
  .js .draw{stroke-dashoffset:0}
}
`;
}
