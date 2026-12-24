/* 王座与权杖 · 构建脚本
   1. 用 esbuild 压缩 data/engine/ui 与样式表（去注释、空白、语法糖与局部标识符）
   2. 将压缩后的 CSS/JS 以 gzip 打包并内联进单个 HTML，页面启动时用原生 DecompressionStream 解压执行
   3. 输出 index.html */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { transformSync } = require('esbuild');

const src = path.join(__dirname, 'src');
const read = f => fs.readFileSync(path.join(src, f), 'utf8');
const minify = (code, loader) => transformSync(code, {
  loader, minify: true, charset: 'utf8', target: 'es2020', legalComments: 'none'
}).code;

const css = minify(read('style.css'), 'css');
const data = minify(read('data.js'), 'js');
const engine = minify(read('engine.js'), 'js');
const ui = minify(read('ui.js'), 'js');
const js = [data, engine, ui].join('\n;');

const SPLIT = '\n/*__PAYLOAD_SPLIT__*/\n';
if (css.includes(SPLIT.trim()) || js.includes(SPLIT.trim())) throw new Error('split marker collision');

const payload = Buffer.from(css + SPLIT + js, 'utf8');
const gz = zlib.gzipSync(payload, { level: 9 });
const b64 = gz.toString('base64');

// 静态外壳：保留布局与元信息，去掉注释放置位
let html = read('index.html')
  .replace(/\s*<style>\/\*__CSS__\*\/<\/style>/, '')
  .replace(/\s*<script>\/\*__(?:DATA|ENGINE|UI)__\*\/<\/script>/g, '')
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/^[ \t]+/gm, '')
  .replace(/\n{2,}/g, '\n');

const loader = `<script>(function(){try{var b=Uint8Array.from(atob("${b64}"),function(c){return c.charCodeAt(0)});` +
  `new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).text().then(function(t){` +
  `var i=t.indexOf(${JSON.stringify(SPLIT)});var s=document.createElement("style");s.textContent=t.slice(0,i);document.head.appendChild(s);` +
  `var c=document.createElement("script");c.textContent=t.slice(i+${SPLIT.length});document.body.appendChild(c);` +
  `}).catch(function(e){console.error("boot failed",e)});}catch(e){console.error("boot failed",e)}})();</script>`;

html = html.replace('</body>', () => loader + '</body>');
const target = path.join(__dirname, 'index.html');
fs.writeFileSync(target, html, 'utf8');

const before = 599687; // V13 原始构建体积（字节）
const bytes = fs.statSync(target).size;
const pct = ((1 - bytes / before) * 100).toFixed(1);
console.log(`built ${target}`);
console.log(`raw css/js: ${(payload.length / 1024).toFixed(1)} KB -> gzip: ${(gz.length / 1024).toFixed(1)} KB -> final HTML: ${(bytes / 1024).toFixed(1)} KB (-${pct}% vs 599.7 KB)`);
