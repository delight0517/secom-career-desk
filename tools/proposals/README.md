# 협업 제안 묶음 (토큰 절약)

아무것도 보내지 않습니다. 업체당 LLM 조사는 하지 않습니다.

1. `candidates.csv` 작성: `name,category,official_url` (category: gallery, workshop, bookstore, stay)
   창구가 다른 대상(예: 입점할 공간, 수업 맡길 기관)만 받는 곳은 `fit` 칸에 `no`.
2. `python pipeline.py verify candidates.csv -o verified.csv`
   공식 페이지에 협업 제안을 받는다는 문구가 있는 곳만 `ok`. 거절 문구·무단수집 거부는 `refused`.
3. `python pipeline.py build verified.csv --ledger ledger.csv --sender "보내는 이" -o batch`
   `ledger.csv`는 연락 장부 시트의 '연락 장부' 탭을 CSV로 받은 것.
4. `batch/hooks_needed.csv`의 hook 칸(업체당 한 줄)만 모델이나 사람이 채우고 `--hooks`로 다시 build. 50곳씩 한 번에.
5. `batch/review-01.md`…(10건씩)를 사람이 검토합니다. 보내기는 이 도구에 없습니다.

링크 규칙: `templates.json`의 `demo`(직접 써 볼 수 있는 주소)가 없는 업종은 초안을 만들지 않습니다. 메일의 모든 링크는 로그인 없이 열린 것이 확인돼야 합니다. 로그인·권한 화면, 404·5xx, 확인 실패는 초안을 막습니다. chatgpt.site·claude.ai·구글 문서 주소는 항상 막습니다. 접속이 안 되는 환경에서 로그아웃 브라우저로 직접 열어 봤다면 `--opened 주소`를 줍니다.
보내기 전에 `python pipeline.py lint queue.csv`가 통과해야 합니다.

데모 맞춤 규칙: 받는 곳에 맞는 화면만 보냅니다. 업종 기본 데모(`templates.json`)나 그곳 전용 데모(후보의 `demo` 칸)를 쓰고, 둘 다 없으면 초안을 보류하고 어떤 데모가 필요한지 `fix_first.md`에 적습니다. 공방·작가에게는 운전 게임이 아니라 작품을 아늑하게 보여주는 전시형 화면을 씁니다. 실제 공간이 있는 공방·카페·상점(향수, 가죽 등)은 2D 목록이 아니라 그 공간을 본뜬 3D로 만듭니다(2027-01-02): 공간감과 생동감 있는 색, 눌러서 확대하고 물건을 눈앞에서 보는 단계, 그곳에서 무엇을 하는지(커플 체험 등) 보여주는 이야기. 이 기준에 못 미치면 후속 메일 초안을 보류합니다. 만드는 법은 brainwire-app `docs/craft-shop-3d-demo.md`.
전시형 데모 만들기: brainwire-app 전시관의 `rooms/<받는 곳>/`에 `info.json`(간판, 색, 전시대 자리)과 `artworks.json`(자리마다 이름, 설명)만 만들고 `registry.ts`에 `unlisted:true`로 등록합니다. 장면 코드는 `core/cozy-scene.mjs` 하나를 같이 씁니다(PR brainwire-app #401). 새 장면은 근후 님이 화면을 확인한 뒤에만 공개합니다. 받은 답장에서 고칠 점이 나오면 이 규칙과 틀을 먼저 고칩니다.
언어 규칙: 후보의 `lang` 칸(비우면 ko)이 ko가 아니면, 틀에 `links.<lang>`(그 언어로 열리는 것을 확인한 체험 주소)와 `subject_<lang>`·`body_<lang>`이 있어야 초안을 만듭니다. 없으면 `batch/fix_first.md`에 고칠 것으로 적힙니다. 다음 묶음 전에 먼저 고칩니다.
반송 규칙: 반송·수신 거부가 오면 `python pipeline.py bounce block.csv 주소 --reason 이유`로 기록하고, build와 lint에 `--block block.csv`를 줍니다.
받는 도메인의 메일 서버(MX)가 없거나 확인이 안 되면 초안을 만들지 않습니다. 메일 서버가 있어도 주소 자체가 없으면 반송될 수 있습니다.

규칙: 제안을 공개로 받지 않는 곳에는 보내지 않습니다. 후보·장부·초안 파일은 개인정보이므로 저장소에 올리지 않습니다.

## 어디에 먼저 알릴지 고르기 (rank.py)
`python rank.py --budget 20` 은 `audiences.csv`의 나라·대상·방법을 점수순으로 보여 주고 이번 횟수를 나눕니다(70%는 상위 3곳, 30%는 덜 해 본 곳). 한 주 뒤 `id,tried,success` 줄을 `results.csv`에 적고 `--results results.csv`를 주면 반응률이 실제 값으로 바뀝니다. success는 답장이나 가입처럼 상대가 반응한 수입니다. 새 후보는 줄을 더하면 됩니다. 맞음·닿는 수·처음 반응률은 추정값입니다. 보내기 전 확인(주소, 링크, 거절 문구)은 위 pipeline.py가 합니다.

## 세콤에서 보내기 (bridge.py)
1. AIEB 후보를 `python pipeline.py build verified.csv --templates templates_aieb.json …`로 초안을 만듭니다.
2. 세콤이 켜지는 PC에서 `python bridge.py queue batch/drafts.csv` → 세콤 업무 대기에 '승인 대기'로 올라옵니다. 받는 주소와 글을 보고 승인한 뒤, 열린 메일 화면에서 사람이 보내기를 누릅니다.
3. 한 주 뒤 `python bridge.py results <세콤 사용자 폴더>/secom-promo-queue.json --replies replies.csv --block block.csv` → `rank.py --results results.csv`.

## 재고 점검

`python stock.py queue.md --min 20` 는 바로 보낼 수 있는 초안 수가 목표보다 적거나 이미 보낸 주소가 섞이면 알려주고 종료 코드 1을 냅니다. 메일 주소가 든 queue.md는 저장소에 올리지 않습니다.
