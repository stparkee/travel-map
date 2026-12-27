# 박목수의 세상구경 지도

「박목수의 세상구경」(`mjb-travel.blogspot.com`)에 올린 전국 여행·숙소 핫이슈를 한눈에 보는 지도 페이지입니다.

- 라이브: https://stparkee.github.io/travel-map/
- 구성 파일: `index.html` (외부 CSS·JS 없음, 사진은 Blogger 원본 URL 사용), `og-share.jpg` (카톡·SNS 공유 미리보기 카드 1200×630), `icon-180.png` (홈 화면 앱 아이콘 180×180)

## 화면 구성
- **지금 뜨는 핫이슈** — 게시된 글 카드를 좌우로 넘겨 보는 가로 스크롤 바 (카드를 누르면 해당 블로그 글로 이동)
- **대한민국 지도** — 시·도 SVG 지도. 강원(속초·설악산·대관령), 전북(무주 덕유산), 해외(튀르키예)는 활성, 나머지 권역은 준비 중 안내
- **권역 카드** — 선택한 권역의 명소 카드와 숙소 링크(세시간전 · 아고다 / 하나투어)

## 출처·고지
- 사진 ⓒ 박목수 · 밴드 ‘야생화 풍경여행’
- 지도 경계: 통계청 2018 시·도 기준
- 이 페이지에는 제휴 마케팅 링크가 포함되어 있으며, 이에 따른 일정액의 수수료를 제공받을 수 있습니다.

## 수정 방법
`work/travel-map-preview/template.html`을 고쳐 `python3 work/travel-map-preview/build.py`를 실행하면 `work/travel-map-preview/index.html`이 다시 생성됩니다. 그 파일을 이 저장소의 `index.html`로 복사해 커밋한 뒤 **`main`과 `gh-pages` 두 브랜치에 함께 푸시**하면 반영됩니다. (GitHub Pages가 `gh-pages` 브랜치 루트에서 서빙 중이며, `main`과 내용은 같습니다.)

```
git push origin main main:gh-pages
```
