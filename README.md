# 통합 평가 도우미

교사가 쓰는 평가 도구입니다. 정기고사·서술형·수행평가의 출제(🧑‍🏫 문제 코치), 채점, 시험 원안 검토, 학생 자기 보고서 → 세특 초안까지 한 화면에서 합니다.

## 쓰는 법

**데스크톱(권장, Windows)**
1. [Releases](https://github.com/aks-sci-lab/exam_manage/releases/latest)에서 `EvalAI.zip`을 받아 압축을 풀고 `EvalAI.exe`를 실행합니다.
2. 처음 한 번 "이 컴퓨터의 Claude Code를 쓰도록 할까요?"에 [예]를 누르면, 앱 창이 열리고 이 컴퓨터의 Claude Code(또는 Gemini CLI)에 바로 연결됩니다. API 키가 필요 없습니다.
   - Claude Code가 설치·로그인되어 있어야 합니다.
   - 서명이 없는 프로그램이라 Windows가 "PC 보호" 창을 띄우면 [추가 정보 → 실행]을 누르세요.

**웹(HTML 파일)**: `app/index.html`을 받아 브라우저로 열고, 첫 화면 ⚙ 기초 설정에서 API 키(Claude·Gemini) 또는 로컬 AI를 고릅니다.

## 업데이트
데스크톱 앱은 켤 때마다 이 저장소의 `app/version.json`을 확인해 새 앱 화면(`app/index.html`)을 받아 씁니다. 기능 업데이트는 exe를 바꿀 필요가 없습니다. 연결 프로그램 자체가 바뀔 때만(`exeMin`) 앱이 새 exe를 받으라고 알립니다.

## 자료와 개인정보
- 평가 자료(문항·답안·점수·보고서)는 각 컴퓨터의 브라우저 저장소에만 있고 이 저장소에는 올라오지 않습니다. 평가마다 ⋯ 관리 → 💾 백업 저장으로 파일을 남겨 두세요.
- 데스크톱 앱과 HTML 파일은 저장 위치가 달라서, 옮길 때는 백업 저장 → 불러오기를 쓰세요.
- AI로 보내는 내용은 각 기능의 안내 창에 적혀 있습니다(학생 이름·학번은 가려 보냄).

## 구조
- `app/index.html` — 앱 전체(단일 HTML). `app/version.json` — 업데이트 정보.
- `desktop/evalai.js` — 데스크톱 프로그램(앱 화면 제공 + Claude Code·Gemini CLI 연결 + 업데이트). `desktop/build.sh`로 `EvalAI.exe`(Node.js SEA)를 만듭니다.
