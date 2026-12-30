import {acquireBackup} from './acquisition-client.mjs';
import {verifyBackup} from './backup.mjs';
let transportKey,archiveKey,raw='';
try{
 if(process.argv.length!==2||process.stdin.isTTY)throw Error('Read configuration from secure stdin');
 for await(const chunk of process.stdin){raw+=chunk;if(raw.length>8192)throw Error('Configuration too large')}
 const p=JSON.parse(raw);
 if(!p||!['origin','runId','token','transportKey','archiveKey','destination','quiesced'].every(k=>Object.hasOwn(p,k))||Object.keys(p).length!==7||typeof p.destination!=='string'||!p.destination.length||!['transportKey','archiveKey'].every(k=>typeof p[k]==='string'&&/^[A-Za-z0-9_-]{43}$/.test(p[k])))throw Error('Invalid configuration');
 transportKey=Buffer.from(p.transportKey,'base64url');archiveKey=Buffer.from(p.archiveKey,'base64url');
 await acquireBackup({origin:p.origin,runId:p.runId,token:p.token,transportKey,archiveKey,dir:p.destination,quiesced:p.quiesced});
 await verifyBackup({dir:p.destination,key:archiveKey});
 console.log('Encrypted backup acquired and verified.');
}catch{console.error('Acquisition failed. Treat the destination as incomplete; do not restore it.');process.exitCode=1}
finally{raw='';transportKey?.fill(0);archiveKey?.fill(0)}
