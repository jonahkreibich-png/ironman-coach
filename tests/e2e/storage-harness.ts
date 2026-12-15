/* Isolierter Browser-Testtransport ohne TCP-Port: gebaute Assets + echter Worker
   mit synthetischem SQLite-D1 im Testprozess. Normaler E2E-Betrieb bleibt gleich. */
import {test as base, expect} from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import worker from '../../server/src/index';
// @ts-ignore
import {D1Shim} from '../../server/test/d1-shim.mjs';
const enabled=process.env.STAMIO_STORAGE_IN_PROCESS==='1';
const root=path.resolve('dist');
function database(){const db=new D1Shim();for(const name of fs.readdirSync('server/migrations').filter(x=>x.endsWith('.sql')).sort())db.execFile('server/migrations/'+name);return db;}
const types:any={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
/* Auftrag 53: Tests, die den Ladezustand selbst sehen wollen (verzögerter Start), warten nach page.goto nicht auf den fertigen Start */
const NO_WAIT=new WeakSet<any>();
export function noStartWait(page:any){NO_WAIT.add(page);}
export const test=base.extend<{memoryServer:any;memoryRoutes:void}>({
 /* Auftrag 51: „Seite verlassen?“ (beforeunload, solange die App noch speichert, store.ts) wie ein Mensch bestätigen. Abgelehnt (Playwright-
    Standard) bleibt page.goto in WebKit bis zum Zeitlimit hängen – unter Last (längeres Speichern) Ursache der 50–110-s-Seitenaufrufe.
    Andere Fenster (confirm, alert) weiter wie bisher ablehnen. Nur WebKit: in Chromium bricht das Bestätigen den Seitenaufruf ab
    (net::ERR_ABORTED), dort hing page.goto auch vorher nicht. */
 page:async({page,browserName},use)=>{
  if(browserName==='webkit')page.on('dialog',d=>(d.type()==='beforeunload'?d.accept():d.dismiss()).catch(()=>{}));
  /* Auftrag 53 (AK, Fehlerart T14): Vor jedem Seitenwechsel warten, bis die App fertig gespeichert hat (wie ein Mensch, der „Wird
     gespeichert“ abwartet). Sonst fragt sie „Seite verlassen?“ – unter Last dauert das Speichern länger, page.goto bzw. page.reload
     hingen dann bis zum Zeitlimit (Release 3.43: 29 von 42 Erst-Fehlschlägen, allein alle grün, meist in 0–3 s). Nur während
     „pending“, nicht bei Fehler oder Sperre (die prüfen eigene Tests). */
  const settle=async()=>{ if(!/^https?:/.test(page.url()))return; try{await page.waitForFunction(()=>{const e=document.getElementById('storage-status');return !e||e.dataset.status!=='pending';},null,{timeout:15000});}catch(e){/* weiter wie bisher */} };
  /* Auftrag 53 (AK, Fehlerart T15): nach dem Seitenaufruf warten, bis die App gestartet ist (bis 30 s, wie ein Mensch bei einem langsamen
     Handy). Unter CPU-Last (Logik-Tests und mehrere Browser gleichzeitig) dauerte der Start in WebKit über 10 s, „#app leer“ schlug dann
     nach 10 s fehl (Lauf mit Fremdlast: 8 von 55 Layout-Tests rot, ohne Last 55 grün, Start sonst unter 0,5 s). Ein Fehler beim Start
     (data-app-state="error") bleibt sichtbar; Tests, die den Ladezustand selbst prüfen, schalten das mit noStartWait(page) ab. */
  const started=async()=>{ if(NO_WAIT.has(page)||!/^https?:/.test(page.url()))return; try{await page.waitForFunction(()=>{const e=document.getElementById('app');return !e||e.dataset.appState!=='loading';},null,{timeout:30000});}catch(e){/* der Test meldet selbst, was fehlt */} };
  for(const k of ['goto','reload'] as const){const orig=(page as any)[k].bind(page);(page as any)[k]=async(...a:any[])=>{await settle();const r=await orig(...a);await started();return r;};}
  await use(page);
 },
 memoryServer:async({},use)=>{
  if(!enabled){await use(null);return;}
  const env:any={DB:database(),ALLOWED_ORIGINS:'http://localhost:4180',ALLOW_TEST_ROUTES:'1',TOKEN_KEY:'synthetic-in-process-storage-key-0123456789',PUBLIC_URL:'http://localhost:4180',SIGNUP_PER_IP:'100000',SIGNUP_PER_HOUR:'100000'};
  const handle=async(url:string,method='GET',body?:any,headers:any={})=>{
   const u=new URL(url,'http://localhost:4180');
   if(u.pathname==='/__reset'){env.DB.db.close();env.DB=database();return new Response(null,{status:204});}
   const req=new Request(u,{method,headers:{'Content-Type':'application/json',...headers},body:['GET','HEAD'].includes(method)?undefined:typeof body==='string'?body:JSON.stringify(body)});
   return worker.fetch(req,env,{waitUntil(){}});
  };
  await use({handle});env.DB.db.close();
 },
 request:async({request,memoryServer},use)=>{
  if(!memoryServer){await use(request);return;}
  const send=async(method:string,url:string,o:any={})=>{const r=await memoryServer.handle(url,method,o.data,o.headers);return {ok:()=>r.ok,status:()=>r.status,json:()=>r.clone().json(),text:()=>r.clone().text()};};
  await use({post:(url,o)=>send('POST',url,o),get:(url,o)=>send('GET',url,o)} as any);
 },
 memoryRoutes:[async({browser,memoryServer},use)=>{
  if(!memoryServer){await use();return;}
  const original=browser.newContext.bind(browser);
  (browser as any).newContext=async(options:any)=>{
   const context=await original(options);
   await context.route('**/*',async route=>{
    const r=route.request(),url=new URL(r.url());
    if(url.protocol==='blob:' || url.protocol==='data:')return route.continue();
    if(url.hostname!=='localhost')return route.abort();
    if(url.pathname.startsWith('/api/')){
     const response=await memoryServer.handle(url.href,r.method(),r.postData()??undefined,r.headers());
     return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    }
    const file=path.resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
    if(path.relative(root,file).startsWith('..'))return route.abort();
    const asset=fs.existsSync(file)&&fs.statSync(file).isFile()?file:path.join(root,'index.html');
    return route.fulfill({status:200,contentType:types[path.extname(asset)]||'application/octet-stream',body:fs.readFileSync(asset)});
   });
   return context;
  };
  try{await use();}finally{(browser as any).newContext=original;}
 },{auto:true}]
});
export {expect};
