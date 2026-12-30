// Bounded structural validation; PNG pixel stream is verified without retaining decompressed bytes.
const table=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0});
const ascii=(b,p,n)=>String.fromCharCode(...b.subarray(p,p+n));
const MAX_PIXELS=50_000_000,MAX_DECODED=64*1024*1024,MAX_FRAMES=200;
function crc(b,start,end){let c=0xffffffff;for(let i=start;i<end;i++)c=table[(c^b[i])&255]^(c>>>8);return (c^0xffffffff)>>>0}
async function png(b,d,w,h){
 if(b.length<45)return false;let i=8,info=null,idat=[],end=false,closed=false,palette=false;
 while(i+12<=b.length){
  const n=d.getUint32(i),type=ascii(b,i+4,4),p=i+8;if(n>b.length-i-12||crc(b,i+4,p+n)!==d.getUint32(p+n))return false;
  if(!info){if(type!=='IHDR'||n!==13)return false;const depth=b[p+8],color=b[p+9],channels={0:1,2:3,3:1,4:2,6:4}[color],valid={0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]}[color];if(!channels||!valid.includes(depth)||b[p+10]!==0||b[p+11]!==0||b[p+12]>1)return false;info={bits:channels*depth,color,interlace:b[p+12]}}
  else if(type==='IHDR')return false;
  else if(type==='PLTE'){if(idat.length||palette||!n||n%3||n>768)return false;palette=true}
  else if(type==='IDAT'){if(closed||info.color===3&&!palette)return false;idat.push(b.subarray(p,p+n))}
  else if(type==='IEND'){if(n||!idat.length||p+4!==b.length)return false;end=true;break}
  else {if(idat.length)closed=true;if(type==='acTL'||type==='fcTL'||type==='fdAT')return false;if(/^[A-Z]/.test(type))return false}
  i=p+n+4;
 }
 if(!end)return false;
 const passes=info.interlace?[[0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2]]:[[0,0,1,1]];
 const rows=[];let expected=0;
 for(const [x,y,dx,dy] of passes){const pw=Math.max(0,Math.ceil((w-x)/dx)),ph=Math.max(0,Math.ceil((h-y)/dy));if(!pw||!ph)continue;const len=1+Math.ceil(pw*info.bits/8);expected+=len*ph;if(expected>MAX_DECODED)return false;rows.push({len,count:ph})}
 let reader;try{
  reader=new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  let total=0,pass=0,row=0,offset=0;
  while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>expected){await reader.cancel();return false}
   let pos=0;while(pos<value.length){const r=rows[pass];if(!r||offset===0&&value[pos]>4){await reader.cancel();return false}const len=Math.min(r.len-offset,value.length-pos);pos+=len;offset+=len;if(offset===r.len){offset=0;if(++row===r.count){pass++;row=0}}}
  }
  return total===expected&&pass===rows.length;
 }catch{return false}finally{reader?.releaseLock()}
}
function gif(b,d,w,h){
 let i=13,n=0,total=0;if(b[10]&128)i+=3*(2**((b[10]&7)+1));if(i>=b.length)return false;
 function subblocks(){while(i<b.length){const n=b[i++];if(n===0)return true;if(i+n>b.length)return false;i+=n}return false}
 while(i<b.length){const tag=b[i++];if(tag===59)return i===b.length&&n>0;
  if(tag===33){if(i>=b.length)return false;i++;if(!subblocks())return false;continue}
  if(tag!==44||i+9>b.length)return false;
  const x=d.getUint16(i,true),y=d.getUint16(i+2,true),fw=d.getUint16(i+4,true),fh=d.getUint16(i+6,true),flags=b[i+8];if(!fw||!fh||x+fw>w||y+fh>h)return false;
  if(++n>MAX_FRAMES||(total+=w*h)>MAX_PIXELS)return false;i+=9;if(flags&128)i+=3*(2**((flags&7)+1));if(i>=b.length||b[i]<2||b[i]>8)return false;i++;if(!subblocks())return false;
 }
 return false;
}
function jpeg(b,d){
 let i=2,scan=false,sof=false,sos=false;
 while(i<b.length){if(b[i++]!==255){if(scan)continue;return false}while(b[i]===255)i++;if(i>=b.length)return false;const marker=b[i++];
  if(scan&&(marker===0||marker>=208&&marker<=215))continue;
  if(marker===217)return sof&&sos&&i===b.length;
  if(marker===216||marker===0||marker===1||marker>=208&&marker<=215||i+2>b.length)return false;
  scan=false;const len=d.getUint16(i);if(len<2||i+len>b.length)return false;
  if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)){if(sof||len<11||len!==8+3*b[i+7])return false;sof=true}
  if(marker===218){if(!sof||len<6||len!==6+2*b[i+2])return false;sos=true;scan=true}
  i+=len;
 }
 return false;
}
function webp(b,d,w,h){
 let i=12,still=0,animated=false,frames=0,total=0;const u24=p=>b[p]+(b[p+1]<<8)+(b[p+2]<<16);
 while(i+8<=b.length){const type=ascii(b,i,4),len=d.getUint32(i+4,true),p=i+8;if(len>b.length-p)return false;
  if(type==='VP8X'){if(i!==12||len!==10)return false;animated=!!(b[p]&2)}
  if(type==='VP8 '||type==='VP8L'){if(len<5||++still>1)return false}
  if(type==='ANMF'){
   if(!animated||len<24)return false;const x=2*u24(p),y=2*u24(p+3),fw=1+u24(p+6),fh=1+u24(p+9);
   if(x+fw>w||y+fh>h||++frames>MAX_FRAMES||(total+=w*h)>MAX_PIXELS)return false;
   let q=p+16,images=0;while(q+8<=p+len){const chunk=ascii(b,q,4),size=d.getUint32(q+4,true);if(size>p+len-q-8||!['ALPH','VP8 ','VP8L'].includes(chunk))return false;if(chunk==='VP8 '||chunk==='VP8L')images++;q+=8+size+(size&1)}if(q!==p+len||images!==1)return false;
  }
  i=p+len+(len&1);
 }
 return i===b.length&&(animated?frames>0&&!still:still===1&&!frames);
}
export async function validateImageStructure(buf,mime,width,height){
 try{const b=new Uint8Array(buf),d=new DataView(buf);if(!width||!height||width*height>MAX_PIXELS)return false;
  if(mime==='image/png')return await png(b,d,width,height);
  if(mime==='image/gif')return gif(b,d,width,height);
  if(mime==='image/jpeg')return jpeg(b,d);
  if(mime==='image/webp')return webp(b,d,width,height);
  return false;
 }catch{return false}
}
