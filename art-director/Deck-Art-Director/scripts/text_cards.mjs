// Regenerate the offline reference cards with the real presentation engine.
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import fs from 'node:fs';
import {withBrowser,sleep} from './edge.mjs';
const dir=fileURLToPath(new URL('../motion-library/text-presets/',import.meta.url));
await withBrowser(dir,async c=>{
 await c.send("Emulation.setDeviceMetricsOverride",{width:1680,height:900,deviceScaleFactor:1,mobile:false});
 await c.send("Page.navigate",{url:pathToFileURL(path.join(dir,'index.html')).href+"?capture"});
 for(let n=0;n<100;n++){
  if(await c.eval("!!window.captureCard"))break;
  await sleep(50)
 }
 const ids=await c.eval("Object.keys(DeckMotion.textPresets)");
 assert.equal(ids.length,10);
 const items=[];
 for(const id of ids){
   const info=await c.eval('captureCard('+JSON.stringify(id)+')');
   assert.deepEqual(info.final,["潮起之前","TIDE RISING","2026.08"]);
   assert.equal(new Set(info.frames).size,12);
   assert(await c.eval('document.querySelector("#sheet-grid").getBoundingClientRect().bottom < 900'));
   const {data}=await c.send('Page.captureScreenshot',{format:"png",fromSurface:true});
   fs.writeFileSync(path.join(dir,id+'.png'),Buffer.from(data,'base64'));
   items.push(info);
   console.log(id,info.seconds)
 }
 fs.writeFileSync(path.join(dir,"cards.json"),JSON.stringify({fps:60,items},null,2)+"\n");
 assert.equal(c.events.filter(x=>x.method==="Runtime.exceptionThrown").length,0);
});
