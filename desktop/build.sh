#!/usr/bin/env bash
# 데스크톱 exe(EvalAI.exe) 만들기 — Node.js 22.23.5 Windows 실행 파일에 앱(app/index.html)과 desktop/evalai.js를 넣음(Node SEA)
set -euo pipefail
cd "$(dirname "$0")"
NODEV=${NODEV:-22.23.5}
[ -f node-win.exe ] || curl -sSLo node-win.exe "https://nodejs.org/dist/v$NODEV/win-x64/node.exe"
# 받은 node.exe가 Node.js 공식 체크섬과 같은지 확인(다르면 멈춤)
WANT=$(curl -sSL "https://nodejs.org/dist/v$NODEV/SHASUMS256.txt" | awk '$2=="win-x64/node.exe"{print $1}')
GOT=$(sha256sum node-win.exe | cut -d' ' -f1)
[ -n "$WANT" ] && [ "$WANT" = "$GOT" ] || { echo "node-win.exe 체크섬이 맞지 않습니다($GOT ≠ $WANT)"; exit 1; }
cat > sea-config.json <<J
{"main":"evalai.js","output":"sea-prep.blob","disableExperimentalSEAWarning":true,"useCodeCache":false,"useSnapshot":false,"assets":{"app.html":"../app/index.html"}}
J
node --experimental-sea-config sea-config.json
cp node-win.exe EvalAI.exe
npx -y postject@1.0.0-alpha.6 EvalAI.exe NODE_SEA_BLOB sea-prep.blob --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2
# 창 없이 실행(GUI 서브시스템)·깨진 서명 항목 지우기
python3 - <<'P'
import struct
p='EvalAI.exe';b=bytearray(open(p,'rb').read());pe=struct.unpack_from('<I',b,0x3C)[0];opt=pe+24
struct.pack_into('<H',b,opt+68,2);struct.pack_into('<II',b,opt+112+32,0,0);struct.pack_into('<I',b,opt+64,0);open(p,'wb').write(b)
P
rm -f EvalAI.zip && zip -9 -q EvalAI.zip EvalAI.exe && ls -la EvalAI.exe EvalAI.zip
