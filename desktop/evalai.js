#!/usr/bin/env node
/* 통합 평가 도우미 데스크톱 프로그램 (v21) — 앱 화면 제공 + 이 컴퓨터의 Claude Code·Gemini CLI 연결 + 서명 확인 업데이트
   v21 보안: 업데이트는 전자 서명(ed25519)이 맞을 때만 씀 · CLI 경로는 claude/gemini 이름만, 이 컴퓨터 확인 창을 거쳐 지정 ·
   다른 사이트·다른 주소 이름(Host)·다른 출처(Origin)의 요청은 모두 거부(CORS 없음) · 짝짓기(/pair)·evalai-cli:// 주소 기능 삭제 ·
   예전(v16·v17) CLI 중계가 설치돼 있으면 찾아서 지움 · Claude Code에는 도구를 하나도 주지 않음(이미지는 입력으로 직접 보냄).
   (아래는 예전 설명)
   앱(브라우저)의 AI 요청을 이 컴퓨터의 Claude Code CLI(claude) 또는 Gemini CLI(gemini)로 넘깁니다.
   - 이 컴퓨터 안(127.0.0.1)에서만 열립니다. 다른 컴퓨터에서는 접속할 수 없습니다.
   - 연결(짝짓기): 앱이 처음 연결을 요청하면 이 컴퓨터 화면에 '허용할까요?' 창이 뜹니다. [예]를 누르면 앱이 중계 암호를 받아 저장합니다
     (암호를 직접 옮길 필요 없음. 창을 띄울 수 없는 환경이면 아래 창에 나오는 암호를 앱 API 키 칸에 넣으세요).
   - CLI는 읽기 도구(Read)만 쓰도록 실행합니다(명령 실행·파일 수정·웹 검색 막음). 작업 폴더는 임시 폴더입니다.
   실행: node ai-cli-bridge.js   (Node.js 18 이상, claude 또는 gemini 명령이 설치·로그인되어 있어야 함)
   설정(선택, 환경 변수): PORT=8787  CONC=2(동시에 돌릴 CLI 수)  TIMEOUT=600(초)  CLAUDE_CMD=claude  GEMINI_CMD=gemini */
'use strict';
const http=require('http'),fs=require('fs'),os=require('os'),path=require('path'),crypto=require('crypto'),{spawn,execSync}=require('child_process');
const PORT=+process.env.PORT||8787,CONC=Math.max(1,+process.env.CONC||2),TIMEOUT=(+process.env.TIMEOUT||600)*1000;
const WIN=process.platform==='win32';
/* v22: CLI 네 가지 — Claude Code(claude), Gemini CLI(gemini), OpenAI Codex CLI(codex), Google Antigravity CLI(agy) */
const KINDS=['claude','gemini','codex','agy'];
/* 중계 암호: 처음 한 번 만들어 이 파일 옆에 저장(다시 켜도 같음) */
const D=WIN?path.join(process.env.LOCALAPPDATA||os.homedir(),'EvalAI-CLI'):path.join(os.homedir(),'.evalai-cli');try{fs.mkdirSync(D,{recursive:true})}catch{}
const TF=path.join(D,'ai-cli-bridge-token.txt');let TOKEN='';
try{TOKEN=fs.readFileSync(TF,'utf8').trim()}catch{}
if(!/^[a-f0-9]{16,}$/.test(TOKEN)){TOKEN=crypto.randomBytes(32).toString('hex');try{fs.writeFileSync(TF,TOKEN,{mode:0o600})}catch{}}/* v24: 새로 만들 때 32바이트·이 계정만 읽기. 예전(12·16바이트) 암호는 켜진 예전 판을 알아보는 데만 쓰고, 켤 때 rotateToken()으로 32바이트로 바꿈 */
const has=c=>{try{execSync((WIN?'where ':'command -v ')+c,{stdio:'ignore',shell:true,windowsHide:true,timeout:1500});return true}catch{return false}};/* v24: where·reg가 멈춰도 1.5초에 끊음 */
/* v19: CLI 찾기 — 탐색기에서 켠 프로그램은 PATH가 오래됐거나 짧을 수 있어, 레지스트리 PATH를 합치고 흔한 설치 위치를 직접 봄. 앱에서 경로를 지정하면 그것을 먼저 씀 */
function fixPath(){if(!WIN)return;const rd=k=>{try{const o=execSync(`reg query "${k}" /v Path`,{windowsHide:true,stdio:['ignore','pipe','ignore'],timeout:1500}).toString();const m=/Path\s+REG_(?:EXPAND_)?SZ\s+(.*)/i.exec(o);return m?m[1].trim():''}catch{return''}};
 const ex=v=>v.replace(/%([^%]+)%/g,(m,n)=>process.env[n]??m),cur=(process.env.PATH||process.env.Path||'').split(';'),add=[rd('HKCU\\Environment'),rd('HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment')].join(';').split(';').map(ex).filter(Boolean);
 const all=[...new Set([...cur,...add].filter(Boolean))].join(';');process.env.PATH=all;process.env.Path=all}
fixPath();
const CLIF=n=>path.join(D,`cli-${n}.txt`);
/* v21: CLI 경로는 파일 이름이 claude·gemini(.exe/.cmd)인 것만 받음 — 다른 프로그램(cmd.exe 등)을 CLI로 지정해 명령을 실행시키지 못하게 */
const okCli=(n,p)=>new RegExp(`^${n}(\\.(exe|cmd))?$`,'i').test(path.basename(String(p||'')))&&!/[\r\n"%&|<>^]/.test(String(p||''));
const NPMP={at:0,p:''};/* npm 전역 폴더는 10분 기억(npm 실행이 몇 초 걸림) */
function findCli(n){const env=process.env[n.toUpperCase()+'_CMD'];if(env&&(fs.existsSync(env)||has(env)))return env;
 try{const p=fs.readFileSync(CLIF(n),'utf8').trim();if(p&&okCli(n,p)&&fs.existsSync(p))return p}catch{}
 if(WIN){const H=os.homedir(),A=process.env.APPDATA||path.join(H,'AppData','Roaming'),L=process.env.LOCALAPPDATA||path.join(H,'AppData','Local'),PF=process.env.ProgramFiles||'C:\\Program Files';
  const C=[path.join(H,'.local','bin',n+'.exe'),path.join(A,'npm',n+'.cmd'),path.join(L,'Programs',n,n+'.exe'),path.join(L,'Microsoft','WinGet','Links',n+'.exe'),path.join(PF,'nodejs',n+'.cmd'),path.join(H,'scoop','shims',n+'.exe'),path.join(L,'Volta','bin',n+'.exe'),path.join(H,'.bun','bin',n+'.exe'),path.join(L,'pnpm',n+'.cmd')];
  /* v26: nvm-windows(NVM_SYMLINK·C:\\nvm4w\\nodejs·%APPDATA%\\nvm\\버전), 사용자 지정 npm 전역 폴더(npm prefix -g) */
  for(const d of[process.env.NVM_SYMLINK,'C:\\nvm4w\\nodejs',process.env.NVM_HOME].filter(Boolean))C.push(path.join(d,n+'.cmd'));
  try{const NV=process.env.NVM_HOME||path.join(A,'nvm');for(const d of fs.readdirSync(NV).filter(x=>/^v?\d/.test(x)).slice(-6))C.push(path.join(NV,d,n+'.cmd'))}catch{}
  if(n==='gemini'||n==='codex'){if(Date.now()-NPMP.at>600000){NPMP.at=Date.now();try{NPMP.p=execSync('npm prefix -g',{windowsHide:true,stdio:['ignore','pipe','ignore'],timeout:4000,shell:true}).toString().trim()}catch{NPMP.p=''}}if(NPMP.p)C.push(path.join(NPMP.p,n+'.cmd'))}
  /* v24: fnm은 셸마다 하위 폴더(fnm_multishells\<번호>)에 node가 있어 그 안을 봄 */
  try{const FD=path.join(L,'fnm_multishells');for(const d of fs.readdirSync(FD).slice(-20))for(const e of['.cmd','.exe'])C.push(path.join(FD,d,n+e))}catch{}
  for(const p of C)try{if(fs.existsSync(p)&&fs.statSync(p).isFile())return p}catch{}
  try{const o=execSync('where '+n,{windowsHide:true,stdio:['ignore','pipe','ignore'],timeout:1500}).toString().split(/\r?\n/).map(x=>x.trim()).filter(Boolean);const pick=o.find(x=>/\.exe$/i.test(x))||o.find(x=>/\.cmd$/i.test(x))||o[0];if(pick)return pick}catch{}
  return null}
 return has(n)?n:(fs.existsSync(path.join(os.homedir(),'.local','bin',n))?path.join(os.homedir(),'.local','bin',n):null)}
const VER='30';let CLIP={},HAS={},HAST=0;
const recheck=(force)=>{if(force||Date.now()-HAST>(KINDS.some(k=>HAS[k])?60000:15000)){/* v23: 못 찾았을 때도 15초는 기억(where·reg 조회가 프로그램을 잠깐 멈추게 해서 다른 요청이 늦어졌음) */CLIP={};HAS={};for(const k of KINDS){CLIP[k]=findCli(k);HAS[k]=!!CLIP[k]}HAST=Date.now()}};recheck(true);/* 중계를 켠 뒤 CLI를 설치해도 알아챔 */
const models=()=>{recheck();return[...(HAS.claude?['claude-cli/sonnet','claude-cli/opus','claude-cli/haiku']:[]),...(HAS.gemini?['gemini-cli/gemini-2.5-pro','gemini-cli/gemini-2.5-flash']:[]),...(HAS.codex?['codex-cli/default']:[]),...(HAS.agy?['agy-cli/default',...agyModels()]:[])]};
/* v28: Antigravity CLI 모델 목록 — 'agy models' 출력에서 모델 이름(gemini-…·claude-… 등)만 골라 10분 기억. 못 읽으면 기본 모델만 */
const AGYM={at:0,list:[],busy:false};
function agyModels(){if(Date.now()-AGYM.at>600000&&!AGYM.busy&&CLIP.agy){AGYM.busy=true;AGYM.at=Date.now();exec('agy',['models'],'',os.tmpdir()).then(o=>{const L=[...new Set((String(o).match(/\b(?:gemini|claude|gpt)[\w.\-]*\b/gi)||[]).map(x=>x.toLowerCase()).filter(x=>/^[\w.\-]+$/.test(x)&&x.length<60))];if(L.length)AGYM.list=L.slice(0,20)}).catch(()=>{}).finally(()=>{AGYM.busy=false})}return AGYM.list.map(m=>'agy-cli/'+m)}
/* 짝짓기 허용 창: Windows는 맨 위 메시지 상자, macOS는 osascript, 리눅스는 zenity — 없으면 이 창(터미널)에서 y/n */

/* v26·v27: 확인 창이 다른 창 뒤에 숨지 않게 — 화면 가운데에 투명한 맨 위 창을 먼저 띄워 앞으로 가져온 뒤 그 위에 메시지 상자(v26은 그 창을 화면 밖에 둬서 상자도 화면 밖에 떴음). ms를 주면 그 시간 안에 답이 없을 때 닫고 'timeout' */
function ask(msg,ms){return new Promise(ok=>{let fin=false;const end=v=>{if(fin)return;fin=true;clearTimeout(tm);ok(v)},done=c=>end(c===0);let p,tm=null;
 try{if(WIN){const ps=`Add-Type -AssemblyName System.Windows.Forms;$f=New-Object System.Windows.Forms.Form -Property @{TopMost=$true;ShowInTaskbar=$true;Text='통합 평가 도우미';StartPosition='CenterScreen';Size=New-Object System.Drawing.Size(1,1);Opacity=0};$f.Show();$f.Activate();$r=[System.Windows.Forms.MessageBox]::Show($f,'${msg.replace(/'/g,"''")}','통합 평가 도우미 CLI 중계','YesNo','Question');if($r -eq 'Yes'){exit 0}else{exit 1}`;
   p=spawn('powershell',['-NoProfile','-STA','-WindowStyle','Hidden','-EncodedCommand',Buffer.from(ps,'utf16le').toString('base64')],{windowsHide:true})}
  else if(process.platform==='darwin')p=spawn('osascript',['-e',`display dialog "${msg.replace(/["\\]/g,'')}" with title "통합 평가 도우미 CLI 중계" buttons {"거부","허용"} default button "허용"`,'-e','if button returned of result is "허용" then return "ok"']);
  else if(has('zenity'))p=spawn('zenity',['--question','--title=통합 평가 도우미 CLI 중계','--text='+msg]);
  else if(process.stdin.isTTY){process.stdout.write('\n'+msg+' (y/n) ');process.stdin.resume();process.stdin.once('data',d=>{process.stdin.pause();ok(/^y/i.test(String(d).trim()))});return}
  else return ok(false);
  if(process.platform==='darwin'){let o='';p.stdout.on('data',d=>o+=d);p.on('close',()=>ok(/ok/.test(o)));p.on('error',()=>ok(false));return}
  if(ms)tm=setTimeout(()=>{try{p.kill()}catch{}end('timeout')},ms);
  p.on('close',done);p.on('error',()=>end(false))}catch{end(false)}})}
let LEGACY=false,run=0;const Q=[];const slot=()=>new Promise(r=>{if(run<CONC){run++;r()}else Q.push(r)}),free=()=>{const n=Q.shift();if(n)n();else run--};
/* v21: CORS 헤더 없음 — 앱 화면과 같은 주소(127.0.0.1:포트)에서 온 요청만 씀 */
const SEC={'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Cache-Control':'no-store'};
const send=(res,code,obj)=>{if(code===204){res.writeHead(204,SEC);return res.end()}res.writeHead(code,{...SEC,'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(obj))};
const err=(res,code,m)=>send(res,code,{error:{message:m}});
/* OpenAI 형식 메시지 → 글 + 이미지 파일 */
function build(messages,dir){let txt='',n=0;const imgs=[];
 for(const m of messages||[]){const C=Array.isArray(m.content)?m.content:[{type:'text',text:String(m.content??'')}];
  for(const c of C){if(c.type==='text')txt+=(m.role==='system'?'[지시] ':'')+c.text+'\n\n';
   else if(c.type==='image_url'){const u=String(c.image_url?.url||''),mm=/^data:image\/(png|jpe?g|gif|webp);base64,(.+)$/.exec(u);if(!mm)continue;const f=`image${++n}.${mm[1].replace('jpeg','jpg')}`;fs.writeFileSync(path.join(dir,f),Buffer.from(mm[2],'base64'));imgs.push(f)}}}
 return{txt:txt.trim(),imgs}}
/* Windows: .exe는 그대로, .cmd·.bat는 cmd로(인자마다 따옴표 — 띄어쓰기 있는 지시문이 쪼개지지 않게) */
const qa=a=>`"${String(a).replace(/"/g,'""')}"`;
/* v26: 새 Gemini CLI(0.7x)는 '믿는 폴더'가 아니면 -p(헤드리스)를 거부함(종료 코드 55). 임시 폴더는 이 프로그램이 만든 빈 폴더(도구를 뺀 설정만 둠)라 이번 실행에서만 믿게 함 */
function exec(cmd,args,input,cwd){return new Promise((ok,no)=>{const real=CLIP[cmd]||cmd;let p;const ENV=cmd==='gemini'?{...process.env,GEMINI_CLI_TRUST_WORKSPACE:'true'}:process.env;
 if(WIN&&/\.(cmd|bat)$/i.test(real))p=spawn(process.env.ComSpec||'cmd.exe',['/d','/s','/c',`"${[qa(real),...args.map(qa)].join(' ')}"`],{cwd,windowsHide:true,windowsVerbatimArguments:true,env:ENV});
 else if(WIN&&!/\.exe$/i.test(real)&&!path.isAbsolute(real))p=spawn(process.env.ComSpec||'cmd.exe',['/d','/s','/c',`"${[real,...args.map(qa)].join(' ')}"`],{cwd,windowsHide:true,windowsVerbatimArguments:true,env:ENV});
 else p=spawn(real,args,{cwd,windowsHide:true,env:ENV});let out='',er='';
 const t=setTimeout(()=>{p.kill();no(new Error(`CLI가 ${TIMEOUT/1000}초 안에 끝나지 않았습니다`))},TIMEOUT);
 p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>er+=d);p.on('error',e=>{clearTimeout(t);no(e)});
 p.on('close',c=>{clearTimeout(t);if(c!==0&&!out.trim())no(new Error(`CLI 오류(코드 ${c}): ${er.trim().slice(0,400)||'출력 없음'}`));else ok(out)});
 p.stdin.on('error',()=>{});p.stdin.end(input,'utf8')})}
async function chat(body){const id=String(body.model||'');const[tool,model]=id.split('/');
 if(!/^(claude|gemini|codex|agy)-cli$/.test(tool||'')||!/^[\w.\-]+$/.test(model||''))throw Object.assign(new Error('모델 이름이 맞지 않습니다: '+id),{code:400});
 const kind=tool.split('-')[0];if(!HAS[kind])throw Object.assign(new Error(`${kind} 명령을 찾지 못했습니다(설치·PATH 확인)`),{code:400});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'eval-ai-'));
 try{const{txt,imgs}=build(body.messages,dir);let prompt=txt,out='';
  if(kind==='claude'){prompt+='\n\n(다른 설명 없이 요청한 형식의 답만 출력하세요.)';
   /* v21: 새 Claude Code는 도구를 하나도 주지 않고(--tools ""), 이미지는 파일이 아니라 입력(stream-json)에 직접 넣음 → 학생 글 속 숨은 지시로 이 PC 파일을 읽게 할 수 없음.
      아주 예전 버전(--tools 없음)일 때만 옛 방식(Read 도구로 임시 폴더의 이미지 읽기) */
   const SYS='학교 평가 도우미 앱의 AI입니다. 요청한 형식의 답만 출력하세요.';
   const NEW=['-p','--input-format','stream-json','--output-format','stream-json','--verbose','--model',model,'--max-turns','1','--system-prompt',SYS,'--tools','','--strict-mcp-config'];
   const content=[{type:'text',text:prompt},...imgs.map(f=>{const ext=path.extname(f).slice(1).toLowerCase();return{type:'image',source:{type:'base64',media_type:'image/'+(ext==='jpg'?'jpeg':ext),data:fs.readFileSync(path.join(dir,f)).toString('base64')}}})];
   const sj=JSON.stringify({type:'user',message:{role:'user',content}})+'\n';
   let j=null;
   if(!LEGACY){try{out=await exec('claude',NEW,sj,dir);for(const l of out.split(/\r?\n/)){try{const o=JSON.parse(l);if(o&&o.type==='result')j=o}catch{}}if(!j)throw new Error('Claude CLI 응답을 읽지 못했습니다: '+out.slice(0,200))}
    catch(e){if(!/unknown option|input-format/i.test(e.message))throw e;LEGACY=true;console.log('(예전 Claude Code — 옛 방식으로 호출합니다. claude update 를 권장합니다)')}}
   /* 아주 예전 Claude Code: 파일 읽기 도구까지 모두 막고 글만 보냄. 이미지는 보내지 않고 업데이트를 안내 */
   if(LEGACY){if(imgs.length)throw Object.assign(new Error('이 컴퓨터의 Claude Code가 너무 예전 판이라 이미지를 안전하게 보낼 수 없습니다. 명령 프롬프트에서 claude update 를 실행한 뒤 다시 하세요.'),{code:400});
    out=await exec('claude',['-p','--output-format','json','--model',model,'--max-turns','1','--disallowedTools','Read','Bash','Edit','Write','WebFetch','WebSearch','NotebookEdit','Glob','Grep','Task','LS','MultiEdit','TodoWrite'],prompt,dir);try{j=JSON.parse(out)}catch{}}if(j&&j.is_error)throw new Error('Claude CLI: '+String(j.result||j.subtype||'오류').slice(0,300));
   const text=j?String(j.result??''):out;const u=j?.usage||{};return{text,usage:{prompt_tokens:(u.input_tokens||0)+(u.cache_read_input_tokens||0)+(u.cache_creation_input_tokens||0),completion_tokens:u.output_tokens||0}}}
  else if(kind==='codex'){/* v22: OpenAI Codex CLI — 읽기 전용 샌드박스, 기록 남기지 않음, 임시 폴더에서. 답은 -o 파일로 받음 */
   prompt+='\n\n(파일을 읽거나 명령을 실행하지 말고, 다른 설명 없이 요청한 형식의 답만 출력하세요.)';const of=path.join(dir,'answer.txt');
   const A=['exec',...imgs.flatMap(f=>['-i',path.join(dir,f)]),'--skip-git-repo-check','--sandbox','read-only','--ephemeral','--color','never','-o',of];if(model!=='default')A.push('-m',model);A.push('-');
   out=await exec('codex',A,prompt,dir);let t='';try{t=fs.readFileSync(of,'utf8')}catch{}return{text:(t||out).trim(),usage:{prompt_tokens:0,completion_tokens:0}}}
  else if(kind==='agy'){/* v22: Google Antigravity CLI(agy) 헤드리스 — -p 지시문, JSON 출력, 터미널 샌드박스.
    v28: 그림도 보냄 — agy에는 그림 첨부 옵션이 없어서, 그림 파일을 이 요청만의 임시 폴더(작업 폴더)에 두고 그 경로를 지시문에 적어 Antigravity가 파일 보기 도구로 열게 함(--add-dir로 그 폴더만 허용) */
   prompt+='\n\n(명령을 실행하거나 파일을 쓰지 말고, 다른 설명 없이 요청한 형식의 답만 출력하세요.)';
   if(imgs.length)prompt+='\n\n[첨부 이미지] 아래 그림 파일을 파일 보기 도구로 열어 그 내용을 보고 답하세요. 이 파일들 말고 다른 파일은 열지 마세요.\n'+imgs.map(f=>path.join(dir,f)).join('\n');
   if(prompt.length>30000)throw Object.assign(new Error('Antigravity CLI로 보내기에는 요청이 너무 깁니다. 다른 CLI를 고르세요.'),{code:400});
   const A=['-p',prompt,'--output-format','json','--sandbox','--add-dir',dir];if(model!=='default')A.push('--model',model);
   out=await exec('agy',A,'',dir);let j=null;try{j=JSON.parse(out.slice(out.indexOf('{')))}catch{}
   if(j&&(j.status&&j.status!=='SUCCESS'||j.error))throw new Error('Antigravity CLI: '+String(j.error?.message||j.error||j.status).slice(0,300));
   const t=String(j?.response??out).trim();if(!t)throw new Error('Antigravity CLI가 빈 답을 냈습니다(사용량 한도·로그인을 확인하세요)');
   return{text:t,usage:{prompt_tokens:j?.usage?.input_tokens||0,completion_tokens:j?.usage?.output_tokens||0}}}
  else{/* v21: Gemini CLI도 명령 실행·파일 쓰기·웹 도구를 빼고 실행(작업 폴더 설정). 읽기는 Gemini가 작업 폴더(임시 폴더) 안으로 제한함 */
   /* v24: 읽기 도구도 뺌(이미지가 없으면 read_many_files까지). 학생 글 속 '@경로'는 Gemini가 파일 첨부로 읽으므로 '＠'로 바꾸고, 진짜 첨부 이미지만 맨 끝에 '@파일'로 붙임 */
   const GX=['run_shell_command','write_file','replace','web_fetch','google_web_search','save_memory','read_file','list_directory','glob','search_file_content',...(imgs.length?[]:['read_many_files'])];prompt=prompt.replace(/@/g,'＠');
   try{fs.mkdirSync(path.join(dir,'.gemini'));fs.writeFileSync(path.join(dir,'.gemini','settings.json'),JSON.stringify({excludeTools:GX,tools:{exclude:GX},mcpServers:{}}))}catch{}
   if(imgs.length)prompt+='\n\n[첨부 이미지] '+imgs.map(f=>'@'+f).join(' ');prompt+='\n\n(다른 설명 없이 요청한 형식의 답만 출력하세요.)';
   out=await exec('gemini',['-m',model,'-p','아래 입력의 지시를 따르세요.'],prompt,dir);return{text:out.trim(),usage:{prompt_tokens:0,completion_tokens:0}}}}
 finally{try{fs.rmSync(dir,{recursive:true,force:true})}catch{}}}
/* v20: CLI [연결] — 없으면 공식 방법으로 설치(보이는 창) → 시험 질문 → 로그인이 필요하면 로그인 창(브라우저 로그인) → 다시 시험 질문 */
const SET={};for(const k of KINDS)SET[k]={step:'idle',msg:''};
const PS_REFRESH="$env:Path=[Environment]::GetEnvironmentVariable('Path','Machine')+';'+[Environment]::GetEnvironmentVariable('Path','User');";
const INST={
 claude:`$ErrorActionPreference='Continue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;Write-Host 'Claude Code를 설치합니다(공식 설치 스크립트 claude.ai/install.ps1). 몇 분 걸릴 수 있습니다.' -f Cyan;
if(-not (Get-Command git -ea 0) -and -not (Test-Path "$env:ProgramFiles\\Git\\bin\\bash.exe")){if(Get-Command winget -ea 0){Write-Host 'Claude Code에 필요한 Git for Windows를 먼저 설치합니다.' -f Cyan;winget install --id Git.Git -e --source winget --accept-package-agreements --accept-source-agreements}else{Write-Host 'Git for Windows가 필요합니다: https://git-scm.com/download/win' -f Yellow}}
irm https://claude.ai/install.ps1 | iex;${PS_REFRESH}Write-Host '';Write-Host '설치 단계가 끝났습니다. 이 창은 잠시 뒤 닫힙니다.' -f Green;Start-Sleep 4`,
 gemini:`$ErrorActionPreference='Continue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;Write-Host 'Gemini CLI를 설치합니다(npm 패키지 @google/gemini-cli).' -f Cyan;
if(-not (Get-Command npm -ea 0)){if(Get-Command winget -ea 0){Write-Host 'Gemini CLI에 필요한 Node.js(LTS)를 먼저 설치합니다.' -f Cyan;winget install --id OpenJS.NodeJS.LTS -e --source winget --accept-package-agreements --accept-source-agreements;${PS_REFRESH}}else{Write-Host 'Node.js가 필요합니다: https://nodejs.org' -f Yellow}}
npm install -g @google/gemini-cli;${PS_REFRESH}Write-Host '';Write-Host '설치 단계가 끝났습니다. 이 창은 잠시 뒤 닫힙니다.' -f Green;Start-Sleep 4`,
 codex:`$ErrorActionPreference='Continue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;Write-Host 'OpenAI Codex CLI를 설치합니다(npm 패키지 @openai/codex).' -f Cyan;
if(-not (Get-Command npm -ea 0)){if(Get-Command winget -ea 0){Write-Host 'Codex CLI에 필요한 Node.js(LTS)를 먼저 설치합니다.' -f Cyan;winget install --id OpenJS.NodeJS.LTS -e --source winget --accept-package-agreements --accept-source-agreements;${PS_REFRESH}}else{Write-Host 'Node.js가 필요합니다: https://nodejs.org' -f Yellow}}
npm install -g @openai/codex;${PS_REFRESH}Write-Host '';Write-Host '설치 단계가 끝났습니다. 이 창은 잠시 뒤 닫힙니다.' -f Green;Start-Sleep 4`,
 agy:`$ErrorActionPreference='Continue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;Write-Host 'Google Antigravity CLI(agy)를 설치합니다(설치 스크립트 antigravity.google/cli/install.ps1).' -f Cyan;
irm https://antigravity.google/cli/install.ps1 | iex;${PS_REFRESH}Write-Host '';Write-Host '설치 단계가 끝났습니다. 이 창은 잠시 뒤 닫힙니다.' -f Green;Start-Sleep 4`};
const NAME={claude:'Claude Code',gemini:'Gemini CLI',codex:'OpenAI Codex CLI',agy:'Antigravity CLI'};
const PROBE={claude:'claude-cli/haiku',gemini:'gemini-cli/gemini-2.5-flash',codex:'codex-cli/default',agy:'agy-cli/default'};
const UNIX_INST={claude:'curl -fsSL https://claude.ai/install.sh | bash',gemini:'npm install -g @google/gemini-cli',codex:'npm install -g @openai/codex',agy:'curl -fsSL https://antigravity.google/cli/install.sh | bash'};
const INST_SRC={claude:'claude.ai/install.ps1, 필요하면 Git for Windows',gemini:'npm @google/gemini-cli, 필요하면 Node.js',codex:'npm @openai/codex, 필요하면 Node.js',agy:'antigravity.google/cli/install.ps1'};
/* Windows: 새 콘솔 창을 띄우고 그 창이 닫힐 때까지 기다림 */
/* v24: 파일(.cmd)을 새 창으로 열고 닫힐 때까지 기다림 — 따옴표를 Node가 인자마다 붙임(창 제목은 띄어쓰기가 있어야 제목으로 읽힘) */
function winOpen(title,file){return new Promise(ok=>{const p=spawn(process.env.ComSpec||'cmd.exe',['/d','/c','start',/\s/.test(title)?title:title+' 창','/wait',file],{windowsHide:true,env:process.env});p.on('close',ok);p.on('error',()=>ok(-1))})}
function winWindow(title,inner){return new Promise(ok=>{const p=spawn(process.env.ComSpec||'cmd.exe',['/d','/s','/c',`"start "${title}" /wait ${inner}"`],{windowsHide:true,windowsVerbatimArguments:true,env:process.env});p.on('close',ok);p.on('error',()=>ok(-1))})}
const psEnc=s=>`powershell -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${Buffer.from(s,'utf16le').toString('base64')}`;
function refreshPath(){if(!WIN)return;try{const o=execSync(`powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable('Path','Machine')+';'+[Environment]::GetEnvironmentVariable('Path','User')"`,{windowsHide:true,stdio:['ignore','pipe','ignore']}).toString().trim();const all=[...new Set([...(process.env.PATH||'').split(';'),...o.split(';')].filter(Boolean))].join(';');process.env.PATH=all;process.env.Path=all}catch{}fixPath()}
async function probeCli(n){try{const r=await Promise.race([chat({model:PROBE[n],messages:[{role:'user',content:'연결 확인입니다. OK 두 글자만 답하세요.'}]}),new Promise((_,no)=>setTimeout(()=>no(new Error('시험 질문이 2분 안에 끝나지 않았습니다')),120000))]);return{ok:/ok/i.test(r.text),text:String(r.text).slice(0,80)}}catch(e){return{ok:false,err:e.message}}}
/* v29: 채팅 중 '로그인 안 됨'을 알아보는 좁은 규칙(needLogin은 넓어서 시험 질문용) */
const NOLOGIN=/not logged in|please run \/login|login required|invalid api key|oauth token has expired|token (has )?expired|authentication_error|not authenticated|please log ?in/i;
/* v29: 로그인 흔적 — Windows의 Claude Code는 로그인하면 사용자 폴더 .claude\.credentials.json에 저장. 없으면 '로그인 필요'로 보여 줌(있어도 만료일 수 있어 채팅 오류로도 확인) */
const loginHint=()=>{if(!WIN)return{};const cd=process.env.CLAUDE_CONFIG_DIR||path.join(os.homedir(),'.claude');return{claude:!!(process.env.ANTHROPIC_API_KEY||process.env.CLAUDE_CODE_OAUTH_TOKEN)||fs.existsSync(path.join(cd,'.credentials.json'))}};
const needLogin=m=>/login|log in|auth|api key|credential|unauthori|401|403|인증|로그인|oauth|token/i.test(m||'');
async function cliConnect(n){const S=SET[n],st=(step,msg)=>{S.step=step;S.msg=msg;console.log(`[연결 ${n}] ${step} ${msg}`)};
 try{recheck(true);
  if(!HAS[n]){if(!WIN)return st('fail',`${NAME[n]}가 없습니다. 터미널에서 설치하세요: ${UNIX_INST[n]}`);
   /* v27: 설치 동의는 앱의 확인창([확인] = 없으면 설치)으로 받음 — 이 프로그램이 따로 띄우던 확인 상자는 화면에 안 보이는 일이 있어 뺌 */
   st('install',`${NAME[n]} 설치 창이 열렸습니다. 끝날 때까지 기다려 주세요.`);await winWindow(`${NAME[n]} 설치`,psEnc(INST[n]));refreshPath();recheck(true);
   if(!HAS[n])return st('fail',`설치 뒤에도 ${NAME[n]}를 찾지 못했습니다. 설치 창의 오류를 확인하거나 경로를 직접 지정하세요.`)}
  /* v30: 로그인 흔적이 없으면 시험 질문(최대 2분)을 건너뛰고 바로 로그인 창 */
  const noCred=n==='claude'&&loginHint().claude===false;let r=noCred?{ok:false,err:'Not logged in'}:(st('test','시험 질문을 보내 연결을 확인하는 중…'),await probeCli(n));
  if(!r.ok){if(!WIN)return st('fail',`시험 질문 실패: ${r.err||r.text}. 터미널에서 ${n}를 실행해 로그인한 뒤 다시 누르세요.`);
   st('login',`로그인 창이 열렸습니다. 브라우저에서 로그인하고, 끝나면 그 창을 닫으세요.${r.err&&!needLogin(r.err)?' (시험 질문 오류: '+r.err.slice(0,120)+')':''}`);
   const exe=CLIP[n],msg={claude:'Claude Code 로그인: 곧 브라우저가 열립니다. Claude 계정(구독)으로 로그인하고 [승인]을 누르면 이 창은 저절로 닫히고 앱이 다시 확인합니다. 브라우저가 안 열리면 아래에 나온 주소를 복사해 브라우저에 붙여 넣으세요.',gemini:'Gemini CLI 로그인: 2026년 6월부터 개인 Google 계정·Google AI Pro로는 로그인할 수 없습니다(Google이 Antigravity로 옮김). 개인 계정이면 이 창을 닫고 Google Antigravity를 연결하세요. 유료 Gemini API 키가 있으면 Use Gemini API Key를 고르세요. 끝나면 /quit 를 입력하거나 이 창을 닫으세요.',codex:'Codex 로그인: 브라우저가 열리면 ChatGPT 계정으로 로그인하세요. 끝나면 이 창은 저절로 닫힙니다.',agy:'Antigravity 로그인: 브라우저가 열리면 Google 계정으로 로그인하세요. 로그인이 끝나면 /quit 를 입력하거나 이 창을 닫으세요.'}[n];
   const lf=path.join(D,`login-${n}.cmd`);fs.writeFileSync(lf,['@echo off','chcp 65001 >nul',`title ${NAME[n]} 로그인`,'echo.',`echo  ${msg.replace(/[&|<>^()]/g,'')}`,'echo.','cd /d "%USERPROFILE%"',n==='codex'?`"${exe}" login`:n==='claude'?`call "${exe}" auth login || call "${exe}" /login`:`"${exe}"`,''].join('\r\n'));
   await winOpen(`${NAME[n]} 로그인`,lf);/* v24: 경로에 띄어쓰기·한글이 있어도 되게 인자 배열로 */
   st('test','로그인 뒤 시험 질문을 다시 보내는 중…');r=await probeCli(n)}
  if(r.ok)return st('ok',`${NAME[n]} 연결 완료 — 시험 질문에 "${r.text}"라고 답했습니다.`);
  st('fail',`시험 질문 실패: ${(r.err||r.text||'').slice(0,240)}`)}
 catch(e){st('fail',e.message)}}
function serve(onReady){
http.createServer((req,res)=>{
 /* v21: 주소 이름(Host)이 이 프로그램이 아니면(다른 사이트가 DNS를 바꿔 붙는 공격) 거부. 브라우저가 다른 출처(Origin)를 달고 오면 거부 */
 const h0=String(req.headers.host||''),o0=req.headers.origin;
 if(h0!==`127.0.0.1:${PORT}`&&h0!==`localhost:${PORT}`){res.writeHead(403,SEC);return res.end()}
 if(o0!==undefined&&o0!==`http://127.0.0.1:${PORT}`&&o0!==`http://localhost:${PORT}`){res.writeHead(403,SEC);return res.end()}
 if(req.method==='OPTIONS'){res.writeHead(403,SEC);return res.end()}
 /* v18 데스크톱 앱: 앱 화면(HTML)을 이 프로그램이 직접 줌. 다른 사이트가 읽지 못하게 CORS 없이, 주소창 이름(Host)도 확인 */
 if(req.method==='GET'&&/^\/app(\/|$)/.test(req.url.replace(/\?.*$/,''))){const h=String(req.headers.host||'');if(h!==`127.0.0.1:${PORT}`&&h!==`localhost:${PORT}`){res.writeHead(403);return res.end()}const html=appHtml();if(!html){res.writeHead(404);return res.end('no app')}res.writeHead(200,{...SEC,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"frame-ancestors 'none'; object-src 'none'; base-uri 'none'"});return res.end(html.replace('<head>',`<head><script>window.EVALAI_DESKTOP={token:${JSON.stringify(TOKEN)},base:'http://127.0.0.1:${PORT}/v1',ver:'${VER}',exeNew:${JSON.stringify(UPD.exeNew)},exeUrl:${JSON.stringify(UPD.url||'')},appVer:${JSON.stringify(verOf(html))}}</script>`))}
 const auth=String(req.headers.authorization||'').replace(/^Bearer\s+/i,'').trim()||String(req.headers['x-api-key']||'').trim();
 const url=req.url.replace(/\?.*$/,'').replace(/\/+$/,'');
 /* v21: 신원 확인 — 켜질 때 이미 8787을 쓰는 프로그램이 진짜 이 프로그램인지(암호를 아는지) 암호를 보내지 않고 확인 */
 if(req.method==='GET'&&url==='/whoami'){const n=String(new URLSearchParams(req.url.split('?')[1]||'').get('n')||'');if(!/^[a-f0-9]{32}$/.test(n))return err(res,400,'n');return send(res,200,{app:'eval-ai-cli-bridge',ver:VER,proof:proof(n)})}
 if(req.method==='GET'&&(url===''||url==='/')){const m=models();return send(res,200,{ok:true,app:'eval-ai-cli-bridge',ver:VER,cli:{...HAS,claudePath:auth===TOKEN?CLIP.claude||'':undefined},login:auth===TOKEN?loginHint():undefined,ready:m.length>0,paired:auth===TOKEN})}
 /* v21: 짝짓기(/pair)·주소 처리기 허락(/approve)은 뺌 — 앱 화면이 암호를 직접 받으므로 필요 없고, 다른 웹사이트가 암호를 얻는 통로가 될 수 있었음 */
 if(auth!==TOKEN)return err(res,401,'중계 암호가 맞지 않습니다. 앱 설정의 API 키 칸에 중계 창에 나온 암호를 넣으세요.');
 if(req.method==='POST'&&url==='/setcli'){let b='';req.on('data',d=>b+=d);req.on('end',()=>{let j={};try{j=JSON.parse(b)}catch{}const n=KINDS.includes(j.name)?j.name:'claude',p=String(j.path||'').trim().replace(/^"|"$/g,'');
   if(p&&!okCli(n,p))return err(res,400,`파일 이름이 ${n}.exe 또는 ${n}.cmd 인 경로만 지정할 수 있습니다: `+p);
   if(p&&!fs.existsSync(p))return err(res,400,'그 경로에 파일이 없습니다: '+p);
   /* v21: 경로를 바꿀 때는 이 컴퓨터 화면에서 사람이 확인해야 함 */
   (p?ask(`${NAME[n]} 위치를 다음 파일로 지정할까요?\n\n${p}\n\n앱에서 직접 [저장]을 누른 경우에만 [예]를 누르세요.`):Promise.resolve(true)).then(y=>{if(!y)return err(res,403,'이 컴퓨터에서 경로 지정을 허용하지 않았습니다.');
    try{if(p)fs.writeFileSync(CLIF(n),p);else fs.unlinkSync(CLIF(n))}catch{}recheck(true);console.log(`CLI 경로 지정: ${n} = ${p||'(자동)'}`);send(res,200,{ok:true,cli:HAS,path:CLIP[n]||''})})});return}
 if(req.method==='POST'&&url==='/cli/connect'){let b='';req.on('data',d=>b+=d);req.on('end',()=>{let j={};try{j=JSON.parse(b)}catch{}const n=KINDS.includes(j.name)?j.name:'claude';if(!/^(ask|install|login|test)$/.test(SET[n].step)){SET[n]={step:'start',msg:'시작'};cliConnect(n)}send(res,200,{ok:true,state:SET[n]})});return}
 if(req.method==='GET'&&url==='/cli/status'){recheck();return send(res,200,{state:SET,cli:HAS,path:CLIP})}
 if(req.method==='GET'&&url==='/update/status')return send(res,200,updStatus());
 if(req.method==='POST'&&url==='/update/check'){update().catch(()=>{}).finally(()=>send(res,200,updStatus()));return}
 if(req.method==='POST'&&url==='/update/exe'){selfUpdate();setTimeout(()=>send(res,200,updStatus()),300);return}
 if(req.method==='POST'&&url==='/quit'){send(res,200,{ok:true});console.log('끄기 요청');setTimeout(()=>process.exit(0),200);return}
 if(req.method==='GET'&&url==='/v1/models')return send(res,200,{object:'list',data:models().map(id=>({id,object:'model'}))});
 if(req.method==='POST'&&url==='/v1/chat/completions'){let b='';req.on('data',d=>{b+=d;if(b.length>60e6)req.destroy()});
  req.on('end',async()=>{let body;try{body=JSON.parse(b)}catch{return err(res,400,'JSON 아님')}
   await slot();const t0=Date.now();try{const r=await chat(body);console.log(`[${new Date().toLocaleTimeString()}] ${body.model} ${((Date.now()-t0)/1000).toFixed(1)}초 · 대기 ${Q.length}`);
    send(res,200,{id:'cli-'+Date.now(),object:'chat.completion',model:body.model,choices:[{index:0,message:{role:'assistant',content:r.text},finish_reason:'stop'}],usage:{...r.usage,total_tokens:r.usage.prompt_tokens+r.usage.completion_tokens}})}
   catch(e){console.log('오류: '+e.message);/* v29: 로그인 안 됨은 다시 시도해도 같으므로 500(앱이 다섯 번 다시 시도) 대신 403 + 표시 */const k=String(body.model||'').split('-cli')[0];if(!e.code&&NOLOGIN.test(e.message)&&KINDS.includes(k))return err(res,403,`[로그인 필요:${k}] ${NAME[k]}에 로그인되어 있지 않습니다 — ${e.message.slice(0,160)}`);err(res,e.code||500,e.message)}finally{free()}});return}
 err(res,404,'없는 주소')}).listen(PORT,'127.0.0.1',()=>{
 console.log('──────────────────────────────────────────────');
 console.log(` 통합 평가 도우미 CLI 중계(v${VER})가 켜졌습니다. ${new Date().toLocaleString()}`);
 console.log(` 서버 주소 : http://127.0.0.1:${PORT}/v1`);
 console.log(` 중계 암호 : ${TOKEN}   (앱의 🔗 연결 버튼이 자동으로 받아 갑니다)`);
 console.log(` 쓸 수 있는 CLI: ${KINDS.filter(k=>HAS[k]).map(k=>NAME[k]).join(', ')||'없음 — 앱 설정의 [연결] 버튼으로 설치하세요'}`);
 console.log('──────────────────────────────────────────────');if(onReady)onReady()}).on('error',e=>{console.error(e.code==='EADDRINUSE'?`포트 ${PORT}을(를) 이미 쓰고 있습니다. 중계가 이미 켜져 있는지 확인하세요.`:e.message);if(onReady&&e.code==='EADDRINUSE')box(`다른 프로그램이 127.0.0.1:${PORT}을(를) 쓰고 있어 앱을 열지 못했습니다. 컴퓨터를 다시 시작한 뒤 다시 실행하세요.`,'Warning');process.exit(1)});}

/* ===== v18: 통합 평가 도우미 데스크톱(EvalAI.exe 하나) =====
   더블클릭 → (처음 한 번 확인) → 이 프로그램이 앱 화면과 Claude CLI 연결을 함께 맡고, Edge 앱 창으로 엽니다. 중계 설치·주소 확인·암호 없음.
   다시 실행하면 이미 켜진 것을 찾아 창만 엽니다. 아래 v17 기능(--install 중계 설치, evalai-cli:// 주소)도 그대로 둠. */
const SEA=(()=>{try{const s=require('node:sea');return s.isSea()?s:null}catch{return null}})();
/* 업데이트: 켤 때 GitHub의 app/version.json을 보고 새 앱 화면(app/index.html)을 받아 %LOCALAPPDATA%\\EvalAI-CLI\\app-cache.html에 둠 → exe를 바꾸지 않아도 새 기능. 연결 프로그램 자체가 바뀌면(exeMin) 앱이 새 exe를 받으라고 알림 */
const UPD_REPO=process.env.EVALAI_REPO||'aks-sci-lab/exam_manage',UPD_BRANCH='main',UPD_RAW=r=>`https://raw.githubusercontent.com/${UPD_REPO}/${UPD_BRANCH}/${r}`;
const CACHE=path.join(D,'app-cache.html'),CMAN=path.join(D,'app-cache.manifest.json');let UPD={exeNew:'',notes:'',checked:false,latestApp:'',latestExe:'',zipSha:'',url:'',step:'',msg:'',at:0};
/* v21: 업데이트 서명 확인 — app/version.json에 desktop/sign.js로 붙인 ed25519 서명(app/version.json.sig)이 아래 공개 키와 맞고,
   받은 app/index.html의 SHA-256이 version.json의 sha256과 같을 때만 씀. 서명 열쇠(개인 키)는 저장소에 없음 → GitHub 계정·저장소만 털려서는 가짜 업데이트를 못 넣음 */
const UPD_PUB=crypto.createPublicKey({key:Buffer.from('MCowBQYDK2VwAyEAH/OAP26MuSCdlZEwM23HCPeKTec0M7PUZ9A48Y+sVmA=','base64'),format:'der',type:'spki'});
const sigOk=(txt,sig)=>{try{return !!txt&&!!sig&&crypto.verify(null,Buffer.from(txt,'utf8'),UPD_PUB,Buffer.from(String(sig).trim(),'base64'))}catch{return false}};
const sha=t=>crypto.createHash('sha256').update(Buffer.from(t,'utf8')).digest('hex');
const EXE_OK=u=>/^https:\/\/github\.com\/aks-sci-lab\/exam_manage\//.test(u);
const verOf=h=>(/<meta name="evalai-ver" content="([\d.]+)"/.exec(h||'')||[])[1]||'0';
const vgt=(a,b)=>{const x=String(a).split('.').map(Number),y=String(b).split('.').map(Number);for(let i=0;i<Math.max(x.length,y.length);i++){if((x[i]||0)!==(y[i]||0))return(x[i]||0)>(y[i]||0)}return false};
function get(u,ms=5000){return new Promise(ok=>{try{const r=require('https').get(u,{timeout:ms,headers:{'User-Agent':'evalai-desktop','Cache-Control':'no-cache'}},res=>{if(res.statusCode!==200){res.resume();return ok(null)}let b='';res.setEncoding('utf8');res.on('data',d=>b+=d);res.on('end',()=>ok(b))});r.on('timeout',()=>{r.destroy();ok(null)});r.on('error',()=>ok(null))}catch{ok(null)}})}
async function update(){if(!/^[\w.-]+\/[\w.-]+$/.test(UPD_REPO))return;UPD.checked=true;const t=Date.now(),[j,sg]=await Promise.all([get(UPD_RAW('app/version.json')+'?t='+t,4000),get(UPD_RAW('app/version.json.sig')+'?t='+t,4000)]);
 if(!sigOk(j,sg)){if(j)console.log('업데이트 정보의 서명이 맞지 않아 업데이트하지 않습니다');return}let v=null;try{v=JSON.parse(j)}catch{}if(!v)return;
 if(v.exeMin&&vgt(v.exeMin,VER)&&EXE_OK(String(v.exeUrl||''))){UPD.exeNew=String(v.exe||v.exeMin);UPD.url=String(v.exeUrl)}UPD.notes=String(v.notes||'');
 /* v25: 서명된 정보에서 최신 판·exe zip 지문을 기억(앱의 '업데이트 확인'·'지금 업데이트'가 씀) */
 UPD.latestApp=String(v.app||'');UPD.latestExe=String(v.exe||'');UPD.at=Date.now();if(EXE_OK(String(v.exeUrl||''))){UPD.url=String(v.exeUrl);UPD.zipSha=/^[a-f0-9]{64}$/.test(v.exeZipSha256||'')?v.exeZipSha256:''}
 const cur=verOf(appHtml());if(v.app&&vgt(v.app,cur)&&/^[a-f0-9]{64}$/.test(v.sha256||'')){const h=await get(UPD_RAW('app/index.html')+'?t='+Date.now(),20000);
  if(h&&verOf(h)===String(v.app)&&sha(h)===v.sha256){try{fs.writeFileSync(CACHE+'.tmp',h);fs.writeFileSync(CMAN,JSON.stringify({v:j,sig:String(sg).trim()}));fs.renameSync(CACHE+'.tmp',CACHE);APPH=h;console.log('앱 화면 업데이트(서명 확인): '+cur+' → '+v.app)}catch(e){console.log('업데이트 저장 실패: '+e.message)}}
  else if(h)console.log('받은 앱 화면이 서명된 정보와 달라 쓰지 않습니다')}}
let APPH=null;function appHtml(){if(APPH==null){let e='',c='';try{e=SEA?SEA.getAsset('app.html','utf8'):fs.readFileSync(process.env.EVALAI_HTML||path.join(__dirname,'app.html'),'utf8')}catch{}try{c=fs.readFileSync(CACHE,'utf8')}catch{}
  /* v21: 저장해 둔 새 화면도 켤 때마다 서명된 정보와 다시 대조 */
  if(c){let ok=false;try{const m=JSON.parse(fs.readFileSync(CMAN,'utf8'));ok=sigOk(m.v,m.sig)&&JSON.parse(m.v).sha256===sha(c)}catch{}if(!ok)c=''}
  APPH=c&&vgt(verOf(c),verOf(e))?c:e}return APPH}
/* ===== v25: exe 스스로 업데이트 — 서명된 version.json의 exeZipSha256과 같은 zip만 받아 풀고, 지금 exe를 새 것으로 바꾼 뒤 다시 켬 ===== */
const UHOST=/^https:\/\/(github\.com|raw\.githubusercontent\.com|objects\.githubusercontent\.com|media\.githubusercontent\.com)\//;
function getBuf(u,ms=120000,hop=0){return new Promise(ok=>{if(!UHOST.test(u)||hop>5)return ok(null);try{const r=require('https').get(u,{timeout:ms,headers:{'User-Agent':'evalai-desktop'}},res=>{
  if([301,302,303,307,308].includes(res.statusCode)&&res.headers.location){res.resume();return getBuf(new URL(res.headers.location,u).href,ms,hop+1).then(ok)}
  if(res.statusCode!==200){res.resume();return ok(null)}const B=[];let n=0;res.on('data',d=>{n+=d.length;if(n>300e6){r.destroy();ok(null)}else{B.push(d);if(UPD.step==='download')UPD.msg=`받는 중… ${(n/1e6).toFixed(0)}MB`}});res.on('end',()=>ok(Buffer.concat(B)))});
 r.on('timeout',()=>{r.destroy();ok(null)});r.on('error',()=>ok(null))}catch{ok(null)}})}
const ustep=(st,m)=>{UPD.step=st;UPD.msg=m;console.log(`[업데이트] ${st} ${m}`)};
async function selfUpdate(){if(/^(download|verify|install|restart)$/.test(UPD.step))return;
 try{if(!WIN)return ustep('fail','프로그램 자동 업데이트는 Windows에서만 됩니다.');
  ustep('download','최신 정보 확인 중…');await update();
  if(!(UPD.latestExe&&vgt(UPD.latestExe,VER)))return ustep('none',`이미 최신 프로그램(v${VER})입니다.`);
  if(!UPD.zipSha||!EXE_OK(UPD.url))return ustep('fail','서명된 업데이트 정보에 exe 지문이 없어 자동으로 바꿀 수 없습니다. 받으러 가기로 직접 받아 주세요.');
  ustep('download','받는 중…');const z=await getBuf(UPD.url);if(!z)return ustep('fail','새 프로그램을 받지 못했습니다(인터넷 연결 확인).');
  ustep('verify','확인 중…');if(crypto.createHash('sha256').update(z).digest('hex')!==UPD.zipSha)return ustep('fail','받은 파일이 서명된 지문과 달라 쓰지 않았습니다.');
  ustep('install','설치 중…');const W=path.join(D,'upd');try{fs.rmSync(W,{recursive:true,force:true})}catch{}fs.mkdirSync(W,{recursive:true});const zp=path.join(W,'EvalAI.zip');fs.writeFileSync(zp,z);
  try{execFileSync('tar',['-xf',zp,'-C',W],{windowsHide:true,stdio:'ignore'})}catch{try{execFileSync('powershell',['-NoProfile','-Command',`Expand-Archive -LiteralPath '${zp.replace(/'/g,"''")}' -DestinationPath '${W.replace(/'/g,"''")}' -Force`],{windowsHide:true,stdio:'ignore'})}catch{}}
  const NEW=path.join(W,'EvalAI.exe');if(!fs.existsSync(NEW))return ustep('fail','새 프로그램 압축을 풀지 못했습니다.');
  /* 실행 중인 exe는 지울 수 없지만 이름은 바꿀 수 있음 → 지금 것을 .old로 바꾸고 그 자리에 새 것을 둠. 안 되면(쓰기 막힌 폴더) 내 폴더에 설치하고 바탕화면 바로 가기를 만듦 */
  let target=SELF;const OLD=SELF+'.old';
  try{try{fs.unlinkSync(OLD)}catch{}fs.renameSync(SELF,OLD);try{fs.copyFileSync(NEW,SELF)}catch(e){fs.renameSync(OLD,SELF);throw e}}
  catch{target=path.join(D,'EvalAI.exe');try{fs.copyFileSync(NEW,target)}catch{return ustep('fail','새 프로그램을 설치하지 못했습니다. 받으러 가기로 직접 받아 주세요.')}
   try{execFileSync('powershell',['-NoProfile','-Command',`$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\\통합 평가 도우미.lnk');$s.TargetPath='${target.replace(/'/g,"''")}';$s.Save()`],{windowsHide:true,stdio:'ignore'})}catch{}}
  ustep('restart',`새 프로그램(v${UPD.latestExe})으로 다시 켜는 중… 잠시 뒤 화면이 저절로 새로 고쳐집니다.`);
  spawn(target,['--updated'],{detached:true,stdio:'ignore',windowsHide:true,cwd:path.dirname(target)}).unref();
  setTimeout(()=>process.exit(0),800)}
 catch(e){ustep('fail','업데이트 실패: '+e.message)}}
const updStatus=()=>({exe:VER,app:verOf(appHtml()),latestApp:UPD.latestApp,latestExe:UPD.latestExe,exeAvail:!!(UPD.latestExe&&vgt(UPD.latestExe,VER)),must:!!UPD.exeNew,auto:WIN&&!!UPD.zipSha,url:UPD.url||'',notes:UPD.notes,step:UPD.step,msg:UPD.msg,at:UPD.at});
function openWin(){const url=`http://127.0.0.1:${PORT}/app`;if(!WIN){try{spawn(process.platform==='darwin'?'open':'xdg-open',[url],{detached:true,stdio:'ignore'}).unref()}catch{}return url}
 const C=[path.join(process.env['ProgramFiles(x86)']||'','Microsoft\\Edge\\Application\\msedge.exe'),path.join(process.env.ProgramFiles||'','Microsoft\\Edge\\Application\\msedge.exe'),path.join(process.env.LOCALAPPDATA||'','Microsoft\\Edge\\Application\\msedge.exe'),path.join(process.env.ProgramFiles||'','Google\\Chrome\\Application\\chrome.exe'),path.join(process.env['ProgramFiles(x86)']||'','Google\\Chrome\\Application\\chrome.exe'),path.join(process.env.LOCALAPPDATA||'','Google\\Chrome\\Application\\chrome.exe')];
 const b=C.find(p=>{try{return fs.existsSync(p)}catch{return false}});
 if(b)spawn(b,['--app='+url,'--window-size=1440,920'],{detached:true,stdio:'ignore'}).unref();else spawn('cmd',['/c','start','',url],{detached:true,stdio:'ignore',windowsHide:true}).unref();return url}
async function desktop(upd){const CF=path.join(D,'desktop-ok.txt');
 if(upd){await sleep(1500);try{fs.unlinkSync(SELF+'.old')}catch{}try{fs.rmSync(path.join(D,'upd'),{recursive:true,force:true})}catch{}}/* v25: 스스로 업데이트한 뒤 — 예전 exe(.old)·내려받은 파일 정리, 창은 앱이 스스로 새로 고침 */
 if(!fs.existsSync(CF)){const y=await ask('통합 평가 도우미(데스크톱)가 이 컴퓨터의 Claude Code를 쓰도록 할까요?\n\n· 출제·문제 코치·채점·세특의 AI 요청(문항, 그리고 채점·세특 때는 학생 답안·보고서)이 이 컴퓨터의 Claude Code(또는 Gemini CLI)를 거쳐 Anthropic·Google로 전송되고, 그 계정 사용량으로 계산됩니다.\n· 이 프로그램은 이 컴퓨터 안(127.0.0.1)에서만 열리고, CLI에는 읽기 도구만 줍니다.\n· 아니요를 누르면 앱은 열리고, AI는 설정에서 API 키로 쓸 수 있습니다.');try{fs.writeFileSync(CF,y?'yes':'no')}catch{}}
 await cleanupOld().catch(()=>{});
 /* v21: 포트 선점 막기 — 8787에서 답하는 것이 같은 암호를 가진 v21 이상이면 창만 엶. 예전 판(v20 이하)이면 끄고 새로 켬. 그 밖의 프로그램이면 창을 열지 않고 알림 */
 /* v23: 이미 켜진 것이 '내 것'(같은 암호)이면 — 같은 판 이상이면 창만 열고, 예전 판이면 끄고 새로 켬(v22에서는 예전 v21을 남의 것으로 잘못 보고 막았음).
    답이 늦어도(바쁠 때) 몇 번 다시 물음 */
 let n='',w=null;for(let k=0;k<3;k++){n=crypto.randomBytes(16).toString('hex');w=await getNoAuth('/whoami?n='+n);if(!w||w.proof)break;await sleep(700)}
 const mine=!!(w&&w.proof===proof(n));
 if(mine&&+w.ver>=+VER){openWin();return}
 if(mine)await stopIt();
 else if(w){const i=await alive();if(i&&i.paired){if(+i.ver>=+VER){openWin();return}await stopIt()}}
 if(w){for(let k=0;k<15&&await getNoAuth('/')!==null;k++)await sleep(400);
  if(await getNoAuth('/')!==null){logToFile();console.log('포트 '+PORT+'을(를) 다른 프로그램이 쓰고 있어 열지 않음');box(`이 컴퓨터의 다른 프로그램이 통합 평가 도우미 자리(127.0.0.1:${PORT})를 쓰고 있어서 앱을 열지 않았습니다(가짜 프로그램이 앱을 흉내 내 자료를 가로챌 수 있어서).\n\n대개는 예전 EvalAI가 아직 켜져 있는 경우입니다:\n1) Ctrl+Shift+Esc로 작업 관리자를 엽니다.\n2) 'EvalAI' 또는 'evalai-cli'를 골라 [작업 끝내기]를 누릅니다.\n3) EvalAI.exe를 다시 실행합니다.\n\n그래도 이 창이 뜨면 컴퓨터를 다시 시작해 보세요.`,'Warning');return}}
 rotateToken();/* 켤 때마다 새 암호 — 예전 암호가 새어 나갔어도 쓸모없게 */
 logToFile();cleanTmp();await update();serve(()=>{if(!upd)setTimeout(openWin,300)});setInterval(()=>update().catch(()=>{}),6*3600e3)}
/* v21: 예전 v16·v17 CLI 중계 기능(설치·시작 프로그램·evalai-cli:// 주소·짝짓기)은 뺐음. 예전 것이 이 컴퓨터에 있으면 켤 때 찾아서 지움 */
const EXE=path.join(D,'evalai-cli.exe'),LOG=path.join(D,'bridge-log.txt'),SELF=process.execPath,{execFileSync}=require('child_process');
const box=(t,icon='Information')=>{if(!WIN){console.log(t);return}try{const ps=`Add-Type -AssemblyName System.Windows.Forms;$f=New-Object System.Windows.Forms.Form -Property @{TopMost=$true;ShowInTaskbar=$false};[void][System.Windows.Forms.MessageBox]::Show($f,'${t.replace(/'/g,"''")}','통합 평가 도우미','OK','${icon}')`;execFileSync('powershell',['-NoProfile','-STA','-WindowStyle','Hidden','-EncodedCommand',Buffer.from(ps,'utf16le').toString('base64')],{windowsHide:true})}catch{}};
const reg=(...a)=>{try{execFileSync('reg',a,{windowsHide:true,stdio:'ignore'});return true}catch{return false}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
/* v24: 비정상 종료로 남은 임시 폴더(eval-ai-*, 1시간 넘은 것) 지우기 — 학생 답안 이미지가 남지 않게 */
function cleanTmp(){try{const T=os.tmpdir(),now=Date.now();for(const d of fs.readdirSync(T)){if(!/^eval-ai-/.test(d))continue;const p=path.join(T,d);try{const st=fs.statSync(p);if(st.isDirectory()&&now-st.mtimeMs>3600e3)fs.rmSync(p,{recursive:true,force:true})}catch{}}}catch{}}
const proof=n=>crypto.createHmac('sha256',TOKEN).update('evalai-whoami:'+n).digest('hex');
/* 암호 없이 묻기(가짜 프로그램에 암호를 넘기지 않게) */
function getNoAuth(p){return new Promise(ok=>{const r=http.request({host:'127.0.0.1',port:PORT,path:p,method:'GET',timeout:4000},res=>{let b='';res.on('data',d=>b+=d);res.on('end',()=>{try{ok(JSON.parse(b))}catch{ok({})}})});r.on('error',()=>ok(null));r.on('timeout',()=>{r.destroy();ok({})});r.end()})}
function rotateToken(){TOKEN=crypto.randomBytes(32).toString('hex');try{fs.writeFileSync(TF,TOKEN,{mode:0o600});fs.chmodSync(TF,0o600)}catch{}}
function req(method,p){return new Promise(ok=>{let tok='';try{tok=fs.readFileSync(TF,'utf8').trim()}catch{}
 const r=http.request({host:'127.0.0.1',port:PORT,path:p,method,headers:{Authorization:'Bearer '+tok},timeout:4000},res=>{let b='';res.on('data',d=>b+=d);res.on('end',()=>{try{ok(JSON.parse(b))}catch{ok(null)}})});r.on('error',()=>ok(null));r.on('timeout',()=>{r.destroy();ok(null)});r.end()})}
const alive=async()=>{const d=await req('GET','/');return d&&d.app==='eval-ai-cli-bridge'?d:null};
async function stopIt(){if(!await alive())return;await req('POST','/quit');for(let i=0;i<20&&await alive();i++)await sleep(200)}
function logToFile(){try{const st=fs.statSync(LOG);if(st.size>2e6)fs.renameSync(LOG,LOG+'.old')}catch{}const w=(...a)=>{try{fs.appendFileSync(LOG,a.map(String).join(' ')+'\n')}catch{}};console.log=w;console.error=w}
async function cleanupOld(){if(!WIN)return[];const found=[];
 const RUN='HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',PROTO='HKCU\\Software\\Classes\\evalai-cli',UN='HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\EvalAI-CLI';
 const STARTUP=path.join(process.env.APPDATA||path.join(os.homedir(),'AppData','Roaming'),'Microsoft','Windows','Start Menu','Programs','Startup','EvalAI-CLI.vbs');
 const files=[EXE,STARTUP,...['run.vbs','ai-cli-bridge.js','installer.bat','uninstall.bat','b64.txt'].map(f=>path.join(D,f))].filter(f=>path.resolve(f).toLowerCase()!==path.resolve(SELF).toLowerCase());
 const hasRun=reg('query',RUN,'/v','EvalAI-CLI'),hasProto=reg('query',PROTO),hasUn=reg('query',UN),fx=files.filter(f=>{try{return fs.existsSync(f)}catch{return false}});
 if(!hasRun&&!hasProto&&!hasUn&&!fx.length)return found;
 /* 켜져 있는 예전 중계 끄기 */
 const i=await alive();if(i&&+i.ver<+VER)await stopIt();
 try{execFileSync('powershell',['-NoProfile','-Command',`Get-CimInstance Win32_Process | Where-Object { ($_.Name -eq 'node.exe' -and $_.CommandLine -like '*ai-cli-bridge.js*') -or ($_.ExecutablePath -and $_.ExecutablePath -ieq '${EXE.replace(/'/g,"''")}') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`],{windowsHide:true,stdio:'ignore'})}catch{}
 if(hasRun&&reg('delete',RUN,'/v','EvalAI-CLI','/f'))found.push('Windows 시작 때 자동 실행');
 if(hasProto&&reg('delete',PROTO,'/f'))found.push('evalai-cli:// 주소 처리기');
 if(hasUn&&reg('delete',UN,'/f'))found.push('앱 목록의 \'통합 평가 도우미 CLI 중계\'');
 for(const f of fx){let ok=false;for(let k=0;k<8&&!ok;k++){try{fs.unlinkSync(f);ok=true}catch{await sleep(300)}}found.push(path.basename(f)+(ok?'':' (지우지 못함)'))}
 console.log('예전 CLI 중계 정리: '+found.join(', '));
 box('예전 CLI 중계(v16·v17)가 이 컴퓨터에 있어서 끄고 지웠습니다.\n\n지운 것: '+found.join(', ')+'\n\n이제 데스크톱 앱(EvalAI.exe)만 쓰면 됩니다. 앱 자료는 그대로입니다.');
 return found}
(async()=>{const a=process.argv.slice(2).filter(x=>!/^--?$/.test(x));
 if(a.some(x=>/^evalai-cli:/i.test(x)))return;/* 예전 주소 처리기로 불려도 아무것도 하지 않음 */
 if(a.includes('--uninstall')||a.includes('--cleanup')){await cleanupOld();return}
 if(a.includes('--foreground')||!WIN){rotateToken();cleanTmp();return serve()}/* macOS·리눅스, 또는 화면에 기록을 보며 실행(v24: 이때도 켤 때마다 새 암호) */
 return desktop(a.includes('--updated'))})();
