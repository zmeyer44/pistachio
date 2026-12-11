#!/usr/bin/env node
/**
 * A deterministic, self-contained "heavy site" for browser benchmarks. No network, no dependencies.
 *
 *   node server.mjs [--port 8787] [--latency 0] [--connect-delay 0] [--video /path/to/file.mp4] [--log /path/requests.log]
 *
 *   --latency ms        every response waits this long first (a stand-in for round-trip + server time)
 *   --connect-delay ms  the first bytes on every NEW TCP connection wait this long (a stand-in for the TCP+TLS handshake:
 *                       what preconnect saves). Per request: add `lat=<ms>` to any URL's query.
 *   --log file          one line per request: "<ms since start> <host> <url>" (to see what a blocker let through)
 *
 * Pages (all take ?n=<cards> &ads=0|1 &frames=<count> &churn=0|1 &seed=<int>):
 *   /feed      a video-site home: custom-element card grid with shadow DOM, lazy thumbnails, infinite scroll, live DOM
 *              churn, 8 scripts (~2.5 MB of JS that all runs), 3 style sheets, 10 API fetches, 12 third-party tracker
 *              scripts + pixels + beacons, 6 cross-site ad iframes (each with its own script, images, nested iframe)
 *   /watch     a video page: <video> (when --video is given), 400 comments, 60 related cards, same scripts and trackers
 *   /article   a news article: 40 images, 14 ad iframes between paragraphs, sticky header, trackers
 *   /light     a trivial page (control)
 *
 * Every page sets `document.documentElement.dataset.ready = "1"` and `performance.mark("bench-ready")` once its first
 * content is fully rendered (scripts run, API data in, two frames painted); read that, FCP, LCP and the load event.
 * `dataset.readyVia` says how it got there: "frame" (two animation frames ran) or "timer" (no frames came within 400 ms:
 * the page is hidden, occluded or throttled — its "ready" time then carries that wait and is not comparable).
 * `window.__bench` holds `{ cards, churns, longTasks, frames }` counters (frames: rAF timestamps of the last 600 frames).
 *
 * `__bench.shows` lists every pageshow as { t, persisted } and `__bench.vis` every visibilitychange as { t, state }
 * (t = performance.now()), so a back/forward-cache restore or a tab coming back into view can be timed after the fact.
 * GET /__drop closes the server's idle keep-alive connections (a "cold" run's fresh connections, in any browser).
 *
 * Changes (newest first; all backward compatible — no page, address or existing field changed):
 *   2026-12-09 scoreboard: __bench.shows / __bench.vis; the resource-timing buffer raised to 1000 entries (the feed
 *                          can pass Chromium's default 250); GET /__drop.
 *
 * Hosts. The top page should be loaded as http://127.0.0.1:<port>/feed . Sub-resources come from other hostnames on the
 * same port, which the browser must be told resolve here: GET /hosts prints the `--host-resolver-rules` value to pass
 * (works for Electron and Chrome). Trackers use REAL ad-tech hostnames (taboola, criteo, adnxs, …) over plain http, so
 * a real filter list blocks them and an unprotected browser loads them from this server.
 */
import { createServer } from "node:http";
import { createReadStream, statSync, appendFileSync } from "node:fs";

const args = process.argv.slice(2);
const arg = (name, fallback) => { const at = args.indexOf(`--${name}`); return at === -1 ? fallback : args[at + 1]; };
const PORT = Number(arg("port", "8787"));
const LATENCY = Number(arg("latency", "0"));
const CONNECT_DELAY = Number(arg("connect-delay", "0"));
const VIDEO = arg("video", null);
const LOG = arg("log", null);
const started = Date.now();

const STATIC = ["static.bench.test", "s2.bench.test"];
const IMG = ["img1.bench.test", "img2.bench.test", "img3.bench.test", "img4.bench.test"];
const API = "api.bench.test";
const FRAMES = ["frames.bench.test", "frames2.bench.test"];
const TRACKERS = [
  "cdn.taboola.com", "widgets.outbrain.com", "static.criteo.net", "ib.adnxs.com", "fastlane.rubiconproject.com",
  "ads.pubmatic.com", "c.amazon-adsystem.com", "secure.quantserve.com", "static.chartbeat.com",
  "sb.scorecardresearch.com", "z.moatads.com", "match.adsrvr.org",
];
const ALL_HOSTS = [...STATIC, ...IMG, API, ...FRAMES, ...TRACKERS];
const at = (host) => `http://${host}:${PORT}`;

function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
const WORDS = "quiet river amber signal northern harbor velvet copper lantern meadow orbit granite summit paper winter engine cobalt thread marble hollow".split(" ");
const phrase = (rand, count) => Array.from({ length: count }, () => WORDS[Math.floor(rand() * WORDS.length)]).join(" ");

/** ~kb kilobytes of functions that are all called once (so all are compiled), then `iters` rounds of arithmetic. */
function script(kb, iters, seed, tail = "") {
  const out = [`(function(){var acc=${seed};`];
  let size = 0;
  for (let i = 0; size < kb * 1024; i += 1) {
    const fn = `function f${i}(a,b){var x=a*${(i % 97) + 3}+b;for(var i=0;i<4;i++){x=(x*31+i+${i})%1000003}if(x%7===${i % 7}){x+=a>>1}return x}acc=f${i}(acc,${i});\n`;
    out.push(fn);
    size += fn.length;
  }
  out.push(`for(var k=0;k<${iters};k++){acc=(acc*1103515245+12345+k)%2147483647}window.__benchAcc=(window.__benchAcc||0)+acc;${tail}})();`);
  return out.join("");
}

function css(rules, seed) {
  const rand = rng(seed);
  const out = [];
  for (let i = 0; i < rules; i += 1) {
    out.push(`.c${seed}-${i} .t${i % 40} > .x${i % 13}:not(.off){color:hsl(${Math.floor(rand() * 360)} 40% 40%);margin:${i % 5}px;padding:${i % 3}px}`);
  }
  out.push(`*{box-sizing:border-box}body{margin:0;font:14px/1.4 -apple-system,sans-serif;background:#fafafa;color:#111}
header.top{position:sticky;top:0;z-index:5;height:56px;background:rgba(255,255,255,.9);backdrop-filter:blur(8px);display:flex;align-items:center;gap:16px;padding:0 16px;border-bottom:1px solid #ddd}
nav.side{position:fixed;top:56px;left:0;bottom:0;width:220px;overflow:auto;padding:8px;background:#fff}
nav.side a{display:block;padding:8px 12px;border-radius:8px;color:inherit;text-decoration:none}nav.side a:hover{background:#eee}
main{margin-left:220px;padding:16px}@media(max-width:900px){nav.side{display:none}main{margin-left:0}}
.chips{display:flex;gap:8px;overflow:hidden;margin-bottom:16px}.chips span{padding:6px 12px;border-radius:16px;background:#eee;white-space:nowrap}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px}
.ad{width:100%;height:250px;border:0;background:#eee;margin:12px 0}.shimmer{width:120px;height:4px;background:linear-gradient(90deg,#ddd,#999,#ddd);will-change:transform}
.comment{display:flex;gap:12px;padding:10px 0;border-bottom:1px solid #eee}.avatar{width:40px;height:40px;border-radius:50%;background:#ccd}
.watch{display:grid;grid-template-columns:minmax(0,1fr) 380px;gap:24px}@media(max-width:1000px){.watch{grid-template-columns:1fr}}
video{width:100%;aspect-ratio:16/9;background:#000;border-radius:12px}article{max-width:720px;margin:0 auto;font-size:18px;line-height:1.6}article img{width:100%;height:auto;border-radius:8px}`);
  return out.join("\n");
}

/** A 24-bit BMP (decoded by every browser) with a per-id gradient: real pixels to decode and raster, nothing to install. */
function bmp(id, width = 160, height = 90) {
  const row = Math.ceil((width * 3) / 4) * 4;
  const buffer = Buffer.alloc(54 + row * height);
  buffer.write("BM"); buffer.writeUInt32LE(buffer.length, 2); buffer.writeUInt32LE(54, 10); buffer.writeUInt32LE(40, 14);
  buffer.writeInt32LE(width, 18); buffer.writeInt32LE(height, 22); buffer.writeUInt16LE(1, 26); buffer.writeUInt16LE(24, 28);
  buffer.writeUInt32LE(row * height, 34);
  const r = (id * 53) % 256, g = (id * 101) % 256, b = (id * 197) % 256;
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const o = 54 + y * row + x * 3;
    buffer[o] = (b + x) & 255; buffer[o + 1] = (g + y * 2) & 255; buffer[o + 2] = (r + x + y) & 255;
  }
  return buffer;
}

const CLIENT = String.raw`
(function(){
  var q=new URLSearchParams(location.search), CFG=window.__cfg;
  var B=window.__bench={cards:0,churns:0,longTasks:0,frames:[],shows:[],vis:[]};
  try{performance.setResourceTimingBufferSize(1000)}catch(e){}
  addEventListener("pageshow",function(e){B.shows.push({t:performance.now(),persisted:e.persisted})});
  document.addEventListener("visibilitychange",function(){B.vis.push({t:performance.now(),state:document.visibilityState})});
  try{new PerformanceObserver(function(l){B.longTasks+=l.getEntries().length}).observe({type:"longtask",buffered:true})}catch(e){}
  (function loop(t){B.frames.push(t);if(B.frames.length>600)B.frames.shift();requestAnimationFrame(loop)})(performance.now());
  var seed=CFG.seed,rand=function(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  var W=CFG.words,phrase=function(n){var o=[];for(var i=0;i<n;i++)o.push(W[Math.floor(rand()*W.length)]);return o.join(" ")};
  customElements.define("bench-card",class extends HTMLElement{
    connectedCallback(){ if(this.shadowRoot)return; var id=+this.getAttribute("n"), r=this.attachShadow({mode:"open"});
      r.innerHTML='<style>:host{display:block;contain:content}a{color:inherit;text-decoration:none}.thumb{position:relative;aspect-ratio:16/9;border-radius:12px;overflow:hidden;background:#ddd}img{width:100%;height:100%;object-fit:cover;display:block}.len{position:absolute;right:6px;bottom:6px;background:rgba(0,0,0,.8);color:#fff;font-size:12px;padding:1px 4px;border-radius:4px}.row{display:flex;gap:10px;margin-top:10px}.av{width:36px;height:36px;border-radius:50%;background:hsl('+(id*37%360)+' 50% 70%);flex:none}h3{margin:0;font-size:15px;line-height:1.3}p{margin:2px 0;color:#666;font-size:13px}.badge{display:inline-block;background:#e33;color:#fff;border-radius:3px;font-size:11px;padding:0 4px}:host(.hot) h3{color:#b00}:host(:hover) .thumb{border-radius:0;transition:border-radius .2s}</style>'
       +'<a href="/watch?v='+id+'"><div class="thumb"><img loading="lazy" width="320" height="180" src="'+CFG.img[id%CFG.img.length]+'/img/'+id+'.bmp"><span class="len">'+(id%50)+':'+(10+id%49)+'</span></div><div class="row"><div class="av"></div><div><h3></h3><p class="ch"></p><p class="meta"></p></div></div></a>';
      r.querySelector("h3").textContent=phrase(8); r.querySelector(".ch").textContent=phrase(2); r.querySelector(".meta").textContent=(id*7%900)+"K views";
      B.cards++; }
  });
  window.__addCards=function(host,count){var f=document.createDocumentFragment();for(var i=0;i<count;i++){var c=document.createElement("bench-card");c.setAttribute("n",String(B.cards+i+1));c.className="c1-"+(i%50)+" t"+(i%40);f.appendChild(c)}host.appendChild(f)};
  function churn(){ var cards=document.querySelectorAll("bench-card"); if(!cards.length)return;
    for(var i=0;i<15;i++){var c=cards[Math.floor(rand()*cards.length)],r=c.shadowRoot;if(!r)continue;c.classList.toggle("hot");
      r.querySelector(".meta").textContent=Math.floor(rand()*900)+"K views";var b=r.querySelector(".badge");
      if(b)b.remove();else{b=document.createElement("span");b.className="badge";b.id="live-"+Math.floor(rand()*1e6);b.textContent="LIVE";r.querySelector(".ch").appendChild(b)}}
    var tick=document.getElementById("tick"); if(tick){var s=document.createElement("span");s.className="x"+(B.churns%13)+" c2-"+(B.churns%300);s.textContent=B.churns;tick.replaceChildren(s)}
    B.churns++; }
  function ready(){var done=false,fin=function(via){if(done)return;done=true;performance.mark("bench-ready");document.documentElement.dataset.readyVia=via;document.documentElement.dataset.ready="1"};
    requestAnimationFrame(function(){requestAnimationFrame(function(){fin("frame")})});setTimeout(function(){fin("timer")},400)}
  window.__ready=ready;
  window.__start=function(){
    var grid=document.querySelector(".grid"); if(grid){__addCards(grid,CFG.n);
      var s=document.getElementById("sentinel"); if(s) new IntersectionObserver(function(e){if(e[0].isIntersecting&&B.cards<CFG.n+600)__addCards(grid,30)},{rootMargin:"600px"}).observe(s);}
    var sh=document.querySelector(".shimmer"); if(sh){var t0=performance.now();(function a(t){sh.style.transform="translateX("+(Math.sin((t-t0)/300)*60)+"px)";requestAnimationFrame(a)})(t0)}
    if(CFG.churn) setInterval(churn,200);
    var jobs=[];for(var i=0;i<10;i++)jobs.push(fetch(CFG.api+"/api/data?i="+i).then(function(r){return r.json()}).then(function(d){var box=document.getElementById("api");if(box){var p=document.createElement("p");p.textContent=d.items.length+" "+d.items[0].t;box.appendChild(p)}}).catch(function(){}));
    Promise.all(jobs).then(ready);
  };
})();`;

const TRACKER_JS = (host, i) => `(function(){var x=0;for(var k=0;k<400000;k++){x=(x*31+k)%65521}
for(var p=0;p<2;p++){var im=new Image();im.src="${at(host)}/pixel/${i}-"+p+".bmp?x="+x}
try{navigator.sendBeacon("${at(host)}/beacon?i=${i}","x="+x)}catch(e){}
try{fetch("${at(host)}/collect?i=${i}",{method:"POST",mode:"no-cors",body:"x="+x}).catch(function(){})}catch(e){}
setInterval(function(){var im=new Image();im.src="${at(host)}/pixel/hb-${i}.bmp?t="+Date.now()},5000)})();`;

function head(title, cfg, ads) {
  const sheets = [0, 1, 2].map((i) => `<link rel="stylesheet" href="${at(STATIC[i % 2])}/css/site-${i}.css?rules=2500">`).join("");
  const config = `<script>window.__cfg=${JSON.stringify(cfg)}</script>`;
  const app = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<script defer src="${at(STATIC[i % 2])}/js/app-${i}.js?kb=${i === 0 ? 500 : 280}&it=${i < 2 ? 12000000 : 3000000}"></script>`).join("");
  const trackers = ads ? TRACKERS.map((host, i) => `<script async src="${at(host)}/tag/${i}.js"></script>`).join("") : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>${sheets}${config}<script>${CLIENT}</script>${app}${trackers}</head>`;
}
const adFrames = (count, ads) => (ads ? Array.from({ length: count }, (_, i) => `<iframe class="ad" loading="eager" src="${at(FRAMES[i % 2])}/frame/ad?i=${i}"></iframe>`) : []);
const boot = `<script defer src="${at(STATIC[0])}/js/boot.js"></script>`;

function page(path, query) {
  const n = Number(query.get("n") ?? 150);
  const ads = query.get("ads") !== "0";
  const frames = Number(query.get("frames") ?? (path === "/article" ? 14 : 6));
  const seed = Number(query.get("seed") ?? 7);
  const cfg = { n, seed, words: WORDS, img: IMG.map(at), api: at(API), churn: query.get("churn") !== "0" };
  const rand = rng(seed);
  const top = `<header class="top"><b>bench</b><input size="40" placeholder="Search"><div class="shimmer"></div><span id="tick"></span></header>`;
  const side = `<nav class="side">${Array.from({ length: 60 }, (_, i) => `<a href="/feed?seed=${i + 1}" class="t${i % 40}">${phrase(rand, 2)}</a>`).join("")}</nav>`;
  const iframes = adFrames(frames, ads);
  if (path === "/light") return `<!doctype html><html><head><meta charset="utf-8"><title>light</title></head><body><h1>light</h1><p>${phrase(rand, 40)}</p><a href="/feed">feed</a><script>(function(){var done=false,fin=function(via){if(done)return;done=true;performance.mark("bench-ready");document.documentElement.dataset.readyVia=via;document.documentElement.dataset.ready="1"};requestAnimationFrame(function(){requestAnimationFrame(function(){fin("frame")})});setTimeout(function(){fin("timer")},400)})()</script></body></html>`;
  if (path === "/feed") {
    return `${head("feed", cfg, ads)}<body class="c0-1">${top}${side}<main><div class="chips">${Array.from({ length: 24 }, () => `<span>${phrase(rand, 1)}</span>`).join("")}</div>${iframes.slice(0, 2).join("")}<div id="api"></div><div class="grid"></div><div id="sentinel"></div>${iframes.slice(2).join("")}</main>${boot}</body></html>`;
  }
  if (path === "/watch") {
    const video = VIDEO === null ? `<div style="aspect-ratio:16/9;background:#000;border-radius:12px"></div>` : `<video src="/media/video" controls muted autoplay loop playsinline></video>`;
    const comments = Array.from({ length: 400 }, (_, i) => `<div class="comment c1-${i % 90} t${i % 40}"><div class="avatar"></div><div><b>${phrase(rand, 2)}</b><p class="x${i % 13}">${phrase(rand, 30)}</p></div></div>`).join("");
    return `${head("watch", { ...cfg, n: 60 }, ads)}<body>${top}<main style="margin-left:0"><div class="watch"><div>${video}<h1>${phrase(rand, 9)}</h1><div id="api"></div>${iframes[0] ?? ""}${comments}</div><aside><div class="grid" style="grid-template-columns:1fr"></div>${iframes.slice(1).join("")}</aside></div></main>${boot}</body></html>`;
  }
  if (path === "/article") {
    const body = Array.from({ length: 40 }, (_, i) => `<p class="c2-${i} t${i % 40}">${phrase(rand, 90)}</p><img loading="lazy" width="640" height="360" src="${at(IMG[i % 4])}/img/${1000 + i}.bmp?w=640&h=360">${i % 3 === 0 ? (iframes[i / 3] ?? "") : ""}`).join("");
    return `${head("article", { ...cfg, n: 0 }, ads)}<body>${top}<main style="margin-left:0"><article><h1>${phrase(rand, 10)}</h1><div id="api"></div>${body}</article></main>${boot}</body></html>`;
  }
  return null;
}

function frameDoc(query) {
  const i = Number(query.get("i") ?? 0);
  const depth = Number(query.get("d") ?? 0);
  const host = FRAMES[(i + depth) % 2];
  const nested = depth < 1 ? `<iframe style="width:100%;height:60px;border:0" src="${at(FRAMES[(i + 1) % 2])}/frame/ad?i=${i}&d=${depth + 1}"></iframe>` : "";
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;font:12px sans-serif;overflow:hidden}.b{display:flex;gap:4px;align-items:center}img{width:120px;height:68px}#m{transition:transform .5s}</style></head><body><div class="b"><img src="${at(IMG[i % 4])}/img/${5000 + i * 3 + depth}.bmp"><img src="${at(IMG[(i + 1) % 4])}/img/${5001 + i * 3 + depth}.bmp"><div id="m" class="ad-slot adsbox">sponsored ${i}.${depth}</div></div>${nested}<script src="${at(host)}/js/ad-${i}-${depth}.js?kb=90&it=1500000"></script><script async src="${at(TRACKERS[i % TRACKERS.length])}/tag/f${i}.js"></script><script>var n=0;setInterval(function(){document.getElementById("m").style.transform="translateX("+((n++%2)*30)+"px)"},700)</script></body></html>`;
}

const TYPES = { js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", bmp: "image/bmp", html: "text/html; charset=utf-8", json: "application/json" };
const cache = new Map();
const memo = (key, make) => { let value = cache.get(key); if (value === undefined) { value = make(); cache.set(key, value); } return value; };

function respond(request, response) {
  const url = new URL(request.url, `http://${request.headers.host ?? "127.0.0.1"}`);
  const { pathname: path, searchParams: query } = url;
  if (LOG !== null) appendFileSync(LOG, `${Date.now() - started} ${url.host} ${request.url}\n`);
  const send = (status, type, body, cacheable = true) => {
    const etag = `"${path}${url.search}"`;
    if (cacheable && request.headers["if-none-match"] === etag) { response.writeHead(304, { etag, "cache-control": "max-age=3600" }); response.end(); return; }
    response.writeHead(status, {
      "content-type": type, "access-control-allow-origin": "*", "timing-allow-origin": "*",
      ...(cacheable ? { "cache-control": "max-age=3600", etag } : { "cache-control": "max-age=0, must-revalidate" }),
    });
    response.end(body);
  };
  if (path === "/__drop") { response.writeHead(204, { connection: "close" }); response.end(); setImmediate(() => server.closeIdleConnections()); return; }
  // (What this server was started with: a run that finds one already listening checks it is the one it asked for.)
  if (path === "/__settings") return send(200, TYPES.json, JSON.stringify({ latency: LATENCY, connectDelay: CONNECT_DELAY, video: VIDEO }), false);
  if (path === "/hosts") return send(200, "text/plain", ALL_HOSTS.map((host) => `MAP ${host} 127.0.0.1`).join(", "), false);
  if (path === "/media/video" && VIDEO !== null) {
    const size = statSync(VIDEO).size;
    const range = /bytes=(\d+)-(\d*)/.exec(request.headers.range ?? "");
    const start = range ? Number(range[1]) : 0;
    const end = range && range[2] !== "" ? Number(range[2]) : size - 1;
    response.writeHead(range ? 206 : 200, { "content-type": VIDEO.endsWith(".webm") ? "video/webm" : "video/mp4", "accept-ranges": "bytes", "content-length": end - start + 1, ...(range ? { "content-range": `bytes ${start}-${end}/${size}` } : {}) });
    createReadStream(VIDEO, { start, end }).pipe(response);
    return;
  }
  if (path === "/js/boot.js") return send(200, TYPES.js, "window.__start&&window.__start();");
  if (path.startsWith("/js/")) return send(200, TYPES.js, memo(path + url.search, () => script(Number(query.get("kb") ?? 100), Number(query.get("it") ?? 1000000), path.length * 7919)));
  if (path.startsWith("/css/")) return send(200, TYPES.css, memo(path + url.search, () => css(Number(query.get("rules") ?? 1000), Number(/(\d+)/.exec(path)?.[1] ?? 0))));
  if (path.startsWith("/img/") || path.startsWith("/pixel/")) {
    const id = Number(/(\d+)/.exec(path)?.[1] ?? 1);
    const w = Number(query.get("w") ?? (path.startsWith("/pixel/") ? 2 : 160)), h = Number(query.get("h") ?? (path.startsWith("/pixel/") ? 2 : 90));
    return send(200, TYPES.bmp, memo(`bmp${id}-${w}x${h}`, () => bmp(id, w, h)), path.startsWith("/img/"));
  }
  if (path.startsWith("/tag/")) return send(200, TYPES.js, TRACKER_JS(url.hostname, /\/tag\/(\w+)/.exec(path)?.[1] ?? "0"));
  if (path === "/beacon" || path === "/collect") { response.writeHead(204, { "access-control-allow-origin": "*" }); response.end(); return; }
  if (path === "/api/data") {
    const rand = rng(Number(query.get("i") ?? 0) + 99);
    return send(200, TYPES.json, JSON.stringify({ items: Array.from({ length: 300 }, (_, i) => ({ id: i, t: phrase(rand, 6), d: phrase(rand, 20) })) }), false);
  }
  if (path === "/frame/ad") return send(200, TYPES.html, frameDoc(query), false);
  const html = page(path === "/" ? "/feed" : path, query);
  if (html !== null) return send(200, TYPES.html, html, false);
  send(404, "text/plain", "not found", false);
}

// --connect-delay stands in for the handshake: it runs from the moment a socket connects, and the socket's first
// request waits only for what is left of it — so a socket opened ahead of the navigation (a preconnect) has paid it
// by the time the request comes, as a real handshake would have been.
const readyAt = new WeakMap();
const server = createServer((request, response) => {
  const own = Number(new URL(request.url, "http://x").searchParams.get("lat") ?? NaN);
  let wait = Number.isFinite(own) ? own : LATENCY;
  const ready = readyAt.get(request.socket);
  if (ready !== undefined) { readyAt.delete(request.socket); wait += Math.max(0, ready - Date.now()); }
  if (wait > 0) setTimeout(() => respond(request, response), wait);
  else respond(request, response);
});
server.on("connection", (socket) => { if (CONNECT_DELAY > 0) readyAt.set(socket, Date.now() + CONNECT_DELAY); });
server.keepAliveTimeout = 60_000;
server.listen(PORT, "127.0.0.1", () => console.log(`heavy site on http://127.0.0.1:${PORT}/feed  (latency ${LATENCY} ms, connect delay ${CONNECT_DELAY} ms)`));
