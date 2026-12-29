import { core } from './contribution-core.js';
const NO_CACHE = {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const INSERT = "INSERT INTO contributions(id,hash,kind,title,month,region,note,photo,photo_bytes,received,day,status)\n SELECT ?,?,?,?,?,?,?,?,?,?,?,'pending'\n WHERE (SELECT COUNT(*) FROM contributions)<800\n AND (SELECT COUNT(*) FROM contributions WHERE day=?)<100\n ON CONFLICT(id) DO NOTHING";
const MAX_BODY=core.MAX_BODY;
function json(payload,status=200,extra={}){return new Response(JSON.stringify(payload),{status,headers:{...NO_CACHE,'Content-Type':'application/json; charset=utf-8',...extra}});}
function cors(request,env){const o=request.headers.get('Origin');const permitted=(env.ALLOWED_ORIGINS||'').split(',').map(x=>x.trim()).filter(Boolean);return o&&permitted.includes(o)?{'Access-Control-Allow-Origin':o,'Vary':'Origin'}:null;}
async function bodyJSON(r,cap=MAX_BODY){if(!((r.headers.get('Content-Type')||'').split(';')[0]==='application/json'))throw Error('Use JSON.');const c=Number(r.headers.get('Content-Length')||0);if(c>cap||!r.body)throw Error('Submission is too large or missing.');const rd=r.body.getReader();let bytes=0;const chunks=[];try{for(;;){const x=await rd.read();if(x.done)break;bytes+=x.value.byteLength;if(bytes>cap){await rd.cancel();throw Error('Submission is too large.');}chunks.push(x.value);}}finally{rd.releaseLock();}const raw=new Uint8Array(bytes);let p=0;for(const x of chunks){raw.set(x,p);p+=x.byteLength;}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}
async function hash(s){const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return Array.from(new Uint8Array(h),b=>b.toString(16).padStart(2,'0')).join('');}
async function adminOK(r,env){const expected=env.MODERATOR_TOKEN;const actual=r.headers.get('Authorization')||'';if(!expected||expected.length<32||!actual.startsWith('Bearer ')||actual.length>512)return false;return await hash(actual.slice(7))===await hash(expected);}
function iso(){return new Date().toISOString();}
function deps(env){return {now:iso,hash,
 getReceipt:async id=>await env.DB.prepare('SELECT hash,status FROM contributions WHERE id=?').bind(id).first(),
 verifyChallenge:async token=>{if(!env.TURNSTILE_SECRET||!env.TURNSTILE_HOST||!token)return false;const r=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret:env.TURNSTILE_SECRET,response:token})});if(!r.ok)return false;const x=await r.json();return x.success===true&&x.hostname===env.TURNSTILE_HOST&&x.action==='goosebook_submit';},
 insertPending:async r=>{const result=await env.DB.prepare(INSERT).bind(r.id,r.hash,r.kind,r.title,r.month,r.region,r.note,r.photo,r.bytes,r.received,r.day,r.day).run();if(result.success&&result.meta.changes===1)return 'stored';const prior=await env.DB.prepare('SELECT id FROM contributions WHERE id=?').bind(r.id).first();return prior?'duplicate':'full';}
};}
const validId=x=>/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x||'');
const safeText=(x,n)=>typeof x==='string'&&x.length<=n;
export default {async fetch(request,env){
 const u=new URL(request.url),p=u.pathname,method=request.method,allowed=cors(request,env);const isPublicFeed=p==='/api/sightings'||/^\/api\/sightings\/[0-9a-f-]+\/photo$/.test(p);
 const cross=allowed||{};
 if(method==='OPTIONS'){if(!allowed)return new Response(null,{status:403,headers:NO_CACHE});return new Response(null,{status:204,headers:{...NO_CACHE,...allowed,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Max-Age':'600'}});}
 if(!allowed&&!isPublicFeed)return json({ok:false,message:'Origin not allowed.'},403);
 if(!env.DB)return json({ok:false,message:'Contribution storage unavailable.'},503,cross);
 try {
   if(p==='/api/contributions'&&method==='POST'){
     let raw;try{raw=await bodyJSON(request);}catch{return json({ok:false,message:'Invalid or oversized submission.'},400,cross);}
     const q=await core.submit(raw,deps(env));return json(q,q.code,cross);
   }
   if(method==='GET'&&/^\/api\/contributions\/[0-9a-f-]+\/status$/.test(p)){
     const id=p.split('/')[3]; if(!validId(id))return json({ok:false,message:'Receipt not found.'},404,cross);
     const row=await env.DB.prepare('SELECT status FROM contributions WHERE id=?').bind(id).first();
     if(!row)return json({ok:false,message:'Receipt not found.'},404,cross);
     return json({ok:true,status:row.status},200,cross); // no metadata, photo, owner identity or timestamps
   }
   if(p==='/api/moderation/pending'&&method==='GET'){
     if(!await adminOK(request,env))return json({ok:false,message:'Unauthorized.'},401,cross);
     const r=await env.DB.prepare("SELECT id,kind,title,month,region,note,photo,received FROM contributions WHERE status='pending' ORDER BY received LIMIT 5").all();
     return json({ok:true,pending:r.results},200,cross);
   }
   if(p==='/api/moderation/decision'&&method==='POST'){
     if(!await adminOK(request,env))return json({ok:false,message:'Unauthorized.'},401,cross);
     let d;try{d=await bodyJSON(request,4096);}catch{return json({ok:false,message:'Invalid decision.'},400,cross);}
     if(!validId(d?.id)||!['approved','rejected'].includes(d.decision))return json({ok:false,message:'Invalid decision.'},400,cross);
     let title='',note='',month='',region='';
     if(d.decision==='approved'){
       if(d.confirm!==true||!safeText(d.displayTitle,80)||!d.displayTitle.trim()||!safeText(d.displayNote,500)||!['','Victoria region','Greater Vancouver Island','British Columbia','Elsewhere'].includes(d.displayRegion)||typeof d.displayMonth!=='string'||d.displayMonth&&!/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(d.displayMonth))return json({ok:false,message:'Review and confirm public fields first.'},400,cross);
       title=d.displayTitle.trim();note=d.displayNote.trim();month=d.displayMonth;region=d.displayRegion;
     }
     const r=await env.DB.prepare("UPDATE contributions SET status=?,display_title=?,display_note=?,display_month=?,display_region=?,moderated=? WHERE id=? AND status='pending'").bind(d.decision,title,note,month,region,iso(),d.id).run();
     return r.meta.changes===1?json({ok:true,status:d.decision},200,cross):json({ok:false,message:'Not found or already decided.'},409,cross);
   }
   if(p==='/api/sightings'&&method==='GET'){
     const offset=Math.max(0,Math.min(800,Number.parseInt(u.searchParams.get('offset')||'0',10)||0));
     const r=await env.DB.prepare("SELECT id,kind,display_title AS title,display_note AS note,display_month AS month,display_region AS region,moderated FROM contributions WHERE status='approved' ORDER BY moderated DESC LIMIT 20 OFFSET ?").bind(offset).all();
     return json({ok:true,sightings:r.results},200,cross);
   }
   if(method==='GET'&&p.startsWith('/api/sightings/')&&p.endsWith('/photo')){
     const id=p.split('/')[3];if(!validId(id))return json({ok:false,message:'Not found.'},404,cross);
     const row=await env.DB.prepare("SELECT photo FROM contributions WHERE id=? AND status='approved'").bind(id).first();
     if(!row)return json({ok:false,message:'Not found.'},404,cross);
     const bytes=Uint8Array.from(atob(row.photo),c=>c.charCodeAt(0));return new Response(bytes,{status:200,headers:{...NO_CACHE,...cross,'Content-Type':'image/jpeg'}});
   }
   return json({ok:false,message:'Not found.'},404,cross);
 } catch{return json({ok:false,message:'Temporary service failure. Keep your photo and retry with the same receipt.'},503,cross);}
}};
