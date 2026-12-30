import {probeDeployment} from './deployment-probe.mjs';
const [mode,publicOrigin,editorOrigin,teamOrigin,...extra]=process.argv.slice(2);
if(extra.length||!['locked','enabled'].includes(mode)||!publicOrigin||!editorOrigin||!teamOrigin){console.error('Usage: node c-test/backend/deployment-probe-cli.mjs locked|enabled PUBLIC_ORIGIN EDITOR_ORIGIN ACCESS_TEAM_ORIGIN');process.exitCode=2}
else{try{console.log(JSON.stringify(await probeDeployment({mode,publicOrigin,editorOrigin,teamOrigin})))}
catch(e){const message=String(e?.message||'');console.error(message.startsWith('FAILED: ')?message:'Probe failed: network or unexpected response. No data printed.');process.exitCode=1}}
