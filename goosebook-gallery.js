const logic=(function galleryLogic(){
 const norm=x=>String(x??"").normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 function select(records,q){let terms=norm(q.q).split(/\s+/).filter(Boolean),place=norm(q.place),category=norm(q.category),sex=norm(q.sex),individual=norm(q.individual);
   return records.filter(r=>{const actualCategory=r.category||(/merganser/i.test(r.species?.common||"")?"Birds":"Wildlife");let hay=norm([r.id,r.title,r.species?.common,r.species?.scientific,r.notes,actualCategory,...(r.tags||[])].join(' '));
    if(terms.some(t=>!hay.includes(t))||place&&!norm(r.locality).includes(place)||category&&category!==norm(actualCategory)||individual&&!(r.individual_ids||[]).some(x=>norm(x)===individual))return false;
    let notes=norm(r.sex_notes);if(sex==='female'&&!/\bfemale(s)?\b/.test(notes)||sex==='male'&&!/\bmale(s)?\b/.test(notes)||sex==='unknown'&&notes!=='unknown'&&notes!=='')return false;
    if(q.from&&(!r.observed_on||r.observed_on<q.from)||q.to&&(!r.observed_on||r.observed_on>q.to))return false;return true;
   });
 }
 const safeAsset=x=>typeof x==='string'&&/^assets\/sighting-\d{4}(?:-[a-z])?\.(?:jpg|jpeg|mp4)$/.test(x);
 return {select,safeAsset};
})();
const form=document.querySelector('#gb-search'),list=document.querySelector('#recent-sightings'),status=document.querySelector('#gb-gallery-status');
if(form&&list&&status){
 let data=[];const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=String(text??'');return n;};
 function render(){const q=Object.fromEntries(new FormData(form)),visible=logic.select(data,q);list.replaceChildren();status.textContent=visible.length+' of '+data.length+' sightings · Local public gallery';for(const r of visible){
 const card=el('article','');card.id=r.id;card.tabIndex=-1;const heading=el('h3',r.title||r.species?.common||'Wildlife sighting'),meta=el('p',[r.id,r.observed_on||'Date unknown',r.locality||'Location unknown'].join(' · '));card.append(heading,meta);
 const images=[...new Set([...(r.images||[]),r.image].filter(logic.safeAsset))],media=el('div','');media.className='gb-media';for(let i=0;i<images.length;i++){const a=document.createElement('a'),im=document.createElement('img');a.href=images[i];im.src=images[i];im.alt=(r.title||'Wildlife sighting')+' — photograph '+(i+1);im.loading='lazy';a.append(im);media.append(a);}card.append(media);
 if(logic.safeAsset(r.video)&&r.video.endsWith('.mp4')){const v=document.createElement('video');v.src=r.video;v.controls=true;v.preload='metadata';v.setAttribute('playsinline','');v.setAttribute('aria-label','Wildlife video '+r.id);const link=el('a','Open wildlife video');link.href=r.video;card.append(v,link);}
 const species=el('p',[r.species?.common,r.species?.scientific,r.species?.confidence].filter(Boolean).join(' · '));card.append(species,el('p',r.notes||''));
 const details=document.createElement('details'),summary=el('summary','Observation details'),body=el('p',[r.date_certainty,r.location_precision,r.sex_notes,r.count?.estimate!=null?'Count estimate: '+r.count.estimate:null,r.count?.precision].filter(Boolean).join(' · '));details.append(summary,body);card.append(details);list.append(card);
 }if(!visible.length)list.textContent='No matching sightings; try broader wording.';}
 form.addEventListener('submit',e=>{e.preventDefault();render()});form.addEventListener('reset',()=>queueMicrotask(render));
 try{const response=await fetch('./data/sightings.json',{cache:'no-cache'});if(!response.ok)throw Error('Gallery data unavailable.');data=await response.json();if(!Array.isArray(data))throw Error('Invalid gallery data.');render();const id=location.hash.slice(1);if(/^GB-[0-9]{4}$/.test(id))document.getElementById(id)?.scrollIntoView();}catch{status.textContent='The local gallery is temporarily unavailable. Please try again later.';}
}
