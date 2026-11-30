#!/usr/bin/env node
/* 업데이트 서명: app/index.html의 SHA-256을 app/version.json에 적고, version.json에 ed25519 서명(app/version.json.sig)을 붙임.
   데스크톱 프로그램(v21~)은 이 서명이 맞을 때만 새 앱 화면을 씀.
   실행: node desktop/sign.js <서명 열쇠(개인 키) PEM 파일 경로>
   서명 열쇠는 저장소에 절대 올리지 않습니다(.gitignore). 공개 키는 desktop/evalai.js의 UPD_PUB에 들어 있습니다. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const keyPath = process.argv[2] || process.env.EVALAI_SIGN_KEY;
if (!keyPath) { console.error('사용법: node desktop/sign.js <개인 키 PEM 경로>'); process.exit(1); }
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'app/index.html'), 'utf8');
const ver = (/<meta name="evalai-ver" content="([\d.]+)"/.exec(html) || [])[1];
if (!ver) { console.error('app/index.html에 evalai-ver가 없습니다'); process.exit(1); }
const vf = path.join(root, 'app/version.json');
const v = JSON.parse(fs.readFileSync(vf, 'utf8'));
v.app = ver;
v.sha256 = crypto.createHash('sha256').update(Buffer.from(html, 'utf8')).digest('hex');
const zip = path.join(root, 'release/EvalAI.zip');
if (fs.existsSync(zip)) v.exeZipSha256 = crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex');
const txt = JSON.stringify(v, null, 1);
const key = crypto.createPrivateKey(fs.readFileSync(keyPath));
const sig = crypto.sign(null, Buffer.from(txt, 'utf8'), key).toString('base64');
/* 공개 키가 evalai.js에 든 것과 같은지 확인 */
const pub = crypto.createPublicKey(key).export({ type: 'spki', format: 'der' }).toString('base64');
if (!fs.readFileSync(path.join(__dirname, 'evalai.js'), 'utf8').includes(pub)) { console.error('이 열쇠의 공개 키가 evalai.js의 UPD_PUB와 다릅니다'); process.exit(1); }
fs.writeFileSync(vf, txt);
fs.writeFileSync(vf + '.sig', sig + '\n');
console.log(`서명했습니다: app ${ver}, sha256 ${v.sha256.slice(0, 12)}…`);
