# Gtus 청년부 찬양단

Gtus 청년부 찬양단이 악보, 콘티(셋리스트), 송폼을 스마트폰에서 함께 보는 설치형 웹앱입니다.

## 지금 되는 것 (2단계)

- 초대 링크로 팀에 참여, 새 팀 만들기
- 팀원 목록, 내 이름과 파트 수정
- 곡 등록: 제목, 원키, 박자, 태그, 저작권 표기, 참고 영상(5개까지)
- 악보 올리기: 사진 찍기, 앨범에서 고르기, PDF 파일 (키별로 여러 벌)
- 곡 목록 검색과 태그 거르기, 악보 크게 보기

콘티, 송폼 편집, 악보 필기, 인터넷 없이 악보 열기는 다음 단계에서 추가합니다.

## 구성

| 위치 | 내용 |
|---|---|
| `src/` | 화면 코드 (React, TypeScript) |
| `public/config.json` | 서버 주소와 공개 키. 이 파일만 고치면 연결 대상이 바뀝니다 |
| `supabase/schema.sql` | 데이터베이스 설계. Supabase의 SQL Editor에서 한 번 실행합니다 |
| `.github/workflows/deploy.yml` | main 브랜치에 올리면 GitHub Pages로 자동 배포 |

## 서버 준비 (Supabase)

1. 프로젝트의 SQL Editor에 `supabase/schema.sql` 내용을 붙여 넣고 실행합니다.
2. Authentication 설정에서 익명 로그인(Anonymous sign-ins)을 켭니다.
3. `public/config.json`에 프로젝트 주소(`supabaseUrl`)와 공개 키(`supabaseKey`, publishable 또는 anon 키)를 넣습니다.
   공개 키는 앱 코드에 들어가도록 만들어진 값입니다. 비밀 키(secret, service_role)는 절대 넣지 않습니다.

## 내 컴퓨터에서 실행

```
npm install
npm run dev
```
