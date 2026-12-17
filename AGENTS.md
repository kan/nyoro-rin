# NYORO-RIN — Agent向け開発ガイド

NYORO-RIN（`nyoro-rin`）は、スリザーリンクをベースにした、スマートフォン向けのロジックパズルゲームです。

輪はデフォルメしたヘビとして表現します。

名称の「NYORO-RIN」は、スリザーリンク（slither link）を和訳した語呂で、ヘビが這う「にょろ」と、link と描く「輪」を表す「りん」を組み合わせたものです。

kan-game.app のゲームの 1 つで、技術構成・ID 基盤・記録とランキングの仕組みは TAKO-SEN（kan/tako-sen）に倣います。迷ったときは TAKO-SEN の実装と文書を参考にしてください。ただし、NYORO-RIN の文書と食い違う場合は NYORO-RIN の文書を優先します。

## 設計仕様の参照

ゲームの仕様・設計判断については、実装前に必ず [`docs/DESIGN.md`](docs/DESIGN.md) を確認してください。

特に以下に関係する変更では、`docs/DESIGN.md` を正とします。

- ゲームルール
- 入力（タップ・なぞり・長押しの拡大）
- アシスト（自動 × とガイド）
- 問題生成
- Solver
- Logical Solver と定石
- ヒント
- 難易度
- 盤面の視覚表現とヘビのテーマ
- ゲーム進行・計時・スコア
- データ保存

問題 ID・保存データ・API・DB の契約は [`docs/DATA_CONTRACT.md`](docs/DATA_CONTRACT.md) を正とします。

詳細なゲーム仕様や UX 仕様をこのファイルへ重複して記載しないでください。

実装上の都合と `docs/DESIGN.md` が衝突する場合は、`docs/DESIGN.md` を優先します。

要求された機能が `docs/DESIGN.md` の「設計原則」に反する可能性がある場合は、勝手に実装方針を変更せず、その矛盾を指摘してください。

`docs/DESIGN.md` 第 23 章の未決事項に関わる実装は、決まるまで着手せず、利用者に確認してください。

## プロトタイプ

[`docs/prototype/demo.html`](docs/prototype/demo.html) は、入力・アシスト・ヒント・生成の考え方を確かめた 1 ファイルのプロトタイプです。挙動の参考にしてください。

- プロトタイプは仕様の正本ではありません。`docs/DESIGN.md` と食い違う場合は `docs/DESIGN.md` に従います
- コードをそのまま移植せず、下の「アーキテクチャ」に沿って型付きのモジュールに書き直してください
- プロトタイプの乱数とシードの形式は本番と違います（本番は `docs/DATA_CONTRACT.md`）。プロトタイプのシードとの互換は不要です

## 技術構成

基本技術として以下を使用します。

- TypeScript
- Vue 3
- Vite
- Cloudflare Workers + Static Assets
- D1
- Vitest

特別な理由がない限り、この構成から外れないでください。

ゲームはバックエンドへの接続なしでもプレイ可能なクライアントアプリケーションとして成立させます。

Cloudflare 固有の処理をパズルのコアロジックへ持ち込まないでください。

小規模かつ十分にテスト可能な実装で済む場合は、安易に外部依存を追加しないでください。

## ローカルでの開発サーバー

kan-game.app の ID 基盤（kan/game の `cf dev`）と、ゲーム（`vite`）は `scripts/dev.mjs` が一括で起動します。画面と API の Worker は `@cloudflare/vite-plugin` で vite の中で動くので、`/api` の proxy はありません。Worker のソースを変えると HMR で反映されます。取り決めの正本は kan/game の `docs/GAME_GUIDE.md`「ローカルの開発」です。

| コマンド           | 用途                                                                                                 |
| ------------------ | ---------------------------------------------------------------------------------------------------- |
| `npm run dev:roji` | [roji](https://github.com/kan/roji) を通して起動する。`https://nyoro-rin.<roji のドメイン>` で開ける |
| `npm run dev:all`  | roji なしで起動する。画面は `http://localhost:5173`                                                  |

- roji が使える環境では、ローカルの開発サーバーを `npm run dev:roji` で起動してください。**その環境では、`npm run dev:all`、`npm run dev`、`vite` や `wrangler dev` の直接の実行で起動しないでください。**
  - 理由: ポートを固定すると、他のプロジェクトの開発サーバーと衝突します。`roji run` は空いているポートを選び、決まった URL を付けます。
  - roji が使えるかは、`command -v roji` が成功し、`roji health` が「正常」を返すことで確かめます。
  - 開く URL は、起動時に出る `roji: https://... -> localhost:<ポート>` の行か `roji routes` で確かめてください。roji のドメインは環境ごとに違うので、URL を決め打ちしないでください。
- roji が入っていない、または動いていない環境では、`npm run dev:all` を使ってください。画面のポートは 5173 に固定で、使用中なら起動に失敗します。別のポートへ移すと、`scripts/dev.mjs` が API と ID 基盤へ渡す `ALLOWED_ORIGINS` から外れ、`403` が返るためです。
- ID 基盤のポートと、2 つの Worker のデバッガー（inspector）のポートは、起動のたびに空いているものを選びます。ID 基盤のポータルの URL は `VITE_KAN_GAME_PORTAL` で、API の inspector のポートは `NYORO_INSPECTOR_PORT`（`vite.config.ts` の `cloudflare({ inspectorPort })`）で渡します。ポートを決め打ちしないでください。
- `scripts/dev.mjs` は、画面の origin（roji を通す場合は roji が付けた URL の origin も）を `ALLOWED_ORIGINS` として API と ID 基盤へ渡します。`.dev.vars` に origin を書き足さないでください。
  - API へは、環境変数 `NYORO_DEV_VARS`（JSON）で vite へ渡し、`vite.config.ts` の `devVars()` が `cloudflare({ config })` で `vars` を上書きします。ID 基盤の公開鍵（`ID_PUBLIC_KEYS`）と `DAILY_SEED_SECRET` も同じ経路です。VAPID の鍵は、`VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` を環境変数に与えたときだけこの経路で渡り、与えなければ手元では通知が動きません。この上書きは `vite` の dev（`command === "serve"`）のときだけで、ビルドには入りません
  - **`.dev.vars`（無ければ `.env`、`.env.local`、プロセスの環境変数）に同じ名前の値があると、`vite` はそちらを使います**（`wrangler dev --var` と逆です）。`scripts/dev.mjs` は、`vite` が読むファイル（`.dev.vars` があればそれだけ）に自分が渡す名前があると、値が同じでも案内を出して止まります。ファイルから消してください。同じ名前の環境変数は `vite` へ渡しません。シェルに残った `CLOUDFLARE_ENV` は、`vite` にも kan/game の `cf dev` にも渡しません（渡すと `vite` が `wrangler.jsonc` の env の設定で起動し、`ID` が `kan-game-local` につながらなくなります）。kan/game には `cf dev --mode local` で、ローカルの設定も明示します。`DAILY_SEED_SECRET` だけは、ファイルに空でない値があれば止まらずにその値を使い、ファイルに無ければローカル用の値を渡します。値が空なら、デイリーが `503 daily_unavailable` になるので、案内を出して止まります。`vite` がファイルから取るのは、`wrangler.jsonc` の最上位で宣言した名前と、`scripts/dev.mjs` が渡す名前だけです。そのため VAPID の鍵は、ファイルだけに書いても使われません。環境変数でも与えるとファイルの値が勝つので、止まります。VAPID の鍵は環境変数で与えてください
  - 起動時に `Missing required secrets: ALLOWED_ORIGINS, DAILY_SEED_SECRET` の警告が出ますが、vite-plugin が `vars` の上書きより前に `secrets.required` を調べるためで、値は Worker へ届いています
- 初回と、マイグレーションを足した後は、起動の前に `npm run db:migrate` を実行してください。`dist` は要りません。

### ローカルの ID 基盤

ローカルでも、ID は本番と同じ経路（kan-game.app の ID 基盤と Cookie）で発行と検証をします。ログインを省く仕組みは作りません。

- kan/game はこのリポジトリの隣（`../game`）に置きます。別の場所なら環境変数 `KAN_GAME_DIR` で指定します。
- API は dev registry で、別プロセスの ID 基盤（`kan-game-local`）に `ID` binding でつながります。dev registry の既定の場所は、kan/game の `cf dev`（内部で `wrangler dev` が動く）と `@cloudflare/vite-plugin` で違います。`scripts/dev.mjs` が `CLOUDFLARE_DEV_REGISTRY_PATH` を kan/game の取り決めの場所（`~/.config/.wrangler/registry`。Linux での wrangler の既定）に設定し、2 つのプロセスへ渡します。これを外すと `ID` が `Worker "kan-game-local" not found` で 503 になります。
- cron（`triggers`）は手元では自動で起動しません。`curl "http://localhost:<vite のポート>/cdn-cgi/handler/scheduled?cron=0+14+*+*+*"` のように、cron の式を付けて起動します。
- 記録はローカルの D1（`nyoro-local`）に、ID と名前は kan/game のローカルの D1 に入ります。
- 退会の連携には、kan/game 側に NYORO-RIN の GameService の binding（`GAME_NYORO`）が必要です。kan/game の変更は、このリポジトリの作業とは別に利用者へ確認してください。

## プレイログと感想

遊んだ人のプレイログ（`docs/DESIGN.md` 20.1）と感想（20.2）は、集計 CLI の `npm run stats` で読みます。管理画面は作りません。読んで直す候補をまとめる手順は `.claude/skills/playlog-review/SKILL.md` にあります。

- `npm run stats` は SELECT だけを実行し、D1 に書き込みません。
- **`--env dev` と `--env production` はリモートの D1 を読みます。実行する前に利用者の承認を得てください。** `--env local`（既定）は承認なしで実行して構いません。
- **この repo は公開しています。** issue・コミット・PR に、感想の本文や ID の一部、`playId` を載せないでください。感想は要約し、個人を特定できる内容を落としてください。
- プレイログの形式を変えるときは、`docs/DATA_CONTRACT.md` の「プレイログ」を先に変えてください。送られた古いログも読めるように、イベントの種類は足すだけにし、既存の種類の意味を変えないでください。

## デプロイ

手順は [`docs/DEPLOY.md`](docs/DEPLOY.md) にあります。デプロイ、リモートの D1 への操作（作成、マイグレーション、SELECT 以外のクエリ）は、利用者の承認を得てから行ってください。

## アーキテクチャ

パズルロジックは Vue、DOM、Cloudflare Workers、永続化、表示処理から独立させます。

責務分担の目安は以下です。

```text
src/
  core/       盤面モデル・ルール・Solver・Logical Solver・定石・Generator・難易度・アシストの導出・成績・タイマー・保存・同期キュー・プレイログ・感想
  ui/         入力判定（タップ・なぞり・長押し・拡大）・ヒント表示補助・各画面のコンポーネント・盤面生成用の Web Worker・ID とオンライン処理
  worker/     Cloudflare Workers の API（認証・履歴・プロフィール・ランキング・実績・デイリー・通知・プレイログ・感想・GameService）
  App.vue     画面表示と操作の連携
migrations/   D1 のマイグレーション
scripts/      ローカルの開発サーバー・Generator の計測・プレイログと感想の集計
docs/
  DESIGN.md          ゲームルールと設計原則の正本
  DATA_CONTRACT.md   問題ID・保存データ・API・DB の契約
  prototype/         プロトタイプ（参考）
```

これは厳密なディレクトリ指定ではありません。実装上の理由があれば変更して構いませんが、この構成例に合わせるためだけの不要な抽象化やディレクトリは作らないでください。

### Core

`src/core/` は可能な限り pure TypeScript として実装します。

例外として保存処理（`storage.ts` など）はブラウザの保存を扱います。パズルのルール・Solver・Generator から保存処理を参照せず、保存先へのアクセスは小さなインターフェース越しに行ってください。

Core の純粋なパズルロジックは以下の環境から利用できる状態を維持してください。

- ブラウザ
- テスト
- Web Worker（盤面生成）
- Cloudflare Workers（結果の検証で、サーバーもシードから盤面を再生成します）

Core の関数は暗黙的なグローバル状態に依存せず、明示的な入力と戻り値を優先します。

問題生成など乱数を使用するアルゴリズムでは、seed 指定可能な乱数源を注入できるようにし、不具合を再現可能にしてください。

### UI

Vue コンポーネントは主に以下を担当します。

- 描画
- ユーザー操作
- アニメーション
- アクセシビリティ
- Core の結果をプレイヤー向け表示へ変換すること

ゲームルールの正となる実装を Vue コンポーネントへ置かないでください。

矛盾の表示・自動 ×・ガイドの判定は Core が返し、UI は表示だけを行います。同じルールを UI 側で再実装しないでください。

### Worker

`src/worker/` に、認証・完了記録の同期・プロフィール・問題別ランキング・週間ランキング・実績・デイリー・デイリーの通知（Web Push）・プレイログ・感想の API と、ID 基盤から呼ばれる GameService を置きます。保存先は D1 です。

ID の契約（Cookie の検証、RPC の型、名前の規則、テスト用の偽物と Cookie）は、kan/game が配るパッケージ `kan-game` を依存として使います（`kan-game/token`、`kan-game/rpc`、`kan-game/name-rules`、`kan-game/testing/*`。kan/game の `docs/GAME_GUIDE.md`「依存として入れる」）。

- 版は `package.json` の `kan-game` で、kan/game の tag を semver で指します（`github:kan/game#semver:^<版>`）。上げるときは `npm install "kan-game@github:kan/game#semver:^<版>"` を実行します。
- `kan-game` は TypeScript のソースのまま配られます。`scripts/*.ts` から node で直接 import しないでください（node は `node_modules` の `.ts` の型を除去しません）。
- パッケージのコードは kan/game のテストが確かめるので、ここでテストベクターによる検証を繰り返しません。
- `kan-game` は自前のコードとして扱い、ライセンス一覧に載せません（`scripts/licenses-plugin.ts` の `OWN_PACKAGES`）。

API・DB の契約は `docs/DATA_CONTRACT.md` を正とし、変更するときは先に確認してください。

Worker は薄く保ちます。パズルの判定（盤面の再生成・問題 ID の計算・輪と正解の照合）は Core を呼び、Worker 側で再実装しないでください。

Workers が利用できるという理由だけで、Solver や問題生成をサーバーへ移さないでください。通常問題はクライアントで生成し、ID や名前がなくても、オフラインでも遊べる状態を維持します。例外はデイリーの盤面で、シードを secret（`DAILY_SEED_SECRET`）から作るので、サーバーだけが作ります（`docs/DESIGN.md` 25.2）。secret の値を repo・issue・ログに書かないでください。デイリーの通知の秘密鍵（`VAPID_PRIVATE_KEY`）も secret です（`docs/DEPLOY.md`）。

D1 のスキーマ変更はマイグレーションを追加して行い、適用済みのマイグレーションを書き換えないでください。リモートの D1 への適用とデプロイは、利用者の承認を得てから行ってください。

## ドメインモデル

ゲーム上の概念を明示的にモデル化してください。

たとえば以下です。

- board
- cell
- vertex（点）
- edge（辺）
- clue（数字）
- loop（輪）
- edge mark（線・×）
- derived cross（アシストの自動 ×）
- constraint
- conflict（ルール上の矛盾）
- logical move
- technique
- hint
- generated puzzle

UI 由来の表現をゲーム状態として使用しないでください。

特に以下をゲーム状態の識別子として使用しないでください。

- CSS class
- 表示色
- Vue コンポーネントの状態
- 描画上の座標・SVG の要素

辺・点・マスの番号付けは `docs/DATA_CONTRACT.md` の「盤面の表現」に従い、Core に 1 か所だけ定義してください。

プレイヤーの × と、アシストの自動 × は別概念です。自動 × をプレイヤーの状態として保存しないでください。

通常問題は 7 × 7、デイリーは 10 × 10 です。盤面サイズはこの 2 つだけで、Core アルゴリズムの可読性を損なうような不要なマジックナンバー依存は避けてください。任意サイズの選択 UI や、難易度ごとのサイズ変更は行いません。

## Solver の分離

以下は別の責務として扱います。

### Complete Solver

Complete Solver は数学的な正しさを判定します。

- 解が存在するか
- 唯一解か
- 複数解か
- 現在のプレイヤー状態（線と ×）が矛盾しているか

探索・バックトラッキングを使用して構いません。人間らしい解法を再現することより、正確性と十分な性能を優先します。

### Logical Solver

Logical Solver は、人間が理解・適用できる定石をモデル化します。

以下を行えるようにしてください。

- 適用可能な定石を発見する
- なぜその定石が適用できるかを表現する
- 関係する数字・点・辺を示す
- 導出される線と × を構造化データとして返す
- brute-force の結果を人間向けヒントとして偽装しない

Logical Solver は以下で共有します。

- ヒント
- アシスト（自動 × とガイド）
- チュートリアル
- 難易度の判定
- Generator の評価

各 Technique は独立してテスト可能にしてください。

Logical Move には、UI 側が推論を再構築しなくても説明・ハイライトできるだけの情報を含めてください。

「仮置き」の Technique は、仮に決めた辺から矛盾に至った数字や点を Logical Move に含めてください。「どこかで矛盾する」だけの説明にしないでください。

## Puzzle Generator

問題生成はテスト時に再現可能でなければなりません。

以下の優先順位を維持してください。

1. 正しい問題を生成する（通常は 7 × 7）
2. 正解の輪を先に作り、構築時点で少なくとも 1 解を保証する
3. Complete Solver で唯一解を確認する
4. 対応済みの人間向け定石のみで解けることを確認する
5. 解法に関する統計情報を収集する
6. 難易度分類の精度・問題の多様性を改善する

Generator 自身の前提とは独立して、生成結果を必ず検証してください。

探索は試行回数と手数で打ち切り、時間では打ち切らないでください。マシンの負荷で同じシードから別の盤面ができてしまうためです。

シードコードには Generator の版が含まれます。生成アルゴリズムを変更するときは、版を上げ、旧版の生成処理は凍結して残してください。版ごとの盤面は固定ハッシュのテストで守ります。Solver や定石を変更するときも、このテストを通してください（定石の変更で難易度の判定が変わると、同じシードから別の盤面になりうるため）。

選択難易度と実際の評価が常に一致する前提で UI やテストを書かないでください。

## テスト

以下には自動テストが必要です。

- ゲームルール（輪・枝分かれ・数字）
- 盤面の番号付け
- Complete Solver
- Logical Solver
- 各 Technique
- アシストの自動 × とガイド
- 矛盾の判定
- ヒント（優先順位と段階）
- Generator
- 難易度の判定
- 入力の変換（なぞり・タップ・拡大表示内の座標から辺への変換）
- プレイ時間・一時停止・再読み込み時の復元
- ローカル成績・スコア・保存
- Worker の API（認証・検証・冪等性・ランキング・退会）

最低限、以下をテストしてください。

- 正しい完成盤面
- 不正な完成盤面（複数の輪、枝分かれ、数字の不一致、途切れた線）
- 解なし
- 唯一解
- 複数解
- 各 Logical Technique（適用できる場合とできない場合）
- 矛盾したプレイヤー状態
- 誤った線と誤った ×
- 自動 × が線を導かないこと
- ヒントが × だけの一手より線の一手を優先すること
- Generator が生成した盤面の妥当性と唯一解
- 同一 seed からの決定的な問題生成
- 問題 ID の安定性
- READY 画面・一時停止・再読み込みを挟んでも計時が正しいこと
- 同一クリアの重複記録防止と、未操作の問題をプレイ数へ含めないこと

Solver や Generator の不具合を修正する場合は、可能な限りその状態または seed を回帰テストとして追加してください。

ドメインレベルで検証できる内容について、アニメーション時間などの UI 実装詳細へ依存するテストは避けてください。

テストは `vitest.config.ts` の 2 つの project で動きます。

- `node`: Core、Generator、画面の補助、scripts のテスト
- `worker`: Worker のテスト（`tests/worker-*.test.ts`）。`@cloudflare/vitest-plugin` で Workers のランタイム（workerd）の上で動かします。旧名の `@cloudflare/vitest-pool-workers` を入れないでください
  - Worker は `tests/wrangler.jsonc`（本物の entry と、メモリ上の D1）で動きます。マイグレーションは `tests/apply-migrations.ts` がテストファイルごとに当てます
  - HTTP の API は `tests/worker-env.ts` の `call` で、env の一部（`ID` を `fake-id-platform` にするなど）を `workerEnv` で差し替えて呼びます
  - GameService は `cloudflare:workers` の `exports.GameService` から、本物の entrypoint を通して呼びます
  - テスト用の binding を足したら `tests/env.d.ts` に型を足してください

## 入力と操作

入力仕様は `docs/DESIGN.md` 第 7 章を参照してください。

ジェスチャー認識と、それによって実行されるゲーム操作は分離してください。

たとえば pointer event 内に線のルールを書くのではなく、

```text
点から点へのなぞり
    ↓
辺 e に線を引く
    ↓
Core へ操作要求
```

のように変換してください。長押しの拡大も「拡大表示を開く」という UI の操作であり、ゲームの状態を変えません。

スマートフォンのタッチ操作を第一に設計します。開発・デバッグ用としてマウスでも十分操作できるようにしてください。

テキスト選択、コンテキストメニュー、ズーム等のブラウザ標準操作を抑制する場合は、盤面と拡大表示だけに限定してください。

アクセシビリティを理由なく広範囲に無効化しないでください。

## アクセシビリティと視覚設計

ゲーム状態を色だけに依存させてはいけません。

以下を維持してください。

- 線・×・自動 × の明確な見分け
- 矛盾の表示を、色に加えて形（点の大きさ・線の形）でも示すこと
- ヒント・ガイドの強調が数字を隠さないこと
- 適切なフォーカス・操作状態
- 動きを減らす設定の尊重（ヒントの点滅、クリアのヘビの演出）

アクセシビリティ改善によって、盤面が過度に騒がしくならないよう注意してください。

## 永続化

ローカル保存が基本です。ID や名前がなくても、オフラインでも、プレイ・保存・成績の閲覧ができる状態を維持してください。

端末に保存する対象と形式は `docs/DATA_CONTRACT.md` を正とします。設定を追加するときは同じ方針で保存してください。

kan-game.app の ID を持つ端末の完了記録は、プレイヤー名の設定前からサーバーへ同期します。ランキングへの公開は、名前と公開への同意を設定したあとのクリアに限ります。プレイ中の盤面は同期しません。ローカルの匿名ユーザー ID を、サーバーでの所有権の証明に使わないでください。所有権の証明に使うのは、ID の Cookie（ID 基盤が署名したもの）だけです。

永続化処理は小さなインターフェースの背後へ分離してください。

保存データの形式を変えるときは版を上げ、旧版からの移行と、破損したデータの扱いをテストしてください。

## パフォーマンス

盤面は 7 × 7（デイリーは 10 × 10）と小規模です。まず単純で正しいアルゴリズムを優先してください。

ただし Generator は 1 つの盤面を作る間に、数字を 1 つ取り除くたびに Logical Solver（上級では Complete Solver も）を呼びます。この経路を変更するときは、変更の前後で生成時間を計測し、結果を記録してください。プロトタイプでの計測値は `docs/DESIGN.md` 13.6 にあります。

アシストとヒントは操作のたびに Logical Solver を呼びます。スマートフォンで入力が引っかからない速さを保ってください。

Solver や Generator を Vue のリアクティビティ等へ不要に結合せず、実測して問題が確認されてから最適化してください。

通常問題の生成は Web Worker で行います。生成が重くなった場合も、サーバーへ移す前にクライアント側での改善を検討してください。

## コード品質

以下を優先します。

- 小さく責務の明確なモジュール
- 明示的な型
- パズル状態変換における pure function
- 可能な範囲で immutable な戻り値
- パズルの概念に基づいた命名
- 構文ではなく、非自明な推論を説明するコメント

以下を避けてください。

- 過剰なフレームワーク抽象化
- 不要な DI framework
- ゲームルールの重複実装
- magic coordinate
- Core と表示処理の密結合
- テストやコメントにしか存在しないゲームルール

変更を完了と判断する前に、format、type check、関連テストを実行してください。

## スコープ管理

実装してよい範囲は、`docs/DESIGN.md` 第 22 章と、利用者が issue などで決めた機能です。その範囲を超えるものを先回りして実装しないでください。

特に以下は実装しないでください。

- 共有リンク（シードコードの共有で代える）
- 課金
- 広告
- 消費アイテム
- ソーシャル機能
- リアルタイム対戦・協力プレイ
- 追加ゲームルール（六角形の盤面、塗り分け入力など）
- 7 × 7 と 10 × 10 以外の盤面サイズ

合理的な将来拡張を意図的に妨げる必要はありませんが、将来使うかもしれないという理由だけで実装を複雑化しないでください。

判断に迷った場合は、`docs/DESIGN.md` の設計原則を維持できる最も単純な実装を選択してください。
