export const core = (function makeCore(){
 const MAX_PHOTO=350_000, MAX_BODY=490_000, KINDS=["Bird or animal","Fungus","Plant","Tree","Other living thing"], REGIONS=["","Victoria region","Greater Vancouver Island","British Columbia","Elsewhere"];
 const fail=(code,message)=>({ok:false,code,message});
 function decodeBase64(s){
   if(typeof s!=="string"||s.length>466668||!(/^[A-Za-z0-9+/]+={0,2}$/).test(s)||s.length%4)throw Error("Choose a JPEG photo under 350 KB.");
   const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/",n=s.length/4*3-(s.endsWith("==")?2:s.endsWith("=")?1:0),out=new Uint8Array(n);
   for(let i=0,j=0;i<s.length;i+=4){let k=(alphabet.indexOf(s[i])<<18)|(alphabet.indexOf(s[i+1])<<12)|(Math.max(0,alphabet.indexOf(s[i+2]))<<6)|Math.max(0,alphabet.indexOf(s[i+3])); if(j<n)out[j++]=k>>16;if(j<n)out[j++]=k>>8;if(j<n)out[j++]=k;}
   if(n>MAX_PHOTO)throw Error("Photo exceeds 350 KB.");
   return out;
 }
 function validateJPEG(a){
   if(a.length<32||a[0]!==255||a[1]!==216)return false;
   let p=2,hasFrame=false,hasScan=false;
   while(p<a.length){
     if(a[p++]!==255)return false;
     let m=a[p++];while(m===255&&p<a.length)m=a[p++];
     if(m===217)return hasFrame&&hasScan&&p===a.length;
     if(m===0||p+2>a.length)return false;
     let len=a[p]*256+a[p+1],start=p+2,end=p+len;
     if(len<2||end>a.length)return false;
     if(m===224){if(len!==16||a[start]!==74||a[start+1]!==70||a[start+2]!==73||a[start+3]!==70||a[start+4]!==0||a[end-2]!==0||a[end-1]!==0)return false;}
     else if(m===192){if(len<11||hasFrame)return false;let h=a[start+1]*256+a[start+2],w=a[start+3]*256+a[start+4];if(!h||!w||h>1280||w>1280||a[start]!==8||a[start+5]!==3||len!==17)return false;hasFrame=true;}
     else if(m===218){
       if(!hasFrame||hasScan||len<8)return false;hasScan=true;p=end;
       while(p<a.length){
         if(a[p++]!==255)continue;
         if(p>=a.length)return false;let b=a[p++];while(b===255&&p<a.length)b=a[p++];
         if(b===0||(b>=208&&b<=215))continue;
         if(b===217)return p===a.length;
         return false;
       }
       return false;
     } else if(![219,196,221].includes(m))return false; // reject metadata, comments, unsupported scans
     p=end;
   }
   return false;
 }
 function validate(raw){
   if(!raw||typeof raw!=="object"||Array.isArray(raw))return fail(400,"Invalid submission.");
   if(Object.keys(raw).some(k=>!["id","kind","title","month","region","note","consent","photo","challenge"].includes(k)))return fail(400,"Unexpected fields.");
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(raw.id||""))return fail(400,"Invalid receipt identifier.");
   if(!KINDS.includes(raw.kind)||!REGIONS.includes(raw.region)||raw.consent!==true)return fail(400,"Select category, broad region and consent.");
   if(typeof raw.month!=="string"||raw.month&&!/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(raw.month))return fail(400,"Invalid observation month.");
   if(typeof raw.title!=="string"||raw.title.length>80||typeof raw.note!=="string"||raw.note.length>500)return fail(400,"Keep text short.");
   if(typeof raw.challenge!=="string"||raw.challenge.length>2048)return fail(400,"Invalid verification token.");
   try {const jpeg=decodeBase64(raw.photo);if(!validateJPEG(jpeg))return fail(400,"Use a metadata-free baseline JPEG under 1280 px.");return {ok:true,record:{id:raw.id,kind:raw.kind,title:raw.title.trim()||"Unidentified",month:raw.month,region:raw.region,note:raw.note.trim(),photo:raw.photo,bytes:jpeg.length}};}catch(e){return fail(400,e.message);}
 }
 async function submit(raw,deps){
   const v=validate(raw);if(!v.ok)return v;
   const r=v.record,hash=await deps.hash(JSON.stringify(r)),receipt=await deps.getReceipt(r.id);
   if(receipt) return receipt.hash===hash?{ok:true,code:202,id:r.id,status:"pending or reviewed",replayed:true}:fail(409,"Receipt already belongs to a different submission.");
   if(!await deps.verifyChallenge(raw.challenge))return fail(403,"Verify you are human and try again.");
   const now=deps.now(), result=await deps.insertPending({...r,hash,received:now,day:now.slice(0,10)});
   if(result==="stored")return {ok:true,code:202,id:r.id,status:"pending moderation",replayed:false};
   if(result==="duplicate"){const again=await deps.getReceipt(r.id);if(again?.hash===hash)return {ok:true,code:202,id:r.id,status:"pending or reviewed",replayed:true};return fail(409,"Receipt collision.");}
   return fail(429,"Contribution inbox is full for now. Keep your photo and try again later.");
 }
 return {MAX_PHOTO,MAX_BODY,validate,validateJPEG,submit};
})();
