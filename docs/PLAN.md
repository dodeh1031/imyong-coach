# imyong-coach 유지보수·확장 계획 (2026-12-09)

브랜치: `refactor/scale-feedback-oauth` · 작성 기준 커밋 `f62b183`
이 문서는 "무엇을, 왜, 어떤 순서로, 무엇을 일부러 안 하는지"를 정하는 결정 문서입니다.

---

## 0. 현재 상태 진단 (Phase 0)

### 누구를 위한 앱인가
- **사용자**: 초등 특수교사 임용 2차를 준비하는 수험생(그리고 스터디·지도 교사). 채점표가 『끈기 임용 2차 초등특수』·『2025 유·초등 특수교사 임용시험의 모든 것』을 융합해 만들어져 있고, 프롬프트도 "한국 초등 특수교사 임용시험 2차 평가위원"으로 설정돼 있음.
- **핵심 루프**: 문제(문제지 글·사진·PDF·시간 조건) 입력 → 웹캠 녹화 또는 영상 업로드(실전 모드는 구상 타이머 → 자동 녹화) → 브라우저에서 ffmpeg.wasm 압축(480p·1fps·16kHz 모노) → 서버가 Gemini Files API 업로드 → Gemini 멀티모달 **한 번의 호출**로 발화 기록 + 구간 피드백 + 채점표 점수 + 대체 발문/답변 + 점검표 + 총평(Structured Output) → 코드가 검증·보정(`normalize.ts`) → 리포트 → 기록(IndexedDB) → 지난 피드백 반영 확인·구간 다시 연습·다음 연습 계획.
- **모드**: 수업실연(도입·전개·정리, 수업 조건 충족, 수업 흐름 22항목), 심층면접(구상형·즉답형, 문항별 4요소 점수·유형 type 1~10, 자기점검표, 스터디 양식). 지도안·수업나눔 전용 모드는 **없음**.

### AI 호출과 키
- 키는 서버 `.env.local`의 `GEMINI_API_KEY` 하나. 브라우저로 나가지 않음(이미 "키는 서버에만" 원칙이 지켜지고 있음).
- 서버는 `127.0.0.1`에만 열리고, 모든 API 라우트가 `foreignRequestReason()`으로 localhost·same-origin만 받음(DNS 리바인딩 방어 포함).
- 재시도(5xx·429·연결 끊김, 최대 2회), 스키마 거부 시 지시문 폴백, mediaResolution 거부 시 폴백, 분석 작업 복구(`.data/analysis-jobs/`)까지 이미 견고함.

### 상태는 어디에
- 분석 기록·문제 보관함·설정: **브라우저 IndexedDB/localStorage**. 학교·집 사이는 드라이브 폴더 동기화·JSON 백업.
- 서버 쪽 상태: 진행 중 작업(메모리 + `.data/analysis-jobs/*.json`, 24시간)뿐. DB 없음.

### 약한 곳 (이번 작업이 겨냥하는 것)
| 문제 | 영향 |
| --- | --- |
| **한 사람·한 PC 전제**: localhost 전용, 로그인 없음, 키 하나 | 여러 사람에게 열 수 없음. 열면 누구나 운영자 키로 분석 가능 |
| 요청 제한·할당량·비용 상한 없음 | 공개 배포 시 비용 폭주 위험 |
| 분석 작업 번호만 알면 결과 조회·취소 가능 | 다중 사용자에서 남의 결과 열람(작업 번호는 UUID라 추측은 어렵지만 소유자 확인이 없음) |
| 설정이 `process.env`를 곳곳에서 직접 읽음, 검증 없음 | 배포 설정 실수를 늦게 발견 |
| 로그가 `console.*` 자유 형식 | 다중 사용자 운영 시 추적 불가 |
| AI 호출 전체 제한 시간 없음(재시도만 있음) | 걸린 요청이 서버 자원을 붙잡음 |
| AI 제공자가 Gemini에 하드코딩 | 사용자가 이미 낸 구독(ChatGPT)이나 다른 키를 쓸 수 없음 |
| **프롬프트 버전 없음, 피드백 품질 회귀 점검 없음** | 지시문을 고쳐도 좋아졌는지/나빠졌는지 알 수 없음 |
| 심층면접 꼬리질문이 "만능틀 답변의 ifStuck 한 줄"에만 있음, 두괄식 판단이 영역 점수에 묻힘 | 실제 면접(추가 질문·두괄식 요구)에 비해 연습 포인트가 약함 |
| 단위 테스트가 Playwright e2e 실행기 안에만 있음 | CI에서 빠른 회귀 점검이 어려움 |

---

## 1. 사례 조사 요약 (Phase 1)

| 서비스 | 피드백이 실제로 하는 일 | 임용 면접에 맞는 점 | 안 맞는 점 |
| --- | --- | --- | --- |
| [Google Interview Warmup](https://blog.google/outreach-initiatives/grow-with-google/interview-warmup/) | 답변 받아쓰기 + "직무 관련 용어·자주 쓴 말" 하이라이트, **점수를 매기지 않음** ([SEJ](https://www.searchenginejournal.com/google-launches-tool-for-practicing-job-interviews/450959/)) | 키워드 커버리지 시각화 → 이미 있는 `keywordsCovered/Missed`와 같은 방향 | 채점·평가 기준이 없음. 임용은 채점표가 핵심 |
| [Yoodli](https://yoodli.ai/blog/ai-speech-coaching-explained) | 군말·말 속도·음량·시선 지표, 군말 비율 목표 제시, 타임스탬프 코칭 공유 ([Toastmasters 제휴](https://www.toastmasters.org/about/partnerships/yoodli)) | 전달력 지표는 이미 `speech.ts`에 있음(음절/분·군말·멈춤). 코치 공유는 스터디에 유용 | 영어 중심, 내용 채점 약함 |
| [Huru](https://www.g2.com/products/huru-huru/reviews) | 모바일 모의면접, 전달(속도·군말·바디랭귀지) 중심. "군말만 채점하고 답 내용은 안 본다"는 사용자 지적([포럼](https://www.finalroundai.com/community/t/huru-scored-my-filler-words-but-never-my-actual-answer/236), 경쟁사 커뮤니티라 감안) | 반면교사: **내용 채점(근거 인용)** 이 우리 차별점 | 한국어 미지원 |
| [Big Interview](https://mspoweruser.com/final-round-ai-alternative/) | 질문 은행 + 녹화 답변 AI 피드백 + 커리큘럼 | 문제 은행·커리큘럼 → 우리 "문제 보관함·다음 연습 계획"과 대응 | 일반 취업 면접 |
| [Final Round AI](https://techpoint.africa/guide/final-round-ai-review-2/) | 모의면접 + 실시간 보조(Stealth) + 사후 디브리프 | 사후 디브리프 구조(강점·개선·다음 할 일)는 이미 summary 형식과 같음 | **실시간 몰래 보조는 시험 윤리상 배제** |
| [뷰인터(제네시스랩)](https://apps.apple.com/mt/app/viewinter/id1434802044) | 표정·시선·호감도 등 소프트스킬 지표, 기업용은 지표별 점수·총평([설명](https://wikidocs.net/128261)) | 비언어 관찰(시선 분배·자세)은 자기점검표에 이미 있음 | "호감도" 같은 불투명 점수는 근거 중심 원칙과 충돌 → 채택 안 함 |
| 임용 전용 AI 앱 | 검색에서 **검증 가능한 임용 2차 AI 피드백 앱은 찾지 못함**. 사람 코칭(지도안 첨삭·실연 영상 피드백, [크몽 예](https://kmong.com/gig/618232))이 주류 | 사람 코치가 주는 것(근거·대안 대사·꼬리질문 대비)을 AI가 대체하는 것이 이 앱의 자리 | — |

오픈소스 참고(코디네이터 제공, 구조만 참고·코드 복사 안 함): [Tameyer41/liftoff](https://github.com/Tameyer41/liftoff)(녹음→전사→피드백), [dwain-barnes/interview-room](https://github.com/dwain-barnes/interview-room)(셋업→브리핑→면접→점수 디브리프), [ninadnaik10/speaksure](https://github.com/ninadnaik10/speaksure)(WPM 등 지표+LLM), [amar-chheda/InterviewWarmupLocal](https://github.com/amar-chheda/InterviewWarmupLocal), [adrianhajdin/ai_mock_interviews](https://github.com/adrianhajdin/ai_mock_interviews). GitHub에 임용 2차 전용 오픈소스는 없음(코디네이터 확인).

### 공식 평가 요소 (채점표 근거)
- 법령: 제2차 시험 방법은 시·도교육감이 정함 — [교육공무원 임용후보자 선정경쟁시험규칙](https://ko.wikisource.org/wiki/%EA%B5%90%EC%9C%A1%EA%B3%B5%EB%AC%B4%EC%9B%90_%EC%9E%84%EC%9A%A9%ED%9B%84%EB%B3%B4%EC%9E%90_%EC%84%A0%EC%A0%95%EA%B2%BD%EC%9F%81%EC%8B%9C%ED%97%98%EA%B7%9C%EC%B9%99)(현행은 [국가법령정보센터](https://www.law.go.kr)에서 확인). 2013년 개편으로 2차가 수업실연·심층면접 중심이 됨.
- 경기도교육청 2026학년도 유·초·특수(유·초) 공고(제2025-603호·618호): **교직적성 심층면접 = 교사로서의 적성·교직관·인격 및 소양**, 구상형·즉답형 문항 구성, 수업실연은 평가원 위탁 출제·구상형 — [공고 PDF](https://www.goe.go.kr/resource/goe/na/bbs_2583/2025/12/1c6240f0-5a33-40dd-aaad-85cfd485a885.pdf), [변경사항 안내](https://www.goe.go.kr/resource/goe/na/bbs_2583/2025/09/a4535687-19d6-4951-a6ec-8cdc6a0ccc2c.pdf).
- 서울 2025학년도 공고: 교직적성 심층면접 40점, 수업실연 40~45점, 수업실연 구상 20분·평가 20분 — [공고 PDF](http://att.pmg.co.kr/gosiplan/Files/202412/20241226-sen.pdf).
- 지역·연도마다 문항 수·시간이 다르므로 **시간 조건은 계속 사용자가 입력**(기존 설계 유지). 이번에 채점표 `source`에 공식 평가 요소 근거 줄을 추가.

### "구독 계정으로 AI 쓰기" 조사 (코디네이터 변경 요청 반영)
1차 문서로 확인한 사실과 결정:

| 구독 | 공식 경로 | 결론 |
| --- | --- | --- |
| **ChatGPT Plus/Pro** | **Sign in with ChatGPT(SIWC) — 플랜 사용**. 오픈소스·로컬 실행 앱은 셀프서비스(`client_id=dynamic_agent_client`로 동적 등록), 유료·원격 호스팅 앱은 [관심 신청서](https://openai.com/form/sign-in-with-chatgpt-interest/) 후 승인 — [개요](https://developers.openai.com/siwc/token-sharing-open-source), [등록·로그인](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) | **로컬 모드에 구현**. 호스팅 모드는 OpenAI 승인 전까지 꺼 둠(화면에도 명시) |
| xAI SuperGrok | 공개 제3자 OAuth 등록 경로 없음. 커뮤니티 구현은 Grok CLI의 client ID를 재사용([예](https://github.com/gm2211/skim/pull/210)) | **구현 안 함**(남의 client ID 재사용 금지). xAI는 API 키로만 지원. 공식 등록이 생기면 `responses` 엔진에 토큰 공급자만 추가하면 됨 |
| Claude Pro/Max | 제3자 앱에서 구독 OAuth 금지 — [Claude Code 법적 고지](https://code.claude.com/docs/en/legal-and-compliance.md), [The Register](https://www.theregister.com/2026/02/20/anthropic_clarifies_ban_third_party_claude_access) | **API 키만** |
| Google AI Pro/Ultra | Gemini CLI OAuth를 제3자 앱이 쓰는 것은 약관 위반, API 키가 지원 경로 — [Gemini CLI FAQ](https://geminicli.com/docs/resources/faq/) | **API 키만**(기존 방식) |

SIWC 플랜 사용의 제약(1차 문서, [Preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)):
- `POST https://api.openai.com/v1/responses`만, `store:false`·`stream:true` 필수, `max_output_tokens`·`temperature` 등 금지.
- **입력: 텍스트·이미지·파일만. 오디오·비디오 입력과 전사(transcription) API는 지원 안 함.**
- 리다이렉트는 `http://127.0.0.1:<port>/<고정 경로>`만(‘localhost’ 금지). 토큰: 액세스 1시간, 리프레시 30일(회전), 동시 갱신 직렬화 필요([계정·세션](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions)).
- 한도 초과는 `429 subscription_sharing_usage_limit_exceeded` — 다른 결제 경로로 **몰래 바꾸지 말 것**, "Manage usage"(https://chatgpt.com/settings/usage)를 1순위 행동으로([오류·복구](https://developers.openai.com/siwc/token-sharing-open-source/errors-and-recovery), [UI 지침](https://developers.openai.com/siwc/ui-ux-guidelines)).
- 공식 DevKit([openai/sign-in-with-chatgpt-devkit](https://github.com/openai/sign-in-with-chatgpt-devkit))은 **비상업 라이선스**이고 npm에도 없음 → **코드를 가져오지 않고 문서화된 HTTP API에 직접 구현**(`fetch` + `jose`로 ID 토큰 검증). 이 앱이 나중에 유료화돼도 라이선스 문제가 없음.

**핵심 설계 귀결**: 영상·음성은 ChatGPT 구독으로 보낼 수 없으므로, 구독(및 Gemini 외 키)으로 분석할 때는 **2단계**로 나눔.
1. **인식(Perception)** — Gemini가 영상을 보고 *발화 기록 + 비언어 관찰 로그(시각·자세·시선·자료·판서)* 만 짧게 출력(저렴, 무료 등급 Hydrogen 가능).
2. **채점(Judgment)** — 선택한 엔진(ChatGPT 구독·OpenAI·Claude·Grok 키)이 같은 채점표·같은 지시문으로 발화 기록·관찰 로그·문제지(이미지/PDF)를 읽고 리포트 JSON을 작성 → 기존 검증(`toReport`) 그대로.
- Gemini 엔진(기본)은 지금처럼 **한 번에** 영상을 직접 봄(품질 최고). 2단계 엔진은 영상을 직접 보지 못하므로 비언어 기준 판단이 관찰 로그에 의존한다는 점을 화면·리포트에 표시.

---

## 2. 목표 구조 (Phase 2 결정)

### 배포 모드 두 가지 — 같은 코드
| | `APP_MODE=local` (기본, `시작하기.bat`) | `APP_MODE=hosted` |
| --- | --- | --- |
| 접속 | `127.0.0.1`만, localhost·same-origin 검사(지금과 동일) | 공개 URL(`APP_URL`), Origin/`Sec-Fetch-Site` 검사 |
| 로그인 | 없음(지금과 동일) | **Google·카카오·네이버 OAuth**(better-auth) |
| AI 비용 | 내 `.env.local` 키 또는 **내 ChatGPT 구독** | 운영자 서버 키(할당량·월 예산 상한) |
| 상태 | 브라우저(IndexedDB) | 브라우저 + 서버 SQLite(사용자·세션·사용량) |
| 요구 Node | 20+ (지금과 동일, SQLite 안 씀) → **이후 22.13+로 올림**(Node 20 지원 종료, `@google/genai`·eslint가 22 이상 요구) | 22.13+ (`node:sqlite`) |

### 모듈 경계 (파일 이동 최소화)
```
src/lib/server/     플랫폼(서버 전용): env.ts(zod 설정) · log.ts(구조화 로그) · guard.ts(요청 검사: 모드별 인증·출처)
                    quota.ts(분당 제한·일일 할당량·월 예산) · db.ts(hosted: node:sqlite) · auth.ts(better-auth)
                    secretBox.ts(자격 증명 암호화 저장)
src/lib/ai/         AI 제공자 계층(서버 전용): engines.ts(엔진 목록·결제 주체) · perception.ts(Gemini 인식 단계)
                    responses.ts(OpenAI Responses SSE: ChatGPT 구독·OpenAI·xAI) · anthropic.ts · judge.ts
                    chatgpt/ (SIWC: oauth.ts·store.ts)
src/lib/gemini/     기존 Gemini 제공자(그대로) — 한 번 분석·업로드·연습·점검
src/lib/quality/    피드백 품질: reportLint.ts(결정적 점검) — 서버·평가셋·테스트 공용
src/lib/…           도메인(채점표·스키마·기록·계획 등, 그대로)
src/components/…    UI(그대로 + 엔진 선택·ChatGPT 연결·로그인)
evals/              피드백 평가셋(샘플 리포트 → 기대 점검 결과)
test/               node:test 단위 테스트(Playwright 없이 몇 초)
```
- **추상화 원칙**: 구현이 둘 이상인 곳에만 seam을 둠. "Judge 엔진"은 Gemini(직접)·Responses(구독/OpenAI/xAI)·Anthropic 3가지 → seam 필요. **STT 추상화는 만들지 않음**: 전사는 Gemini가 분석과 같이 하고(인식 단계 포함), 구독 경로는 오디오를 받지 못하므로 두 번째 구현이 없음.

### 저장소 선택: `node:sqlite` (hosted 모드만)
- 왜: Node 22.13+에 내장 → 새 네이티브 의존성 없음(better-sqlite3 빌드 문제 없음), better-auth가 `DatabaseSync`를 직접 지원, 단일 서버 배포(VM·컨테이너 1대)에 충분.
- 한계(`ponytail:` 주석으로 표시): 단일 인스턴스 전제. 서버리스(Vercel 등)·수평 확장이 필요해지면 Postgres(better-auth Kysely 어댑터 교체) + 분당 제한을 Redis로. 분석 기록은 여전히 브라우저에 있으므로 DB가 커지지 않음.
- local 모드는 DB를 아예 열지 않음(필요 없는 SQLite 파일·실험 경고를 만들지 않으려고). ChatGPT 자격 증명은 `.data/chatgpt-credentials.json`(권한 0600, AES-256-GCM 암호화)에 저장 — 1차 문서가 권하는 "로컬 파일" 방식.

### 요청 보호·비용
- 모든 API 라우트 입구를 `guardRequest()` 하나로: local=기존 검사, hosted=세션 필수 + 출처 검사 + (AI 요청이면) 분당 제한 + 일일 할당량 + 월 예산.
- 할당량 기본값: 분석 5회/일·연습 확인 20회/일·분당 6회(환경변수로 조정). 월 예산(`BUDGET_USD_PER_MONTH`)을 넘으면 서버 키 분석을 멈춤(사용량 표 `usage`에 토큰·예상 비용 기록).
- 분석 작업 복구에 **소유자** 기록 → 다른 사용자는 조회·취소 불가.
- AI 호출 전체 시간 제한(`AI_TIMEOUT_MS`, 기본 15분) — 기존 재시도와 결합.

### 피드백 품질 (임용 의도에 맞춘 개선)
1. **프롬프트 버전**(`PROMPT_VERSION`)을 meta·기록에 남김 → 기록 화면·평가셋에서 버전별 비교 가능.
2. **결정적 품질 점검 `reportLint`**(AI 비용 없음): 인용이 발화 기록에 실제로 있는가, 타임스탬프가 영상 길이 안인가, critical 장면의 기준 점수 ≤2·strength 기준 ≥3(지시문의 일관성 규칙을 코드로), 막연한 근거("전반적으로 좋습니다")·근거 없는 점수, 심층면접 문항별 꼬리질문 유무. 결과를 meta에 남기고 리포트에 "자동 점검" 줄로 보여 줌.
3. **평가셋 `evals/`** + `npm run eval`: 좋은 리포트·일부러 망친 리포트 → 기대 점검 결과. 실제 모델 응답을 `evals/cases/`에 넣으면 같은 기준으로 회귀 확인.
4. **심층면접 꼬리질문**: 문항마다 평가위원이 이어 물을 질문 1~2개 + 의도 + 답변 방향(두괄식 한 문장 → 근거 → 실천). 실전 면접의 추가 질문 대비.
5. **두괄식 구조 판정**: 문항마다 첫 문장 인용과 "결론 먼저인가" 판정(코드가 인용 존재 여부 확인). 스터디 양식의 '논리성'과 연결.
6. 채점표 `source`에 공식 평가 요소(교사로서의 적성·교직관·인격 및 소양) 근거 추가.
- 이미 있는 것은 유지·재사용: 근거 인용·점수 앵커·대체 답변·시간 조건·말하기 지표·기록 추이·다시 연습.

### OAuth 정리
- **(a) 앱 로그인(hosted)**: better-auth 1.7(활발히 유지, Auth.js 후속, Google·카카오·네이버 내장, `node:sqlite` 직접 지원). Arctic은 2026-07 npm에서 지원 중단 표시 → 제외. next-auth v4는 유지보수 모드 → 제외.
- **(b) 구독으로 AI 쓰기**: ChatGPT 플랜(SIWC, 로컬 모드). 화면에 "ChatGPT 플랜 사용 중 · 사용량 관리", 처음 연결 시 "You're using your ChatGPT plan" 안내, 한도 초과 시 "사용량 관리"(1순위) + "Gemini로 다시 분석"(2순위, 사용자가 눌러야만).
- **(c) 서버 키 대체**: Gemini(기본)·OpenAI·Anthropic·xAI 키(있는 것만 엔진 목록에 보임).
- **금지**: 소비자 구독 토큰(Claude·Gemini 앱 로그인) 사용, 역공학·비공개 엔드포인트(`backend-api` 등), 남의 client ID 재사용.

---

## 3. 실행 순서 (작은 커밋 단위)

1. 이 계획서 커밋.
2. 플랫폼: `env.ts`·`log.ts`·`guard.ts`(local은 동작 동일) → 모든 라우트가 guard 사용 → 작업 소유자 확인 → AI 호출 시간 제한. `node:test` 단위 테스트 + `npm test`.
3. 피드백: 프롬프트 버전 → `reportLint` + 평가셋 + `npm run eval` → 꼬리질문·두괄식(스키마·지시문·보정·샘플·화면) → 공식 평가 요소 근거.
4. hosted: `db.ts`·`quota.ts`(분당·일일·예산) → better-auth(Google·카카오·네이버) + 로그인 화면·머리글 → guard에 세션 연결.
5. AI 계층: 엔진 목록·결제 주체 표시 → 인식 단계 → Responses/Anthropic 채점 → SIWC(로컬) 연결·갱신·해제 → 입력 화면 엔진 선택·ChatGPT 카드·한도 초과 처리.
6. CI: `npm test`·`npm run eval` 추가. README·`.env.example` 갱신.

### 이전(마이그레이션)
- 기존 사용자: 아무것도 안 해도 됨. `APP_MODE` 기본값이 `local`, `.env.local` 형식 그대로, `.bat` 그대로, 기록 형식 그대로(새 필드는 모두 optional).
- 예전 기록: 꼬리질문·두괄식·품질 점검 필드가 없으면 화면에서 그 줄을 숨김.
- hosted로 올리기: `.env`에 `APP_MODE=hosted`, `APP_URL`, `APP_SECRET`, OAuth 키 → `npm run build && npm start -- -H 0.0.0.0` (앞단에 HTTPS 리버스 프록시). DB 표는 첫 실행 때 자동 생성.

## 4. 위험과 대응
| 위험 | 대응 |
| --- | --- |
| 2단계(구독) 분석은 영상을 직접 못 봐 비언어 평가가 약함 | 리포트에 "영상 인식은 Gemini 관찰 로그 기준" 표시, Gemini 직접 분석을 기본값으로 유지 |
| SIWC는 프리뷰 — 요청 형식 변경 가능 | 요청 생성은 `responses.ts` 한 곳, 오류 코드 표를 그대로 매핑, 지원 안 하는 필드는 보내지 않음 |
| 구조화 출력(`json_schema`)이 SIWC에서 되는지 문서에 없음 | 스키마를 지시문에 넣는 기존 폴백 방식으로 보내고 응답은 같은 zod 검증 |
| `node:sqlite` 실험 경고(Node 22) | hosted 전용, Node 24 LTS 권장 문서화 |
| 다중 사용자 같은 브라우저에서 IndexedDB 공유 | hosted 안내문에 "개인 기기 사용" 명시. 서버 기록 동기화는 다음 단계 |
| better-auth 의존성 추가(크기) | hosted 경로에서만 동적 import, local 번들·시작에는 영향 없음 |

## 5. 일부러 하지 않는 것 (그리고 언제 할지)
- **서버 쪽 분석 기록 저장/동기화**: 기록 합치기 로직(`history/merge.ts`)이 있으므로 hosted 사용자가 늘면 `/api/history/sync`로 추가. 지금은 브라우저 저장 유지.
- **xAI 구독 로그인**: 공식 등록 경로가 생기면.
- **hosted 모드 ChatGPT 플랜**: OpenAI 파트너 승인(관심 신청서) 후. 승인되면 등록한 콜백 URL·client ID로 `chatgpt/oauth.ts`의 리다이렉트만 바꾸면 됨.
- **별도 STT 엔진**(Whisper 등): 구독 경로가 오디오를 못 받는 한 인식은 Gemini가 맡음. 브라우저 Whisper는 한국어 정확도·용량 대비 이득이 작아 보류.
- **실시간 면접 보조**(Final Round식 Stealth): 시험 윤리상 하지 않음.
- **"호감도" 같은 불투명 점수**(뷰인터식): 근거 중심 원칙과 충돌.
- **지도안 모드·수업나눔 질문**: 의도에는 맞지만 별도 채점표가 필요 — 다음 단계 후보 1순위.
- **Postgres·Redis·큐**: 단일 서버 한계에 닿을 때.

---

## 6. 진행 결과 (2026-12-09, 이 브랜치)

| 계획 | 상태 | 어디 |
| --- | --- | --- |
| 설정 검증·구조화 로그·요청 검사 일원화 | 완료 | `src/lib/server/{env,log,guard}.ts`, 모든 `src/app/api/**` |
| hosted: Google·카카오·네이버 로그인 | 완료 | `src/lib/server/auth.ts`, `/api/auth/*`, `/api/session`, `AuthGate` |
| hosted: 분당 제한·일일 할당량·월 예산·사용량 기록 | 완료 | `src/lib/server/{quota,db}.ts` (취소·응답 잘림 등 AI가 일한 실패도 할당량에 셈) |
| 분석 작업 소유자 확인, AI 호출 제한 시간 | 완료 | `jobs.ts`, `withTimeout` |
| 프롬프트 버전·자동 품질 점검·평가셋 | 완료 | `PROMPT_VERSION`, `src/lib/quality/reportLint.ts`, `evals/` |
| 심층면접 두괄식 판정·꼬리 질문 | 완료 | 스키마·지시문·보정·샘플·문항별 화면(인쇄 포함) |
| 공식 평가 요소 근거 표기 | 완료 | `rubrics/interview.ts` source |
| AI 엔진 계층 + 2단계 분석 | 완료 | `src/lib/ai/*` |
| ChatGPT 플랜(SIWC, local) | 완료 | `src/lib/ai/chatgpt.ts`, `/api/ai/chatgpt`, `EnginePicker` |
| 단위 테스트·CI | 완료 | `test/*.test.mjs`(`npm test`), CI에 `npm test`·`npm run eval` 추가, e2e `29-engines` |

### 남은 일 (우선순위 순)
1. **실제 키로 한 번씩 확인**: ChatGPT 플랜 연결(실제 OpenAI 계정), OpenAI·Claude·Grok 채점(웹판은 브라우저가 그 회사로 직접 호출하므로 CORS 허용 여부까지), hosted 로그인 3종(각 콘솔에 앱 등록 필요). 이 브랜치의 검증은 가짜 서버·서명한 테스트 토큰으로 했음.
2. **실제 AI 응답을 `evals/recorded/`에 모으기** — 같은 영상을 지시문 버전별로 넣고 `npm run eval -- --max-issues N`을 CI 기준으로.
3. **서버 기록 동기화(hosted)** — `history/merge.ts` 재사용, 사용자별 JSON 한 덩어리.
4. ~~**꼬리 질문 연습** — 리포트의 꼬리 질문을 실전 모드(소리로 읽기)로 바로 연습.~~ → v1.3에서 완료(10절)
5. ~~**지도안·수업나눔 모드** — 별도 채점표 필요.~~ → v1.3에서 완료(10절: 인천 지도안 쓰기 · 경기 수업나눔 모드)
6. ChatGPT 플랜 여러 계정 고르기(지금은 한 계정), hosted ChatGPT 플랜(OpenAI 승인 후).
7. 2단계 채점 엔진의 가격표(`models.ts`) — 서버 키로 OpenAI·Claude·Grok을 쓸 때 월 예산에 반영.

---

## 7. 2라운드 결정 (2026-12-09, v1.0.0 PC판)

소유자 요청: "바로 쉽게 쓰게 · 설치 링크까지 · Claude 등 다른 연결도 · 휴대폰에서도". 소유자가 "모두 허용하고 끝까지"라고 해서 아래 결정은 직접 내리고 이유를 남깁니다. 원칙: **소유자 비용 0, 비개발자 교사가 가장 덜 헤매는 쪽.**

| 결정 | 고른 것 | 이유 | 출처 |
| --- | --- | --- | --- |
| 배포 형태 | **Electron 데스크톱 앱**(Windows .exe·macOS .dmg), Next standalone 서버를 앱 안에 | 기존 스택(Next·Node 서버·ffmpeg.wasm·카메라)을 그대로 씀. Tauri는 Node 서버를 따로 묶어야 하고(sidecar) 맥·윈도 웹뷰 차이(카메라·File System Access)가 커서 제외. `.bat` 사용자는 영향 없음(별도 `desktop/package.json`) | [Next standalone](https://nextjs.org/docs/app/api-reference/config/next-config-js/output) · [electron-builder](https://www.electron.build) |
| 앱 내부 이름 | 영문 `Imyong Coach`, 화면 이름은 한글(CFBundleDisplayName·바로가기) | **한글 productName이면 Electron 45가 맥에서 시작 즉시 SIGTRAP으로 멈춤**(직접 재현·확인), CFBundleName을 바꾸면 'Unable to find helper app' | 이 브랜치 커밋 db30394 이후 |
| 코드 서명 | 하지 않음(유료). 처음 열 때 안내(SmartScreen '추가 정보 → 실행', Gatekeeper 'Control+클릭 → 열기') | 소유자 비용 0 | — |
| 라이선스 | 이 프로젝트 코드 **MIT**. SIWC DevKit 코드는 넣지 않음(비상업 라이선스) → 충돌 없음. ffmpeg.wasm 코어(GPL-2.0+)는 수정 없이 별도 실행 파일로 포함, `THIRD_PARTY_NOTICES.md`에 명시 | 소유자 기본값 지시 | [DevKit](https://github.com/openai/sign-in-with-chatgpt-devkit) |
| 키 보관 | 화면에서 저장 → `settings.json`(AES-256-GCM), 데스크톱은 암호화 키를 **OS 보안 저장소**(Electron `safeStorage` 비동기 API: macOS 키체인·Windows DPAPI)로 보호 | `.env` 편집 없이 쓰기 | [safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage) |
| SIWC 실행 위치 | 앱이 띄운 **로컬 서버 프로세스**(렌더러 밖)에서. 토큰은 화면으로 가지 않음 | DevKit이 권하는 '로컬 앱 메인 쪽' 취지와 같고, `.bat`·데스크톱이 같은 코드를 씀 | [SIWC 계정·세션](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions) |
| Claude 연결 | 구독 로그인 대신 **OpenRouter OAuth PKCE 로그인**(키 복사 없음) + Claude API 키 | Anthropic 약관상 구독 OAuth 제3자 사용 금지 | [OpenRouter OAuth](https://openrouter.ai/docs/guides/overview/auth/oauth) · [키 정보](https://openrouter.ai/docs/api/api-reference/api-keys/get-current-key) |
| Gemini 키 없는 사용자 | OpenRouter의 **영상 받는 Gemini 모델**로 영상 인식(분석용 압축본을 이 PC에 24시간 보관 후 전송) | OpenRouter 로그인 하나로 분석 끝까지 | [OpenRouter 영상 입력](https://openrouter.ai/docs/guides/overview/multimodal/videos) |
| 무료 로컬 모델 | Ollama(11434)·LM Studio(1234) 자동 찾기, 2단계 채점, **30B 미만 품질 경고**, 문제지는 글만 | 비용 0 선택지. 영상 인식은 여전히 Gemini 키/OpenRouter 필요(브라우저 Whisper는 v1.1 검토) | [Ollama OpenAI 호환](https://docs.ollama.com/api/openai-compatibility) |
| 휴대폰 | **같은 Wi-Fi QR 연결**(호스팅 없음): PC가 사설망 주소에만 업로드 전용 서버, 1회용 코드(10분)·세션은 연결한 주소에 묶고 2시간, 4MB 조각 업로드·재시도 | 소유자가 호스팅 비용 원치 않음 | — |
| 휴대폰 카메라 | **https 대신 `<input capture>`(휴대폰 기본 카메라·녹음 앱)** | 사설 인증서 설치는 비개발자에게 너무 어려움. 대신 평문 Wi-Fi라 '공용 Wi-Fi에서는 쓰지 마세요' 안내 | [HTML capture](https://developer.mozilla.org/docs/Web/HTML/Attributes/capture) |
| 음성만 녹음한 답변 | 브라우저에서 고정 화면 + 소리 영상으로 변환(ffmpeg.wasm) → 같은 분석 | 파이프라인 재사용 | — |
| 디자인(v1.0) | 다크 모드: Tailwind 색 변수를 **Radix Colors** 다크 단계로 교체(화면 코드 무수정), 휴대폰 아래 탭, 흐름 안내 | 빠르고 안전한 개선. 라이트 모드는 기존 e2e 접근성 점검(대비 4.5:1)을 그대로 통과 | [Radix Colors](https://www.radix-ui.com/colors) |
| 디자인(v1.1) | **Meta Astryx**(React 19 + StyleX)로 기본 컴포넌트를 옮김 — 소유자 지정. shadcn/ui는 쓰지 않음(두 키트 경쟁 방지) | v1.0.0 설치 파일을 먼저 내고 화면별로 옮기기 | [Astryx](https://astryx.atmeta.com) |
| 호스팅 | **v1.0에서는 보류**(PC판만). v1.1에서 Vercel Hobby 웹판: 키·기록은 사용자 브라우저에, AI는 OpenRouter 로그인·본인 키, 서버 DB·운영자 키 없음 | 소유자 비용 0 | — |

### 보안 검토 반영 (v1.0.0에 포함)
읽기 전용 검토(f62b183..ad2dbc9)에서 critical·high 없음. medium 1건(가져간 휴대폰 파일 용량 회계·정리)과 low(켜기 동시 호출, `??`→`||`, hosted 운영자 정보 노출, 인증 요청 시간 제한, 키 가림 패턴, ChatGPT 저장 경합, 응답 확인, 프롬프트 주입 구분자, 공용 Wi-Fi 경고)를 모두 고침. 데스크톱: 외부 링크는 http/https만 열기, 창은 확인한 주소(127.0.0.1)만, 실행마다 새 표로 서버가 이 앱의 것인지 확인.

## 8. v1.1.0 결정 (2026-12-10, Astryx 개편 + 웹·모바일판)

| 결정 | 고른 것 | 이유 | 출처 |
| --- | --- | --- | --- |
| Astryx 쓰는 방식 | **미리 빌드된 `astryx.css` + 컴포넌트** + 우리 테마 `imyong`(neutral 확장, `src/themes/imyong/`). 공통 조각을 Astryx로 바꿔 모든 화면에 한 번에 적용: 카드(`ui/Card` → Astryx Card·Heading·Text), 탭(`ui/Tabs` → TabList: 리포트·기록·영상 입력), 휴대폰 아래 탭(TabList 내비게이션), AI 연결 화면 PC·웹(SelectableCardGroup·TextInput·SegmentedControl·Selector·RadioList·Banner·Button), 분석 시작 버튼 | StyleX 컴파일러를 Next 16 Turbopack에 붙이지 않아도 됨. 템플릿(StyleX 소스 복사)은 컴파일러가 필요해 쓰지 않음 | [Astryx](https://astryx.atmeta.com) |
| CSS 겹 순서 | `globals.css` 맨 앞에서 `@layer theme, base, reset, astryx-base, astryx-theme, components, utilities;`를 선언하고, layout에서 globals.css를 가장 먼저 불러옴 | Astryx 겹이 Tailwind보다 먼저 선언되면 가장 약해져 preflight가 Astryx 제목 크기·카드 테두리를 지움(v1.1 첫 판의 '개편이 거의 안 보임' 원인) | [MDN @layer](https://developer.mozilla.org/docs/Web/CSS/@layer) |
| 남색 테마 | Tailwind `indigo-*` 값을 `@theme`에서 남색 단계로 바꿈(화면 코드 63개 파일의 이름은 그대로), Astryx 강조·바탕·글자·선 토큰도 같은 값. 어두운 화면은 Radix indigo 다크 단계(이미 남색 계열) | 한 곳만 고쳐 앱 전체 색이 바뀜. 600 이상은 흰 글자 대비 7:1 이상 | — |
| 리포트 첫 카드 | 점수 원이 차오르며 숫자가 올라감(Motion, '동작 줄이기'면 바로 표시) · 등급 · **가장 보완할 영역 + 다음 연습 1순위 + '집중할 점 3가지 보기' 버튼** · 총평 · 영역별 막대(Astryx ProgressBar) · 균형 레이더(Recharts, 반지름 축 0–5 고정) | "한눈에 어디부터 고칠지". 배지 대신 칸으로 바꿔 Astryx Badge 잘림(1줄 고정 높이·말줄임) 해결 | [Motion](https://motion.dev) · [Recharts](https://recharts.org) |
| 휴대폰 리포트 순서 | 리포트(점수·다음 할 일)가 먼저, 영상·문항은 그 아래, 끝난 분석의 진행 카드는 맨 아래 | 첫 화면 안에 점수와 다음 행동 | — |
| 탭 전환 | 탭 패널이 살짝 떠오르며 바뀜(Motion 0.2초, '동작 줄이기'면 없음). 화살표로 옮기면 바로 선택(자동 선택 방식 유지) | — | — |
| 대체 답변 | **내 답변(기존 표현) ↔ 고친 답변** 나란히(휴대폰은 위아래) | 무엇이 바뀌었는지 바로 보이게 | — |
| 아직 옮기지 않은 것 | (v1.2.0에서 모두 옮김 — 9절) | — | — |
| 웹판 | Vercel Hobby, `NEXT_PUBLIC_APP_MODE=web` 빌드. 로그인은 **OpenRouter PKCE를 브라우저에서**, 키는 IndexedDB(추출 불가 WebCrypto 키로 암호화), AI 요청은 브라우저 → OpenRouter/Gemini 등으로 바로. 서버 DB·운영자 키 없음, CSP로 연결 대상 제한, PWA | 소유자 비용 0, 키가 사용자 기기 밖으로 안 나감 | [OpenRouter OAuth](https://openrouter.ai/docs/guides/overview/auth/oauth) |
| 웹판에서 빠지는 것 | ChatGPT 구독 로그인·내 PC 모델·휴대폰 QR(모두 PC 앱 전용이라 화면에 'PC 앱에서' 표시) | 루프백 로그인·로컬 서버가 필요 | — |
| Vercel 요금제 | Hobby(무료)는 **비상업 용도만** 허용. 유료화·광고를 붙이면 Pro로 옮겨야 함 | 약관 | [Vercel Hobby](https://vercel.com/docs/plans/hobby) |
| 배포 주체 | 사용자 Vercel 프로젝트(`imyong-coach`, 루트 `imyong-coach/`, 주소 `imyong-coach-rose.vercel.app`)는 **GitHub 저장소에 연결**돼 `main` 병합 시 운영이 자동 배포되고 PR마다 미리보기가 생김(2026-12-10 확인: PR 미리보기 배포·병합 뒤 운영 배포가 자동으로 시작되고 사용자가 새 화면을 확인함). 예전 코디네이터 계정의 프로젝트(`imyong-coach-ten`)는 Git 연결이 실패해 수동 배포였고 이 저장소의 자동 배포와는 별개 | 이 작업자는 Vercel에 접속할 수 없어 배포 결과는 GitHub의 Vercel 상태·봇 댓글과 사용자 확인으로만 앎. Node는 프로젝트 설정 22.x(Settings → Build and Deployment) | — |

### 남은 일 (v1.2 이후)
1. ~~발화 기록 하이라이트(근거 인용 → 영상 시각 이동), 기록 화면에 '가장 약한 영역' 추이~~ → v1.3에서 완료(10절)
2. ~~남은 고르기 컨트롤(평가 모드·분석 모델·채점 엔진)과 실전·기록 화면 안쪽 버튼을 Astryx로 (e2e 선택자 함께 정리)~~ → v1.2.0에서 완료(9절)
3. 브라우저 Whisper(transformers.js)로 무료 전사 → 내 PC 모델만으로도 분석
4. 서명·자동 업데이트(비용이 생기면). ~~Vercel Git 자동 배포 연결~~ → 새 Vercel 프로젝트에서 연결돼 동작함(10절 '배포 주체')

## 9. v1.2.0 결정 (2026-12-10, Astryx 마무리 + 설치본 실행 점검)

| 결정 | 고른 것 | 이유 | 출처 |
| --- | --- | --- | --- |
| 남은 고르기 칸 | 평가 모드·분석 모델·채점 엔진을 **SelectableCardGroup**(AI 연결 화면과 같은 카드), 쓸 수 없는 엔진은 `isDisabled`(초점은 받고 aria-disabled) | 한 화면 안에서 고르기 모양이 하나 | [Astryx](https://astryx.atmeta.com) |
| 실전 화면 | 시험 유형은 고르기 카드(SegmentedControl은 칸 높이 24~28px라 휴대폰 32px 터치 점검에 못 미침), 시간 빠른 고르기는 **ToggleButtonGroup**(32px), 동작 버튼은 Button | 25-mobile-a11y 기준 유지 | — |
| 기록 화면 | 동작 버튼은 모두 Button(아이콘만 있는 버튼은 `isIconOnly` + 이름은 `label`). **세부 기준 변화표의 칸 버튼은 그대로**(점수 색이 칸 배경인 표 칸이라 버튼 모양이 아님) | — | — |
| e2e 선택자 | 옛 `label:has-text()`·`input[name=…]` 대신 **역할과 이름**(`radiogroup "평가 모드 선택"` → `radio`). 도우미 `chooseCard`(숨은 라디오를 감싼 카드를 누름)·`chosenValue` (`e2e/lib/app.mjs`) | 화면 구조가 바뀌어도 사람에게 보이는 이름으로 찾음 | — |
| 설치본 실행 점검 | `launch-check.yml`(직접 실행 또는 릴리스에서 호출): **Windows** 조용히 설치(`/S`) → 제거 목록(레지스트리)에서 설치 폴더 찾기 → `--user-data-dir` 임시 폴더로 실행 → `server.log`에서 포트 읽기(3210~3214) → `GET /`가 200 + `<title>임용 2차 AI 코치</title>` → 화면 사진 → 종료(프로세스 트리) → 조용히 제거·흔적 확인. **macOS**는 dmg 열기 → 복사 → 같은 확인. 스크립트 `desktop/scripts/launch-check.{ps1,sh}` | 설치 파일이 '만들어지는지'가 아니라 '설치해서 켜지는지'를 확인. electron-builder NSIS는 `InstallLocation`을 비워 두므로 제거 프로그램 위치로 찾음 | [NSIS 조용히 설치](https://www.electron.build/nsis) |
| 점검 결과(v1.2.0) | 릴리스 실행 48362379460에서 Windows 설치·실행·제거 통과(1분), 그때 찍힌 설치본 창: `docs/screenshots/windows-installed-v1.2.0.png`. 맥 빌드는 실행기 용량 부족으로 배정 실패 → 아래 대체 경로로 로컬 빌드·실행 점검 후 올림 | — | — |
| 릴리스 문 | 릴리스 작업은 **실행 점검 통과 후에만**. 맥 실행기를 못 받아 맥 빌드가 실패하면 Windows만 점검하고 **초안(draft)** 으로 만듦 | 맥 파일 없는 '최신 릴리스'가 잠깐이라도 공개되지 않게 | — |
| 맥 실행기 부족 대비 | GitHub macOS arm64 실행기가 용량 부족으로 배정되지 않을 때(v1.1.0에서 실제로 겪음): 맥에서 `cd imyong-coach/desktop && npm ci && npm run dist:mac` → `bash scripts/launch-check.sh dist/imyong-coach-<버전>-mac-arm64.dmg` → `gh release upload v<버전> dist/*.dmg` → `gh release edit v<버전> --draft=false` | 비용 0인 대체 경로 | — |

### 남은 일 (v1.3 이후)
1. ~~발화 기록 하이라이트(근거 인용 → 영상 시각 이동), 기록 화면에 '가장 약한 영역' 추이~~ → v1.3에서 완료(10절)
2. 새 분석 화면의 시간 조건 빠른 고르기(10분·15분…)·고급 설정 안쪽 입력칸도 Astryx로 → 10절 '남은 일'로 이어짐
3. 브라우저 Whisper(transformers.js)로 무료 전사 → 내 PC 모델만으로도 분석 → 10절 '남은 일'로 이어짐
4. 서명·자동 업데이트(비용이 생기면), Vercel Git 자동 배포 연결 → 10절 '남은 일'로 이어짐

## 10. v1.3 결정 (2026-12-10, 꼬리 질문 연습 · 경기 수업나눔 · 인천 지도안 · 근거→영상 이동 · 가장 약한 영역 추이)

공식 공고에서 확인한 사실만 근거로 삼고, **평가요소·채점기준이 공개되지 않은 부분은 모두 '연습용 점검표, 실제 채점기준이 아님'으로 표시**합니다.

| 결정 | 고른 것 | 이유 | 출처 |
| --- | --- | --- | --- |
| 꼬리 질문 연습 | 리포트의 꼬리 질문 → **실전 모드를 구상 없이 바로**(5초 뒤 녹화, 질문을 소리로 읽음) 시작. 앞 문항·꼬리 질문이 새 분석 입력에 들어감 | 면접은 구상 시간 없이 즉답으로 이어지는 것이 실제와 같음 | e2e `31-tail-practice` |
| 경기도 수업나눔 vs 수업설계역량 | 새 모드 `share` 하나로 두 가지 시간 조건을 둠. **수업나눔**: 즉답형 3문항·10분(구상 없음, 2024 공고 제2023-517호). **수업설계역량**: 구상형 1문항·답변 5분(2026·2027 공고 제2025-618호·제2026-386호) | 경기도가 2026학년도부터 수업나눔을 수업설계역량으로 바꿈 → 연도에 맞는 쪽을 고르게 함 | 경기도교육청 공고 |
| 수업나눔 채점표 | 4영역 × 3기준(연습용 점검표). 수업실연의 '수업 흐름 점검(도입–전개–정리)'은 없음 | 문항이 요구한 요소를 말했는지가 핵심이라 `conditionChecks`를 '문항 요구'로 재사용 | `src/lib/rubrics/share.ts` |
| 인천 교수·학습과정안 쓰기 | **영상이 아니라 글** 모드로 따로 둠(`/lesson-plan`, 머리글 '지도안'). 60분 타이머·자동 저장, 글만 AI로 보냄(영상·사진 없음). 1문항·10점, 답안지 2매(단면)·초안 1매(양면)를 작성 규정 알림으로 보여 줌 | 2027학년도 공고(2026. 12. 9.): 시험 2027. 1. 7.(목) 09:00~10:00 | 인천광역시교육청 공고 |
| 지도안 점검표 | 연습용 5영역·25기준(1~5점, 평균과 함께 **표 기준 환산** — 영역 소계 × 0.2 = 점수화, 25점 만점 — 을 보여 주고 10점 배점으로는 환산하지 않음) + 문제 요구 반영 + 고칠 곳. 이전의 11기준 점검표는 `legacyRubric.ts`에 남겨 예전 연습 기록을 그대로 엶 | 공식 평가요소·채점기준은 비공개. 25기준·환산은 사용자가 '인천교육청 수업지도안 채점기준표'라고 준 문서를 따름 → 아래 '채점기준표 반영' | `src/lib/lessonPlan/{rubric,legacyRubric,normalize}.ts` |
| 채점기준표 반영(2026-12-10) | 사용자가 준 `수업지도안_채점기준표.hwp`(5영역 25기준: 학습목표 5·교수·학습활동 10[도입 3·전개 5·정리 2]·평가 2·자료 및 유의점 3·전체 5)를 읽어 점검표를 다시 짬. 평가기준 문구는 표 그대로(장애 특성·개별화·기능적 목표 등 특수교육 관점). 판서·보상·예기치 못한 상황 같은 항목은 문제가 요구하지 않으면 reason에 '(문제에 요구 없음)'을 밝혀 감점 이유가 오해되지 않게 함. 새 기준 id는 예전 id와 겹치지 않게 지어(`assess.method` → `assess.plan`) 예전 기록을 알아봄 | 문서 안에 **기관명·연도·출처가 없고** 파일 정보에는 2017년 작성으로 적혀 있어, 올해 인천 시험의 실제 채점기준이라고 확인하지 못함 → 화면·지시문은 '참고 문서를 따른 연습용 점검표 / 실제 채점기준이 아님'으로만 표현. 표의 총점 25점은 공고의 배점 10점과 달라(환산 근거 없음) 표 기준 숫자로만 보이고 10점으로 바꾸지 않음. 원문 '목표당성'은 오타로 보여 '목표 달성'으로 씀 | `src/lib/lessonPlan/rubric.ts`(헤더 주석에 한계 명시), `test/lessonPlan.test.mjs`, e2e `34-lesson-plan` |
| 발화 기록 근거 → 영상 이동 | 리포트가 근거로 인용한 말을 발화 기록에서 표시하고, 누르면 영상이 그 시각으로 이동. '근거로 쓰인 발화만 보기'. 영상이 없으면 이동 버튼만 비활성 | 피드백이 어떤 말을 보고 나왔는지 바로 확인 | `src/lib/transcriptEvidence.ts` |
| 가장 약한 영역 추이(기록 화면) | 보이는 회차마다 **영역 점수(세부 기준 평균)가 가장 낮은 영역**을 구해 연속 횟수·첫 회 대비·바뀜·먼저 볼 세부 기준 2개를 영역별 변화 위에 보임. 0.05점 이하 차이는 공동, 영역이 하나뿐이거나 모두 같으면 정하지 않음('고르게') | 한 기준씩 보는 변화표와 달리 '어느 영역부터'를 한눈에 | `src/lib/history/areaTrend.ts`, e2e `35-area-trend` |
| 새 모드를 더할 때 확인할 곳 | `Record<EvalMode,…>` 표 전부 + **기록 파일 검증 스키마(`history/types.ts`의 report 합집합)** | share를 더할 때 후자를 빠뜨려 **수업나눔 기록이 백업·폴더 동기화 파일에서 '형식 오류'로 조용히 빠지던 문제**를 v1.3 작업 중 발견해 고침. 세 모드 모두 내보내기→불러오기를 확인하는 단위 테스트(`test/share.test.mjs`) 추가 | — |
| 지도안 기록 맞추기 | 연습 기록을 **전체 백업**(`lessonPlanAttempts`)과 **폴더 동기화**(`imyong-lessonplans.json`, 분석 기록 파일과 따로)에 포함. 연습 기록은 만든 뒤 고치지 않으므로 '없는 것만 더하기 + 지운 표시(분석 기록과 같은 규칙) + 최근 20개 자르기'로 합침. 백업에서 되살린 기록은 `updatedAt`을 붙여 지운 표시보다 최근으로 남김. 쓰던 글(초안)은 컴퓨터마다 따로라 옮기지 않음 | 두 컴퓨터가 같은 규칙으로 자르면 같은 20개로 수렴해 지운 표시 없이도 안정적. 초안까지 옮기면 두 컴퓨터가 동시에 쓸 때 덮어쓸 위험 | `src/lib/lessonPlan/{merge,files,folderSync,store}.ts`, `test/lessonPlanSync.test.mjs`, e2e `36-lessonplan-sync` |
| 손글씨 사진·PDF 옮겨 적기 | 종이에 쓴 답안을 사진·PDF(6개까지)로 올리면 **Gemini가 글로 옮겨 적어 글칸에 넣음**(`/api/lesson-plan/transcribe`, 평가 아님, 웹판은 브라우저에서 직접). ① **글자 그대로**(맞춤법·문장 고치지 않음) ② 자신 없는 글자 `[낱말?]`·읽을 수 없는 곳 `[판독불가]` ③ 글칸 위 '확인이 필요한 곳 N곳' + '다음 확인할 곳'. 글칸에 글이 있으면 뒤에 붙이기·바꾸기·넣지 않기를 고름. **피드백 요청에는 사진이 가지 않고** 확인·고친 글만 감 | 시험이 손글씨 답안지라 종이에 쓴 연습을 그대로 쓰게 하려고. AI가 틀리게 읽거나 '알아서 고쳐 쓰면' 피드백이 틀어지므로, 옮긴 글을 선생님이 확인하는 단계를 두고 글자 그대로 옮기게 지시. 사진 읽기는 Gemini가 가장 믿을 만해 **Gemini 전용**(다른 엔진·내 PC 모델은 안 씀, 키 없으면 글로 직접 입력). 타이머는 그대로 둠(종이에 쓰는 동안 켜 두기). 사진은 저장하지 않음 | `src/lib/lessonPlan/transcribe.ts`, `src/app/api/lesson-plan/transcribe/route.ts`, `src/components/lessonPlan/HandwritingImport.tsx`, `test/lessonPlanTranscribe.test.mjs`, e2e `37-lessonplan-handwriting` |
| Gemini Helium(2026-12-18 출시) — **2026-12-21에 목록에서 뺌**(아래 '모델 3개 → 2개') | **세 번째 선택지로만** 추가(`gemini-helium`, 배지 '시험 중'). 기본값은 Hydrogen 그대로, `paidOnly`로 단정하지 않음, 가격은 Hydrogen과 같은 1.5/7.5 USD로 계산. **생각 수준을 `medium`으로 고정**해 보냄(`src/lib/gemini/thinking.ts`, `models.ts`의 `thinkingLevel`; `.env.local`의 `GEMINI_THINKING_LEVEL`이 있으면 그 값이 우선). 서버 경로(분석·지도안·손글씨·연습·연결 점검)와 웹판 엔진 모두에 적용 | 검색 요약 기준 비교: 종합 지수 Helium 55 > Hydrogen 50(Neon 59), 영상+소리 이해는 64.6% vs 64.1%로 사실상 같고 큰 향상은 긴 글·과학 쪽. Helium은 **기본 생각 수준이 high**(Hydrogen은 medium)이고 생각과 출력이 한 창을 나눠 쓰므로(지도안·손글씨 출력 한도 16384) 그대로 두면 답이 빈 채 끝날 위험 → medium 고정. 출력 토큰은 '40% 적다'는 발표와 '29% 많았다'는 후기가 갈림 | `src/lib/models.ts`, `src/lib/gemini/thinking.ts`, `test/models.test.mjs`, e2e `02-models`·`22-connection-check` |
| Helium 실제 비교(2026-12-20, 선생님 키·같은 13분 43초 영상 1회씩, 점수 안정화 끔) — 제거 결정의 근거 | **기본값은 Hydrogen 유지.** ① 연결 점검: Helium이 키·모델·영상 처리·`medium` 생각 수준을 모두 받아줌(유료 등급 키라 무료 등급 가능 여부는 여전히 모름). ② 토큰: Hydrogen 입력 103,619·출력 13,575·추론 13,628(합계 130,822, $0.36). Helium은 **응답의 총 토큰 256,722가 입력+출력+추론(39,285)보다 217,437 큼** → 입력 칸만 믿으면 $0.19로 나오지만 합계 기준으로는 약 $0.52(발표 가격 1.5/7.5 가정, 0.30/2.50이면 약 $0.125). 영상 1초당 약 285토큰으로, 낮은 해상도(약 100)가 아니라 기본 해상도일 때와 비슷함(추정, 미확인). ③ 시간: AI 처리 119초 대 106초(총 시간 차이는 압축 포함 여부 때문). ④ 내용: 핵심 지적 같음, 25기준 점수는 18개 같고 7개가 1점 차(Hydrogen 82점·Helium 77점, 한 번씩이라 편차와 구분 불가). Hydrogen의 근거 인용·대체 발문 원문은 모두 발화 기록과 정확히 일치, Helium은 근거 12개 중 2개·원문 5개 중 2개가 중간 말을 줄이거나 이어 붙임 | 같은 영상에 입력 토큰이 6배 적게 찍힌 것이 싸다는 뜻이 아니라 **집계 방식이 다르다**는 신호였음. 그래서 비용 계산을 고침: 합계가 더 크면 차이를 입력으로 넣음(`src/lib/gemini/usage.ts`, 모든 호출 경로 공통). 모델이 영상 해상도 낮추기를 거부해 설정을 빼고 재요청했으면 완료 카드에 알림(`mediaResolutionDropped`, PC판·웹판 공통 `src/lib/gemini/mediaResolution.ts`). 웹판 영상 분석에도 같은 재요청을 추가 | `test/usage.test.mjs`, e2e `38-media-resolution`·`02-models`, `export-*.json` 2건 비교 |
| 입력 화면 Astryx 통일(2026-12-20) | 시간 조건(숫자 칸 `NumberInput`·빠른 고르기 `ToggleButton`·메모 `TextArea`)과 고급 설정 안쪽(점수 안정화·모범 예시 사용 `Switch`, AI 요청 `TextArea`·예시 요청 `Button`, 예시 빼기 아이콘 `Button`)을 Astryx 컴포넌트로 바꿈. 빠른 고르기는 실전 모드와 같은 연한 회색 묶음 상자 안에 둠 | **숫자 칸은 입력을 마치고 칸을 벗어나거나 Enter를 눌러야 값이 반영됨**(Astryx `NumberInput`의 규칙, 분석 단추를 누르면 칸을 벗어나므로 그대로 들어감). 비우려면 지우기(×) 단추. 0.01~180분, 소수 허용(실전 모드가 넘기는 0.1분 같은 값 유지). 영어 'Optional' 표시 대신 라벨에 '(선택)'. `size="sm"`은 휴대폰에서 높이 28px라 누르기 기준(32px)에 못 미쳐 기본 크기를 씀. **Astryx 단추 글자는 줄바꿈이 안 돼서** 긴 라벨('평가원 10분형 (구상형 1문항 4분 · …)')을 그대로 두면 휴대폰에서 화면이 134px 넓어짐(웹판 스모크에서 발견) → 단추에는 짧은 이름만 두고 자세한 시간은 줄바꿈되는 글로 뺌. `25`에 시험 유형별(심층면접·수업실연·수업나눔) 화면 폭 점검 추가(휴대폰 흉내 화면은 넓어지면 `scrollWidth`도 같이 커져 기존 '가로 넘침' 점검이 못 잡으므로 `innerWidth > 390`으로 봄). 점검 정리: `06`(숫자 칸은 `role=spinbutton`)·`18`(`role=switch`)·`28`(Astryx 입력칸은 포커스 표시를 입력 칸이 아니라 바깥 테두리 상자에 그려서, 입력 칸이면 바깥 3단계까지 겉모습 변화를 보도록 넓힘) | `TimeLimitInput.tsx`, `StabilizeToggle.tsx`, `ExemplarManager.tsx`, `CustomRequestInput.tsx`, e2e `06`·`18`·`25`·`28` |
| 입력 화면 Astryx 통일 2차(2026-12-20) | 문제 글 칸(`PromptInput`) → `TextArea`(`id="prompt-text"` 그대로 — 점검 대부분이 이 id로 찾음), 문제 보관(`ProblemBar`)의 단추 전부 → `Button`, 문제 이름 → `TextInput`, '지난 기록 묶기' → `CheckboxInput`, 찾기 → `TextInput type=search`, 이름 바꾸기·지우기·닫기 → 아이콘 `Button`. 문제지 끌어놓기 칸과 숨은 파일 고르기 칸은 그대로 | `TextInput`에는 글자 수 제한(`maxLength`) 옵션이 없어 입력할 때 60자로 잘라서 같은 제한을 유지. 점검은 `maxlength="60"`·`aria-label` 속성으로 찾던 곳(`14`·`23`·`33`)을 칸 이름(`getByRole("textbox", { name })`)으로 바꿈. 단추 묶음은 처음부터 `flex-wrap`으로 두어 휴대폰 가로 넘침을 피했고, `25`에 문제 보관 목록·보관 양식을 연 상태의 화면 폭·누르기 크기·이름 점검을 추가 | `PromptInput.tsx`, `ProblemBar.tsx`, e2e `14`·`23`·`25`·`33` |
| 입력 화면 Astryx 통일 3차 — 실전 모드(2026-12-20) | 실전 모드 준비 화면(`ExamSetup`): 시간 칸 → `NumberInput`(구상 시간만 비울 수 없어 지우기 단추 없음, 나머지는 비우면 '정하지 않음'), 문제 고르기 `<select>` → `Selector`, '소리로 읽어 주기'·'자동 종료' 체크 → `Switch`. 구상 메모(`ExamRunner`) → `TextArea`(`id="exam-memo"` 그대로) | Astryx 입력칸 안의 단추는 휴대폰 누르기 기준(32px)보다 작았음(숫자 칸 지우기 × 20px, `Selector` 값 단추 높이 20px) → `src/components/ui/tapTarget.ts`의 `TAP_32_BUTTONS`를 `controlClassName`에 넣어 32px로 키움. 입력 화면의 시간 조건 칸(PR 20)에도 같은 단추가 있었는데, `25`가 칸이 빈 상태로만 점검해 놓쳤음 → 값을 채운 상태까지 점검하도록 보강. `25`에 실전 모드 준비 화면(문제 보관 후, 시험 유형별·문제 목록을 연 상태)의 화면 폭·누르기 크기·이름·글자 대비 점검 추가. `Selector`에는 진짜 `<select>`가 없어 점검의 `select.selectOption`/`inputValue`를 `e2e/lib/app.mjs`의 `pickProblem`·`problemPicker`로 바꿈. 지우기 단추의 이름이 영어(`Clear …`)로 나오는 건 Astryx가 이름 바꾸기를 제공하지 않아 그대로 | `ExamSetup.tsx`, `ExamRunner.tsx`, `TimeLimitInput.tsx`, `ui/tapTarget.ts`, e2e `23`·`25`·`31`·`lib/app.mjs` |
| 입력 화면 Astryx 통일 4차 — 리포트·기록(2026-12-21) | 기록 화면: 세부 기준 '보기'·'정렬'·'문제별로 보기'·저장 공간 '최근 N개' `<select>` → `Selector`, 이번 주 체크리스트 → `CheckboxInput`. 리포트: 자기 채점 점수 고르기(1~5)는 보이지 않는 라디오 + 직접 만든 칩 → `SegmentedControl`, 스스로 느낀 점 → `TextArea`, 저장·취소 → `Button`, 발화 검색 → `TextInput type=search`, 인쇄 팝업의 '발화 기록 포함' → `CheckboxInput`. 입력 화면의 '지난 연습과 비교' `<select>`도 `Selector`로(앞 차례에서 빠졌던 곳) | `SegmentedControl` 단추는 높이 24px라 휴대폰 기준(32px)에 못 미쳐 감싸는 div에 `TAP_32_BUTTONS`를 넣어 키움(`Selector`는 `controlClassName`). 점검 `25`에 **기록이 있는 상태**의 기록 화면(보기·정렬 목록을 연 상태 포함)을 휴대폰 너비로 추가하자 원래 있던 문제가 나타남 → 기록 화면의 '열기'·'기록 열기'·'다시 연습'·내보내기·삭제 단추(`size="sm"` 28px)를 기본 크기로, 입력 화면 상단 '다음 연습 계획 보기 →' 링크(16px)를 32px로 고침. `13`에 점수 단추 크기(32px)·휴대폰 너비 점검 추가, `Selector` 조작(`05`·`10`·`14`)은 `e2e/lib/app.mjs`의 `selector`·`pickOption`으로, 점수 고르기는 `getByRole("radio").check()`로 바꿈. 체크리스트의 '체크하면 취소선'은 `CheckboxInput`이 글자 모양을 바꾸지 못해 없어짐(체크 표시로만 구분) | `CompareWithPrevious.tsx`, `CriterionTrendCard.tsx`, `HistoryPage.tsx`, `StorageCard.tsx`, `PracticePlanCard.tsx`, `PlanBanner.tsx`, `SelfScorePanel.tsx`, `SpeechMetricsCard.tsx`, `PrintReport.tsx`, e2e `05`·`10`·`13`·`14`·`25` |
| 모델 3개 → 2개 — Helium 제외(2026-12-21) | 분석 모델 선택지를 **Hydrogen(기본)·Neon**만 남김. `MODEL_OPTIONS`에서 Helium을 빼고, 그 모델만 쓰던 **'모델에 생각 수준 고정'**(`ModelOption.thinkingLevel`과 `thinking.ts`의 고정값 분기)도 함께 뺌 — 이제 생각 수준은 `.env.local`의 `GEMINI_THINKING_LEVEL`이 있을 때만 보내고, 없으면 모델 기본값(Hydrogen medium·Neon high). 안내 글(가이드 '비용 아끼기'·README)·단위 테스트·e2e(`02`·`22`·웹판 스모크)에서 Helium 부분을 빼고, `02`·웹판 스모크에는 같은 자리를 Neon으로 바꿔 '고른 모델로 요청·생각 수준 안 보냄·Neon 단가로 비용 계산'을 점검. 가짜 Gemini의 Helium용 합계 부풀리기도 뺌 | 같은 13분 영상 비교에서 Helium은 ① 비용이 더 컸고(합계 기준 약 $0.52 대 Hydrogen $0.36, 발표 가격 가정) ② 근거 인용·대체 발문 **원문 일치율이 낮았으며**(근거 12개 중 2개·원문 5개 중 2개가 줄이거나 이어 붙임) ③ 무료 등급 가능 여부·가격이 끝내 공식 확인되지 않아 '시험 중' 상태로 남아 있었음. 선택지가 셋이면 고르는 부담과 점검할 것(연결 점검·e2e·안내)이 늘기만 함. **Neon은 못 뺌**: 연결 점검이 `paidOnly` 모델(Neon)로 유료 등급 여부를 알아봄. **남긴 것**: 응답 합계 기준 비용 계산(`usage.ts`)과 해상도 거부 시 재요청·카드 안내(`mediaResolution.ts`)는 모델에 상관없는 안전장치라 그대로(단위 테스트 유지). **기록**: 이미 Helium으로 분석해 저장된 기록은 그대로 열리고 모델 이름은 'Gemini Helium'으로 읽기 쉽게 표시되지만, 가격 정보가 없어 **예상 비용은 표시되지 않음**. 다시 넣으려면 `models.ts`에 항목을 더하고(고정 수준이 필요하면 `thinkingLevel` 같은 칸을 새로 만들어야 함) 연결 점검 순서(첫 일반 모델·paidOnly 모델)가 안 흐트러지게 맨 뒤에 둘 것 | `src/lib/models.ts`, `src/lib/gemini/thinking.ts`, `test/models.test.mjs`·`usage.test.mjs`, e2e `02-models`·`22-connection-check`·`web-smoke` |
| 입력 화면 Astryx 통일 5차 — 지도안·구간 연습(2026-12-21) | 지도안(`LessonPlanWorkbench`): 문제 칸·과정안 칸 → `TextArea`(`id="lp-prompt"`·`"lp-plan"` 그대로 — 점검 대부분이 이 id로 찾고, 과정안 칸의 `ref`로 '다음 확인할 곳'이 글자를 골라 줌. 글자 수 제한은 기존처럼 입력할 때 잘라서 유지), 확인할 모델 고르기(라디오) → `SegmentedControl`. 구간 연습(`PracticeWorkbench`)의 모델 고르기도 같은 새 부품 `ui/ModelSegmented.tsx`로. 손으로 만든 작은 단추(예시로 채우기·다음 확인할 곳·취소·지난 연습 열기/지우기·이 글로 이어서 고쳐 쓰기·사진 지우기·붙이기/바꾸기/넣지 않기·다시 찍기·한 번 더 찍기)를 `Button`으로, '리포트로 돌아가기' 링크와 확인 결과의 말한 시각(`0:12` 같은) 단추는 높이를 최소 32px로 | 점검 `25`에 지도안 화면(사진을 올린 뒤·옮겨 적은 뒤·넣는 방법 고르기·피드백 결과)과 구간 연습 화면(카메라·파일 탭·영상을 올린 뒤·확인 결과)을 휴대폰 너비로 추가하자, 손으로 만든 단추 여러 개(높이 22~28px)와 링크(20px)가 걸렸음 → 앞 차례들처럼 `Button`(기본 크기)로. 40px 이상인 큰 단추(시작·AI 피드백 받기·글로 옮겨 적기 등)는 이미 기준을 넘어 그대로 둠(화면 안에서 Astryx 단추와 높이가 조금 달라 보일 수 있음). `SegmentedControl` 안 단추는 24px라 `TAP_32_BUTTONS`로 키움. 모델 고르기는 두 개뿐이라 한 줄로 두고, 옆에 'Hydrogen: 권장 · 빠르고 저렴' 안내를 둠. 숨은 파일 칸(`<input type=file>`)은 눌리는 칸이 아니라 그대로. **새 점검**: 점검 `25`에 '단추·링크 글자가 `…`로 잘리지 않음'을 더하자(Astryx 단추는 글자를 줄바꿈하지 않고 자름) ① 이번에 바꾼 '예시로 채우기'가 제목 줄이 좁아 '예시…'로 잘렸고(`shrink-0` 감싸개로 해결) ② **앞 차례(입력 화면 고급 설정)에서 `Button`으로 바꾼 'AI에게 추가로 요청할 점'의 예시 문장 단추 4개가 휴대폰에서 글 끝이 잘려 있었음**(예: '예시 대사는 2문장 이내로 짧게 써 …') → 문장이 길어 줄바꿈되는 일반 단추로 되돌림(높이 32px 이상, `CustomRequestInput.tsx`). 긴 글을 담는 단추는 Astryx `Button`을 쓰지 말 것 | `LessonPlanWorkbench.tsx`, `HandwritingImport.tsx`, `PracticeWorkbench.tsx`, `ui/ModelSegmented.tsx`, e2e `25` |
| 작은 단추 점검 — 실전 중·엔진 고르기·연결 안내(2026-12-21) | 점검 `25`(휴대폰 화면)가 보지 않던 화면 상태를 더함: **실전 모드 진행 중**(구상 시간·녹화 중·즉답형 질문을 소리로 읽는 중·읽기가 끝난 뒤의 '다시 듣기'·녹화 종료 뒤 결과 화면), `/setup`·`/phone` 쪽 화면. 높이 28px라 누르기 기준(32px)에 못 미친 단추를 고침: `ExamRunner`의 '녹화 다시 시도'·'다시 듣기', `EnginePicker`의 '확인'·'연결 해제', `WebSetupWizard`의 '연결 해제(이 브라우저에서 키 지우기)' → `size="sm"`을 빼고 기본 크기로, 녹화 결과 화면의 '녹화 영상 저장'(`SaveRecordingButton`, 직접 만든 단추) → `min-h-8` | 실전 중 화면은 화면 안에서 카메라·음성 읽기가 돌아가므로 점검에서 가짜 카메라(`--use-fake-device-for-media-stream`)와 가짜 `speechSynthesis`(1.5초 뒤 읽기 끝)를 써서 상태를 만듦. 구상 시간·구상형/즉답형 답변 시간은 1분으로 줄여 화면을 오가게 함. **문제 찾기 검색칸**(`ProblemBar`의 `TextInput`, 보관한 문제가 6개를 넘을 때만 보임)도 점검에 넣음: 문제 6개를 보관한 뒤 보관함을 열어 재 보니 테두리 상자가 28px라 `size="sm"`을 빼서 32px로(돋보기 아이콘은 `size-4`). 입력 칸 자체(`<input>`)는 24px이고 테두리·포커스 표시는 바깥 상자가 그리므로, 점검은 테두리·그림자가 있는 가장 안쪽 상자 높이를 잼. `size="sm"`이 남은 곳은 점수 표시(`ScorePips`, 단추 아님)뿐 | `ExamRunner.tsx`, `EnginePicker.tsx`, `WebSetupWizard.tsx`, `input/SaveRecordingButton.tsx`, `input/ProblemBar.tsx`, e2e `25` |
| 지시문 보강 — 범위 단정 점검(2026-12-21, 지시문 `2026-12-21.1`) | 일관성 점검 단락에 규칙 한 줄 추가: '전 과정'·'내내'·'항상'·'한 번도'·'모든'처럼 범위를 단정하는 표현은 발화 기록에서 반례를 찾아본 뒤 없을 때만 쓰고, 말투·경어·칭찬·질문 방식처럼 말로 드러나는 습관은 해당하는 줄을 먼저 모두 찾아 근거로 삼으며, 잘한 사례와 어긋나는 사례가 섞이면 둘 다 근거에 적고 점수에 반영. 모든 모드(수업실연·심층면접·수업나눔)에 적용. `PROMPT_VERSION`을 `2026-12-21.1`로 올림 | 실제 응답 두 개(같은 수업실연 영상을 Hydrogen·Neon으로)를 비교하다 발견: Hydrogen은 '경어 · 존중'(채점표: 경어를 기본으로 학생을 존중하는가)에 '전 과정에서 경어를 유지'라며 4점을 줬는데 발화 기록에는 "지금 무엇이 보여?"·"어떻게 해야 돼?" 같은 반말 질문이 여섯 줄 있었고(Hydrogen도 다른 곳에서 "어떻게 해야 돼?"를 모호한 발문으로 지적), Neon은 그 시각들을 짚어 2점. 나머지 핵심 지적(가장 급한 보완 3가지 등)은 두 모델이 거의 같았고 자동 품질 점검은 둘 다 문제 0개 → 이 어긋남은 코드 점검으로는 못 잡는 종류. 같은 영상 기준 Neon이 25개 항목 평균 0.3점 낮고(2.80 vs 3.12) 값·시간은 약 2배(약 $0.78·215초 vs $0.37·111초) — 점수 변화를 볼 때는 한 모델로 계속 재야 함. **다시 분석해 확인함(2026-12-21)**: 같은 영상을 `2026-12-21.1`로 Hydrogen에 다시 돌리니 '경어 · 존중'이 4→3점, 근거에 반말이 나온 시각 셋(03:09·04:00·05:46)이 들어가고 '간헐적인 반말 혼용' 구간 피드백이 새로 생김(시각은 모두 발화 기록과 일치). 다만 '칭찬'이 3→4점으로 올라 "구체적인 행동 중심 칭찬과 격려를 일관되게 제공"이라 적었는데 발화 기록에는 상투적 칭찬('잘했어요'·'잘해 주었습니다'·'최고')이 14번 → 같은 유형이 칭찬에서 남아 `2026-12-21.2`로 한 번 더 보강(아래 행). 25개 항목 중 12개가 이전 Hydrogen과 달랐고(5개 상승·7개 하락, 합계 78→76) 경어 외 변화는 지시문 때문이 아니라 실행마다 흔들리는 것으로 봄 — 점수 변화를 비교할 때는 점수 안정화(두 번 채점 평균)를 켜고 한 모델로 계속 잴 것 | `src/lib/gemini/server/prompt.ts`, `evals/run.mjs` |
| 지시문 보강 2 — 칭찬(2026-12-21, 지시문 `2026-12-21.2`) | 일관성 점검 단락에 칭찬 규칙 추가: 발화 기록에서 칭찬하는 말을 모두 찾아 구체적 칭찬(행동이 그려지는 말)과 상투적 칭찬('잘했어요'·'잘해 주었습니다'·'최고')으로 나눠 세고, 근거에 두 가지의 대략적인 횟수와 대표 시각을 적으며, 상투적 칭찬이 더 많으면 '구체적인 칭찬을 일관되게 제공'이라 쓰지 않고 4점 이상을 주지 않음. 단정 표현 목록에 '일관되게'·'꾸준히'·'시종일관'과 '빈도'를 더함. 모든 모드에 적용(칭찬 기준이 있는 모드에서 작동). `PROMPT_VERSION` `2026-12-21.2` | 첫 보강 뒤 재분석에서 칭찬 근거가 반례를 무시한 채 '일관되게'라고 단정(위 행). 앞서 두 응답(Hydrogen·Neon)은 같은 영상에서 '막연한 칭찬이 잦음'으로 3점이었으므로 4점 상한은 기존 판단과 같은 쪽. 4점 이상을 막는 건 강한 규칙이라, 구체적 칭찬이 충분한 수업까지 낮게 주는지는 다른 영상으로 더 봐야 함. **효과는 아직 확인 못 함**: 문구와 `npm run eval` 계약 점검만 자동 확인 — 같은 영상을 `2026-12-21.2`로 다시 분석해 칭찬 근거에 두 가지 횟수가 들어가는지 볼 것 | `src/lib/gemini/server/prompt.ts`, `evals/run.mjs` |
| 점수 안정화 확장 — 웹판·2단계 채점(2026-12-21) | 두 번 채점해 평균 내는 '점수 안정화'가 **PC판의 Gemini 직접 분석에서만** 동작하고, **웹판(Vercel)과 2단계 채점(ChatGPT·OpenAI·Claude 등 고른 엔진)에서는 켜도 조용히 무시**되던 것을 코드를 읽다 발견(한 번만 채점되고 완료 카드에 '2회 채점 평균'이 안 나옴). 고침: 합치는 규칙을 `runRepeated`(`src/lib/consistency.ts`) 한 곳에 모아 PC판 서버·웹판, 직접 분석·2단계가 모두 씀. **2단계는 영상 인식 1회 + 채점 2회**(`judgeRepeated`, 영상을 두 번 보내지 않아 늘어나는 비용은 채점 몫뿐), 직접 분석은 영상을 두 번 보내는 기존 방식 그대로(웹판에도 추가). 한쪽이 실패하면 성공한 1회만 쓰고(`runs` 1), 둘 다 실패하면 첫 오류, 취소하면 결과를 쓰지 않음(PC판은 두 번 채점 중 시간 초과가 나도 안내 없이 끝나던 것이 이제 시간 초과 안내를 냄). 토글·사용 안내·README의 비용 문구를 '채점 비용 약 2배(직접 분석은 영상도 두 번)'로 바로잡음 | 같은 영상을 다시 분석하면 25개 중 12개 점수가 달라졌고(위 '지시문 보강' 행), 점수 변화를 비교할 때 이 기능을 켜라고 안내했는데 웹판에서는 켜도 효과가 없었음(선생님이 올려 준 분석 기록 셋은 모두 안정화 없이 한 번씩 채점한 것이라 이 문제와는 무관). **한계**: 두 번 평균이라 흔들림이 줄 뿐 없어지지는 않고, 영상 인식(발화 기록)의 흔들림(예: 이름을 다르게 받아 적음)은 그대로며, 피드백 글·근거는 첫 채점 것이라 평균 점수와 어긋날 수 있음(둘이 2점 이상 갈린 기준은 따로 알려 줌). **확인 못 한 것**: 웹판의 Gemini 직접 분석(키를 브라우저에 넣는 경로)은 이 행을 낼 때 자동 점검이 없었음(→ 아래 '웹판 직접 분석 자동 점검' 행에서 채움). 실제 AI로 켜고 돌려 보는 일은 선생님 몫 | `src/lib/consistency.ts`, `src/lib/ai/twoStage.ts`, `src/app/api/gemini/analyze/route.ts`, `src/lib/web/engine.ts`, `test/stabilize.test.mjs`, e2e `29-engines`(4단계)·웹판 스모크 |
| 자동 점검 규칙 — 경어·칭찬이 발화 기록과 어긋나는지(2026-12-21) | `reportLint`에 수업실연용 두 규칙 추가. ① `honorific_claim_vs_transcript`: '경어 · 존중'이 4점 이상인데 발화 기록에 **분명한 반말 질문**('…보여?'·'…돼?'·'…같아?'처럼 '?'로 끝나는 마지막 마디가 해체 어미, 해요체·합쇼체는 제외, 가벼운 '…볼까?'는 약한 반례라 세지 않음)이 3번 이상이고 근거가 반말·혼용·간헐 같은 말을 하지 않을 때. ② `praise_claim_vs_transcript`: '긍정적 칭찬'이 4점 이상이고 근거가 '일관되게·꾸준히·항상…'을 단정하는데 발화 기록에 **한마디뿐인 칭찬**('잘했어요.'·'최고!'처럼 12자 이하 문장)이 6번 이상이고 근거가 상투·막연·반복을 말하지 않을 때. 리포트를 버리지 않고 종합 탭 '자동 점검'에 보여 줄 뿐 | 지시문 규칙(위 두 행)은 AI가 따르는지 알 수 없어서, **선생님이 올려 준 실제 응답 세 개로 코드 쪽 안전망**을 만듦. 기준을 맞춘 결과: Hydrogen 첫 응답(경어 4점 '전 과정에서 경어를 유지', 분명한 반말 질문 6번)과 지시문 `2026-12-21.1` 재분석(칭찬 4점 '일관되게', 한마디 칭찬 15번)은 **각각 걸리고**, Neon 응답과 경어를 3점으로 고친 재분석은 안 걸림. 한국어 말투는 정규식으로 완벽히 가릴 수 없어 **'분명한 경우만' 잡고 놓치는 쪽**을 택함: 물음표가 없는 전사·심층면접·수업나눔은 건드리지 않고, 근거가 이미 사실을 인정하면 모순으로 보지 않으며, 점수가 3점 이하면 이미 깎은 것으로 봄. 한계: 구체적 칭찬의 수는 셀 수 없어서 '구체적 칭찬이 더 많은지'는 못 가림(그래서 근거가 일관성을 단정할 때만). 임계값(반말 3번·칭찬 6번)은 영상 세 개로 정한 값이라 다른 영상에서 오탐·미탐이 나오면 `reportLint.ts`의 `MIN_BANMAL`·`MIN_BARE_PRAISE`를 조정 | `src/lib/quality/reportLint.ts`, `src/components/report/QualityNote.tsx`, `evals/cases.mjs`(6건), `test/quality.test.mjs` |
| 웹판 직접 호출 자동 점검(2026-12-21) | 웹판(Vercel)에서 **브라우저가 내 Gemini 키로 영상을 올리고 바로 채점하는 경로**(`webUpload`→`webAnalyze`의 Gemini 직접 분석)가 자동 점검에 없었음. 휴대폰 크기 웹판 점검(`e2e/web-smoke.mjs`)에 새 블록을 넣음: 새 브라우저 상태에서 가짜 Gemini 키를 붙여 넣고, `generativelanguage.googleapis.com` 요청을 가로채 **파일 올리기(이어 올리기 시작→올리고 마무리→처리 상태 조회)와 스트리밍 채점(SSE)**을 흉내 냄. 확인하는 것: ① 점수 안정화 끔 — 파일 올리기 1회, 채점 요청 1번, 기본 모델(Hydrogen), 완료 카드에 '회 채점 평균' 없음 ② 켬 — 채점 요청 2번, 완료 카드 '2회 채점 평균', 기록에 `meta.runs`·`consistency.runs`=2와 기준별 `runs` 2개, 두 번 점수가 다르면 평균(0.5점 단위)이 되는지, 두 번의 토큰 사용량이 합쳐지는지. 실패하면 화면 안내·가짜 서버가 받은 요청을 같이 출력. **같은 가짜 Gemini로 웹판의 나머지 직접 호출도 점검**: ⓐ 연결 테스트(`webTest`) — 짧은 요청 1번에 성공 안내, 키가 틀리면(400) 쉬운 말 안내 ⓑ 구간 다시 연습(`webPractice`) — 리포트의 장면에서 새 영상을 올려(업로드 1번) 확인 요청 1번, 올린 영상이 요청에 붙고 지난 피드백·개선 방법이 들어가며 '일부 개선' 결과와 분석 기록(`practice`)에 저장 ⓒ 지도안 AI 피드백(`webLessonPlan`) — 글만 보내고(영상·사진 없음) 총평·고쳐 쓰기·연습용 점검표 결과가 나옴 | 점수 안정화를 웹판·2단계로 넓힌 고침(위 행)이 웹판 직접 분석 경로에서는 코드만 읽어 확인했을 뿐이라, 앞으로 이 경로를 바꿀 때 CI가 잡도록 함. 처음 돌렸을 때 가짜 서버가 파일 상태 조회 주소(`/v1/files/…`, 웹판 SDK는 `v1beta`가 아님)를 받지 못해 업로드 실패가 났고(점검 쪽 오류, 앱 문제 아님) 두 경로를 다 받게 고침. **한계**: 가짜 서버는 SDK 통신 규약을 흉내 낸 것이라, **진짜 Gemini 서버가 브라우저 직접 호출(CORS·이어 올리기 응답 헤더)을 허용하는지는 확인하지 못함**(웹판의 다른 Gemini 직접 호출인 지도안 손글씨 옮겨 적기도 같은 방식). 웹판 직접 호출을 실제 영상·실제 키로 돌려 보는 일은 선생님 몫. **이어서 점검한 나머지 두 경로**(같은 날): ⓓ OpenAI·Claude·Grok 키 채점 — 세 회사의 가짜 서버(`api.openai.com`·`api.anthropic.com`·`api.x.ai`)를 두고, 영상 인식은 가짜 Gemini가 한 번, 채점 요청은 그 회사로 브라우저에서 바로 가는지 확인(채점 쪽에는 영상이 가지 않고 발화 기록만 감, 직접 입력한 모델 이름이 요청에 실림, 키는 그 회사 요청 헤더에만 — OpenAI·Grok은 `Authorization: Bearer`, Claude는 `x-api-key`·`anthropic-version`·브라우저 직접 호출 허용 헤더, 완료 카드에 '2단계(영상 인식 …)'와 모델 이름, 기록의 `meta.engine`). Claude는 첫 요청을 '혼잡(529)'으로 거절해 **5초 뒤 자동으로 다시 요청해 성공**하는지도 확인 ⓕ OpenAI·Claude·Grok 연결 테스트(`webTest`의 모델 목록 조회) — 키가 그 회사 요청 헤더에만 실려 한 번 조회하고 성공 안내, 키가 거절되면(401) 쉬운 말 안내, 연결 자체가 막히면('브라우저에서 바로 연결할 수 없었어요') 분석할 때 다시 확인된다는 안내 ⓔ OpenRouter만 연결한 웹판의 구간 다시 연습 — Gemini 키 없이 올린 영상(브라우저 메모리)이 OpenRouter의 영상 모델 요청에 실려 가고, 지난 피드백이 같이 들어가며, 결과가 분석 기록에 남음. **점검하다 찾은 실제 화면 문제**: 지난 기록이 쌓인 뒤 휴대폰(390px)에서 새 분석 화면이 **옆으로 넘쳐 '분석 시작' 단추가 화면 밖(폭 663px)으로 밀렸음** — '지난 연습과 비교' 선택 칸에 긴 기록 이름(한 줄 고정)이 들어가면 한 칸짜리 격자가 그 폭만큼 넓어지던 것(`AnalysisInputForm`의 `grid` 두 칸 배치에 한 칸 폭 지정이 없었음). 앱 쪽을 `grid-cols-1`로 고치고, 점검에는 기록이 쌓인 입력 화면이 옆으로 넘치지 않는지 확인을 넣음(PC 화면은 두 칸이라 영향 없음). **남은 한계**: 이 점검들도 가짜 서버라 진짜 OpenAI·Claude·Grok 서버가 **브라우저 직접 호출(CORS)을 허용하는지, 요청·응답 형식이 지금과 같은지는 확인하지 못함**(Claude는 브라우저 직접 호출 허용 헤더를 넣어 두었지만 실제 거부 여부는 실제 키로만 알 수 있음) | `e2e/web-smoke.mjs`, `src/components/input/AnalysisInputForm.tsx`, `README.md`(웹판 점검 설명) |
| 검증 범위 | 가짜 Gemini·가짜 카메라로 e2e(39개), 단위 테스트(116개), 평가셋(`node evals/run.mjs`), 휴대폰 크기 웹판 점검(`e2e/web-smoke.mjs`, 가짜 OpenRouter·Gemini). **실제로 확인한 것(사용자, 2026-12-10)**: 지도안 피드백·샘플 영상 분석·휴대폰 카메라 녹화 각 1회가 잘 나옴. **아직 실제로 확인하지 않은 것**: 손글씨 사진·PDF 옮겨 적기(실제 손글씨 사진), 25기준 채점기준표 이후의 지도안 피드백, 웹판의 Gemini 직접 호출 전반(점수 안정화·구간 다시 연습 포함, 진짜 Gemini 서버가 브라우저 호출을 받는지) | 이 개발 환경에는 키·기기가 없어 사용자가 직접 확인 | — |

### 남은 일 (v1.4 이후)
0. ~~**Helium 마무리 확인**~~ → 2026-12-21에 Helium을 목록에서 뺐으므로 접음(위 '모델 3개 → 2개'). 비교·청구 확인이 더는 필요 없음. 남은 미해결: Hydrogen 종료 일정(바뀌면 `models.ts`만 고침)
1. ~~실제 키·실제 기기로 한 번씩 확인~~ → 지도안 피드백·샘플 영상 분석·휴대폰 카메라 녹화는 사용자가 확인함(2026-12-10). 남은 것: **실제 손글씨 사진으로 옮겨 적기 정확도**, 수업나눔·꼬리 질문·근거 이동을 실제 키·기기로, **웹판에서 실제 Gemini 키로 직접 분석·점수 안정화 켜 보기**(가짜 서버로만 확인했고 진짜 서버의 브라우저 호출 허용은 미확인), 휴대폰에서 단추를 눌러 보는 느낌 — **웹판 실제 키 확인 순서는 [`docs/real-key-checklist.md`](real-key-checklist.md)**(OpenAI·Claude·Grok 연결 테스트 → Gemini 직접 분석·점수 안정화 → 수업실연 JSON 모으기)
2. ~~지도안 **손글씨 사진·PDF 인식**~~ → 구현함(아래 '손글씨 사진·PDF 옮겨 적기'). **실제 손글씨 사진으로 정확도를 확인하는 일**이 남음(자동 점검은 가짜 Gemini)
3. ~~지도안 기록을 **전체 백업·폴더 동기화에 포함**~~ → 완료(아래 '지도안 기록 맞추기'). 분석 기록이 없어도 지도안 연습만 있으면 '전체 백업'을 만들 수 있게 단추 조건도 고침
4. ~~새 분석 화면의 시간 조건 빠른 고르기(10분·15분…)·고급 설정 안쪽 입력칸도 Astryx로~~ → 완료(위 '입력 화면 Astryx 통일'). 문제 글 칸·문제 보관도 완료(위 '입력 화면 Astryx 통일 2차'). 실전 모드도 완료(위 '입력 화면 Astryx 통일 3차'). 리포트·기록도 완료(위 '입력 화면 Astryx 통일 4차'). 지도안·구간 연습도 완료(위 '입력 화면 Astryx 통일 5차'). 이제 일반 `<input>`·`<textarea>`로 남은 건 숨은 파일 칸(영상 올리기 `VideoDropzone`, `ReportDashboard`, 지도안 사진 올리기 등)뿐이라 그대로 둬도 됨. 실전 중 화면(`ExamRunner`)·`EnginePicker`의 작은 단추도 점검 `25`에 넣어 고침(위 '작은 단추 점검'). 문제 찾기 검색칸도 고쳐서(32px), 휴대폰 점검에서 알려진 작은 단추는 없음
5. 실제 AI 응답을 `evals/recorded/`에 모으기 → 지시문 버전별 품질 기준 만들기. **점검기는 준비됨**(2026-12-21): 기록 화면 'JSON 내보내기' 파일을 그 폴더에 그대로 넣고 `npm run eval`(모델·지시문 버전별로 문제 개수 표시, 예전 형식·깨진 파일도 처리). 폴더의 `.json`은 공개 저장소라 git에서 제외함(선생님이 올려 준 3개는 이 개발 환경에만 있고, 이 문서에는 개수만 적음). 그 3개로 경어·칭찬 자동 점검 규칙을 만들었음(위 '자동 점검 규칙' 행). 남은 것: **지시문 `2026-12-21.2`로 같은 영상을 다시 돌린 응답**(점수 안정화를 켜면 더 좋음)과 **다른 수업 영상의 응답** — 칭찬 상한·경어 지시를 AI가 실제로 따르는지, 자동 점검 기준(반말 3번·한마디 칭찬 6번)이 다른 영상에서 틀리게 걸리거나 못 잡지 않는지 확인하려면 필요함
6. 서버 기록 동기화(hosted), 브라우저 Whisper 무료 전사, ChatGPT 플랜 여러 계정, 2단계 채점 엔진 가격표(`models.ts`)
7. 서명·자동 업데이트(비용이 생기면). ~~Vercel Git 자동 배포 연결~~ → 완료(PR마다 미리보기, 병합하면 운영 배포)
8. ~~점수 안정화를 웹판·2단계 채점에서도~~ → 완료(위 '점수 안정화 확장'). 실제 키로 켜 보고 점수가 덜 흔들리는지 보는 일만 남음(1번에 합침)
9. ~~경어·칭찬이 발화 기록과 어긋나는지 자동 점검~~ → 완료(위 '자동 점검 규칙'). 기준 값의 타당성은 5번의 응답이 더 모여야 확인됨
10. ~~웹판 직접 호출 자동 점검~~ → 완료(위 '웹판 직접 호출 자동 점검': Gemini 영상 직접 분석·점수 안정화·연결 테스트·구간 다시 연습·지도안 피드백·손글씨 옮겨 적기, OpenAI·Claude·Grok 채점, OpenRouter 구간 다시 연습). 웹판 경로 중 자동 점검이 없는 곳은 없음(OpenAI·Claude·Grok의 연결 테스트까지 포함 — 처음 적을 때 이것만 빠져 있어 뒤에 채움). 남은 것은 **진짜 서버가 브라우저 직접 호출(CORS)을 받아 주는지 실제 키로 확인하는 일**(선생님 몫: 위 '실제 키로 한 번씩 확인' 1번과 '웹판 직접 호출 자동 점검' 행의 한계 참고)
