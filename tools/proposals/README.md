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

링크 규칙: `templates.json`의 `demo`(직접 써 볼 수 있는 주소)가 없는 업종은 초안을 만들지 않습니다. 링크가 404·5xx면 건너뛰고, 접속 확인을 못 하면 '열림 미확인'으로 표시합니다.
보내기 전에 `python pipeline.py lint queue.csv`가 통과해야 합니다.

언어 규칙: 후보의 `lang` 칸(비우면 ko)이 ko가 아니면, 틀에 `links.<lang>`(그 언어로 열리는 것을 확인한 체험 주소)와 `subject_<lang>`·`body_<lang>`이 있어야 초안을 만듭니다. 없으면 `batch/fix_first.md`에 고칠 것으로 적힙니다. 다음 묶음 전에 먼저 고칩니다.
반송 규칙: 반송·수신 거부가 오면 `python pipeline.py bounce block.csv 주소 --reason 이유`로 기록하고, build와 lint에 `--block block.csv`를 줍니다.
받는 도메인의 메일 서버(MX)가 없거나 확인이 안 되면 초안을 만들지 않습니다. 메일 서버가 있어도 주소 자체가 없으면 반송될 수 있습니다.

규칙: 제안을 공개로 받지 않는 곳에는 보내지 않습니다. 후보·장부·초안 파일은 개인정보이므로 저장소에 올리지 않습니다.
