import {readFileSync} from 'node:fs'; import * as B from '../busit.mjs';
const d=JSON.parse(readFileSync('out/fit-windows.json','utf8')).rows;
const by=s=>d.filter(r=>r.set===s);const tot=(R,k)=>{let a=0,b=0;for(const r of R){a+=r[k][0];b+=r[k][1]}return 100*a/b};
const q=f=>{const A=B.measure(by('afdb'),f),M=B.measure(by('mitdb'),f),N=B.measure(by('nsrdb'),f);const z=[...A,...M,...N].filter(r=>r.cls==='Z');const h=[...A,...M].filter(r=>r.cls==='H');return{se:tot(A,'se'),seM:tot(M,'se'),spA:tot(A,'sp'),spM:tot(M,'sp'),spN:tot(N,'sp'),z:z.filter(r=>r.possible).length,h:h.filter(r=>r.possible).length}};
const fm=x=>Object.entries(x).map(([k,v])=>k+'='+(Number.isInteger(v)?v:v.toFixed(1))).join(' ');
const C=B.candidates().map(r=>({r,q:q(f=>B.decide(f,r))}));
const lim={spN:x=>x.spN>=97,spA:x=>x.spA>=90,spM:x=>x.spM>=90,z:x=>x.z<=2};
for(const drop of ['none',...Object.keys(lim),'all']){const e=C.filter(c=>Object.entries(lim).every(([k,t])=>drop==='all'||k===drop||t(c.q))).sort((a,b)=>b.q.se-a.q.se)[0];console.log('limit dropped:',drop,JSON.stringify(e.r),fm(e.q))}
console.log('-- no ectopy term');for(const [c,h] of [[.1,.78],[.08,.66],[.08,.7],[.1,.7],[.13,.72]])console.log(c,h,fm(q(f=>f.cv>c&&f.hn>h)));
const sel={ect:'V',c:.1,h:.78,e:.15};let m={all:0,flag:0,cv:0,hn:0,both:0,ect:0};for(const r of by('afdb'))for(const w of r.wins)if(w.f&&w.cls==='AF'){m.all++;const a=w.f.cv>.1,b=w.f.hn>.78;if(!a&&!b)m.both++;else if(!a)m.cv++;else if(!b)m.hn++;else if(!B.decide(w.f,sel))m.ect++;else m.flag++}console.log('AF windows of afdb, reason for the miss',m);
console.log('-- AF per record afdb: n, flagged%, median cv, hn, n usable');for(const r of by('afdb')){const w=r.wins.filter(w=>w.f&&w.cls==='AF');if(w.length<50)continue;const md=k=>w.map(x=>x.f[k]).sort((a,b)=>a-b)[w.length>>1];console.log(w.length,(100*w.filter(x=>B.decide(x.f,sel)).length/w.length).toFixed(0),md('cv').toFixed(3),md('hn').toFixed(3),md('n'))}
