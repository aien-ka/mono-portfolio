import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
const expected=scryptSync('fixture-password','fixture-salt',32,{N:32768,r:8,p:3,maxmem:64*1024*1024}).toString('hex');
const mf=new Miniflare(convertV4MiniflareOptions({modules:true,compatibilityDate:'2026-08-04',compatibilityFlags:['nodejs_compat'],script:`import {scrypt} from 'node:crypto';export default {async fetch(){const hash=await new Promise((resolve,reject)=>scrypt('fixture-password','fixture-salt',32,{N:32768,r:8,p:3,maxmem:64*1024*1024},(e,k)=>e?reject(e):resolve(k)));return new Response(hash.toString('hex'))}}`}));
try{const r=await mf.dispatchFetch('http://localhost/');const actual=await r.text();assert.equal(r.status,200,actual);assert.equal(actual,expected);console.log('PASS native workerd scrypt matches Node; production CPU budget not simulated.')}finally{await mf.dispose()}
