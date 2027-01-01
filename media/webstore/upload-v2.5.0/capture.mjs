import {spawn} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
const out=path.resolve('media/webstore/upload-v2.5.0');mkdirSync(out,{recursive:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const server=spawn(process.execPath,['media/social-2026-11-20/serve.mjs'],{stdio:'ignore'});
const chrome=spawn('/usr/bin/chromium',['--headless=new','--disable-gpu','--hide-scrollbars','--mute-audio','--remote-debugging-port=9369','--user-data-dir=/tmp/lod-store-250-'+Date.now(),'about:blank'],{stdio:'ignore'});
let ws;
try {
 let tab;for(let i=0;i<40;i++){try{tab=await(await fetch('http://127.0.0.1:9369/json/new?about:blank',{method:'PUT'})).json();break;}catch{await sleep(200);}}
 ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise(r=>ws.addEventListener('open',r));
 let id=0;const pending=new Map();ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result);}});
 const send=(method,params={})=>new Promise((resolve,reject)=>{pending.set(++id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
 await send('Page.enable');await send('Runtime.enable');await send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 const navigate=async url=>{await send('Page.navigate',{url:'http://127.0.0.1:9477'+url});await sleep(1400);};
 const shot=async name=>{const r=await send('Page.captureScreenshot',{format:'png',fromSurface:true});writeFileSync(path.join(out,name),Buffer.from(r.data,'base64'));console.log(name);};
 await navigate('/pages/flashcards.html?deck=today');
 const mode=async value=>{await evaluate(`(()=>{const m=document.querySelector('#mode-select');m.value=${JSON.stringify(value)};m.dispatchEvent(new Event('change',{bubbles:true}));})()`);await sleep(700);};
 await mode('cloze');
 await evaluate(`(()=>{const gaps=[...document.querySelectorAll('.ex-input')];if(!gaps.length||!gaps[0].dataset.expected)throw Error('No actual gap question');gaps.forEach(i=>i.value=i.dataset.expected);document.querySelector('.ex-submit').click();})()`);
 await shot('01-fill-the-gap-1280x800.png');
 await mode('plural');
 await evaluate(`(()=>{if(!document.querySelector('.exercise')?.textContent.includes('Plural'))throw Error('No plural exercise');document.querySelector('.ex-input').focus();})()`);
 await shot('02-write-the-plural-1280x800.png');
 await mode('gender');
 await evaluate(`(()=>{const b=document.querySelector('[data-gender="f"]');if(!b)throw Error('No gender question');b.click();})()`);
 await shot('03-gender-feedback-1280x800.png');
 await navigate('/pages/stats.html');await shot('04-progress-1280x800.png');
 await navigate('/pages/preview.html');
 await evaluate(`(()=>{const d=document.querySelector('iframe').contentDocument;d.querySelector('.lv-tag-add').click();})()`);await sleep(300);
 await evaluate(`(()=>{const d=document.querySelector('iframe').contentDocument;const i=d.querySelector('.lv-tag-input');i.value='Everyday';i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));})()`);await sleep(600);
 await evaluate(`document.querySelector('#open-decks').click()`);await sleep(400);
 await evaluate(`(()=>{const n=document.querySelector('#deck-name');n.value='Everyday words';n.dispatchEvent(new Event('input',{bubbles:true}));const t=document.querySelector('#deck-tag');t.value='Everyday';t.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await shot('05-tags-and-decks-1280x800.png');
}finally{ws?.close();chrome.kill();server.kill();}
