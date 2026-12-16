<script setup lang="ts">
/**
 * The menu: everything that is not playing the board lives here, so the
 * play screen stays the board and a few buttons.
 */
import { nextTick, ref, shallowRef, watch } from "vue";
import { type DifficultyChoice } from "../core/difficulty-choice";
import { type FeedbackContext } from "../core/feedback";
import { type LeaderboardEntry } from "../core/leaderboard";
import { type Difficulty, type Puzzle } from "../core/model";
import { puzzleId } from "../core/puzzle-identity";
import { type SeedCode, parseSeedCode } from "../core/seed-code";
import { type ResultHistory } from "../core/results";
import { type AssistLevel, type Settings } from "../core/settings";
import AboutPanel from "./AboutPanel.vue";
import AccountPanel from "./AccountPanel.vue";
import AchievementsPanel from "./AchievementsPanel.vue";
import DailyNoticeSetting from "./DailyNoticeSetting.vue";
import DailyRankingPanel from "./DailyRankingPanel.vue";
import FeedbackPanel from "./FeedbackPanel.vue";
import InstallSteps from "./InstallSteps.vue";
import LeaderboardList from "./LeaderboardList.vue";
import OtherGamesBar from "./OtherGamesBar.vue";
import RecordsPanel from "./RecordsPanel.vue";
import UiIcon from "./UiIcon.vue";
import WeeklyRankingPanel from "./WeeklyRankingPanel.vue";
import { installOffer, promptInstall } from "./install";
import { DIFFICULTY_CHOICE_LABELS } from "./labels";
import { useModalDialog } from "./modal-dialog";
import type { Online } from "./use-online";

export type MenuPage =
  | "top"
  | "new"
  | "records"
  | "ranking"
  | "weekly"
  | "daily"
  | "achievements"
  | "account"
  | "feedback"
  | "seed"
  | "settings"
  | "help"
  | "install"
  | "about";

const PAGE_TITLES: Readonly<Record<MenuPage, string>> = {
  top: "メニュー",
  new: "新しい問題",
  records: "成績",
  ranking: "この問題のランキング",
  weekly: "週間ランキング",
  daily: "デイリーのランキング",
  achievements: "実績",
  account: "アカウント",
  feedback: "感想を送る",
  seed: "シード",
  settings: "設定",
  help: "遊び方",
  install: "ホーム画面に追加",
  about: "このゲームについて",
};

const props = defineProps<{
  open: boolean;
  seedCode: string;
  /** The board's difficulty: the records open at it. */
  difficulty?: Difficulty;
  /** The device's choice for new puzzles, shown as current. */
  choice: DifficultyChoice;
  history: ResultHistory;
  currentPlayId?: string;
  /** The board on screen, for its ranking. */
  puzzle?: Puzzle;
  online: Online;
  feedbackContext: FeedbackContext;
  /** The page the menu opens at; the top by default. */
  initialPage?: MenuPage;
  /** The day of the daily board on screen, if one is. */
  dailyDate?: string;
  /**
   * The day the daily ranking page opens at when no daily board is on
   * screen (a day already completed). The board's own day comes first: this
   * one is left over from the last time the ranking was opened.
   */
  dailyRankingDate?: string;
}>();

const settings = defineModel<Settings>("settings", { required: true });

const emit = defineEmits<{
  close: [];
  newPuzzle: [choice: DifficultyChoice];
  loadSeed: [code: SeedCode];
  tutorial: [];
}>();

const page = ref<MenuPage>("top");
const recordsDifficulty = ref<Difficulty>("easy");
const seedInput = ref("");
const seedError = ref("");
const copied = ref(false);

const dialog = ref<HTMLDialogElement>();
const { onCancel, onDialogClick } = useModalDialog(
  dialog,
  () => props.open,
  () => emit("close"),
  () => {
    page.value = props.initialPage ?? "top";
    recordsDifficulty.value = props.difficulty ?? "easy";
    seedInput.value = "";
    seedError.value = "";
    copied.value = false;
  },
);

const ASSIST_OPTIONS: readonly {
  value: AssistLevel;
  label: string;
  note: string;
}[] = [
  { value: 0, label: "なし", note: "補助なし" },
  { value: 1, label: "×を自動", note: "明らかな × を薄く表示する" },
  {
    value: 2,
    label: "×＋ガイド",
    note: "さらに、使える定石がある場所を光らせる",
  },
];

/** The board's ranking: undefined while asked, null when it failed. */
const ranking = shallowRef<readonly LeaderboardEntry[] | null>();

async function loadRanking(): Promise<void> {
  ranking.value = undefined;
  const board = props.puzzle;
  if (!board) {
    ranking.value = null;
    return;
  }
  let entries: readonly LeaderboardEntry[] | undefined;
  try {
    entries = await props.online.fetchLeaderboard(await puzzleId(board));
  } catch {
    // A board puzzleId cannot identify within its search budget.
    entries = undefined;
  }
  if (props.puzzle === board) ranking.value = entries ?? null;
}

watch(
  () => [page.value, props.open] as const,
  ([shown, open]) => {
    if (open && shown === "ranking") void loadRanking();
  },
);

function update<K extends keyof Settings>(key: K, value: Settings[K]): void {
  settings.value = { ...settings.value, [key]: value };
}

/** For the on/off settings: the checkbox's new state. */
function toggle(key: "showConflicts" | "haptics", event: Event): void {
  update(key, (event.target as HTMLInputElement).checked);
}

/** The browser's install prompt, or the steps on iPhone and iPad. */
function install(): void {
  if (installOffer.value === "steps") {
    page.value = "install";
    return;
  }
  void promptInstall();
  // The button goes with the prompt: keep the focus inside the menu.
  void nextTick(() =>
    dialog.value?.querySelector<HTMLElement>(".menu-list button")?.focus(),
  );
}

function submitSeed(): void {
  const code = parseSeedCode(seedInput.value);
  if (!code) {
    seedError.value = "シードコードの形が違います（例: NYORO:n1:easy:abc123）";
    return;
  }
  emit("loadSeed", code);
}

async function copySeed(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.seedCode);
    copied.value = true;
  } catch {
    copied.value = false;
  }
}
</script>

<template>
  <dialog
    ref="dialog"
    class="menu-dialog"
    aria-labelledby="menu-title"
    @cancel="onCancel"
    @click="onDialogClick"
  >
    <div class="dialog-card">
      <header class="dialog-header">
        <button
          v-if="page !== 'top'"
          type="button"
          class="text-button"
          @click="page = 'top'"
        >
          ‹ 戻る
        </button>
        <h2 id="menu-title">{{ PAGE_TITLES[page] }}</h2>
        <button
          type="button"
          class="icon-button"
          aria-label="メニューを閉じる"
          title="閉じる"
          @click="emit('close')"
        >
          <UiIcon name="close" />
        </button>
      </header>

      <nav v-if="page === 'top'" class="menu-list" aria-label="メニュー">
        <button type="button" @click="page = 'new'">
          <UiIcon name="next" />新しい問題
        </button>
        <button type="button" @click="page = 'records'">
          <UiIcon name="records" />成績
        </button>
        <button type="button" @click="page = dailyDate ? 'daily' : 'ranking'">
          <UiIcon name="records" />この問題のランキング
        </button>
        <button type="button" @click="page = 'weekly'">
          <UiIcon name="records" />週間ランキング
        </button>
        <button type="button" @click="page = 'achievements'">
          <UiIcon name="achievements" />実績
        </button>
        <button type="button" @click="page = 'account'">
          <UiIcon name="settings" />アカウント
        </button>
        <button type="button" @click="page = 'feedback'">
          <UiIcon name="help" />感想を送る
        </button>
        <button type="button" @click="page = 'seed'">
          <UiIcon name="seed" />シード
        </button>
        <button type="button" @click="page = 'settings'">
          <UiIcon name="settings" />設定
        </button>
        <button type="button" @click="page = 'help'">
          <UiIcon name="help" />遊び方
        </button>
        <!-- The browser's prompt, or the steps on iPhone and iPad
             (src/ui/install.ts); hidden on the home screen. -->
        <button v-if="installOffer" type="button" @click="install">
          <UiIcon name="install" />ホーム画面に追加
        </button>
        <button type="button" @click="page = 'about'">
          <UiIcon name="about" />このゲームについて
        </button>
      </nav>
      <!-- Shown only where the play screen is too short for them at its
           foot (styles.css, DESIGN.md 21.3). -->
      <OtherGamesBar v-if="page === 'top'" place="menu" />

      <section v-else-if="page === 'new'" class="menu-page">
        <p class="note">
          難易度を選ぶと、新しい問題を始めます。次の問題もこの難易度になります。ランダムは、問題ごとに初級・中級・上級から選びます。
        </p>
        <div class="choice-list">
          <button
            v-for="(label, value) in DIFFICULTY_CHOICE_LABELS"
            :key="value"
            type="button"
            :aria-current="value === choice ? 'true' : undefined"
            @click="emit('newPuzzle', value)"
          >
            {{ label }}
          </button>
        </div>
      </section>

      <section v-else-if="page === 'records'" class="menu-page">
        <RecordsPanel
          v-model:difficulty="recordsDifficulty"
          :history="history"
          :current-play-id="currentPlayId"
          :online="online"
        />
      </section>

      <section v-else-if="page === 'ranking'" class="menu-page">
        <p class="note">
          この問題を解いた人の、最初のクリアの成績です。名前を決めて公開に同意すると載ります。
        </p>
        <p v-if="ranking === undefined" class="note">
          ランキングを取得しています…
        </p>
        <p v-else-if="ranking === null" class="note">
          ランキングを取得できません。通信状態を確認して、開き直してください。
        </p>
        <LeaderboardList v-else :entries="ranking" />
        <button
          v-if="!online.profile.value"
          type="button"
          class="text-button"
          @click="page = 'account'"
        >
          名前を決めてランキングに参加する
        </button>
      </section>

      <section v-else-if="page === 'daily'" class="menu-page">
        <DailyRankingPanel
          v-if="dailyDate ?? dailyRankingDate"
          :online="online"
          :date="(dailyDate ?? dailyRankingDate)!"
        />
      </section>

      <section v-else-if="page === 'achievements'" class="menu-page">
        <AchievementsPanel :online="online" />
      </section>

      <section v-else-if="page === 'weekly'" class="menu-page">
        <WeeklyRankingPanel :online="online" :difficulty="difficulty" />
        <button
          v-if="!online.profile.value"
          type="button"
          class="text-button"
          @click="page = 'account'"
        >
          名前を決めてランキングに参加する
        </button>
      </section>

      <section v-else-if="page === 'account'" class="menu-page">
        <AccountPanel :online="online" />
      </section>

      <section v-else-if="page === 'feedback'" class="menu-page">
        <FeedbackPanel :online="online" :context="feedbackContext" />
      </section>

      <section v-else-if="page === 'seed'" class="menu-page">
        <h3>この問題のシード</h3>
        <p v-if="!seedCode" class="note">
          デイリーの盤面にはシードがありません。共有やシードからの復元はできません。
        </p>
        <div v-else class="seed-row">
          <code class="seed-code">{{ seedCode }}</code>
          <button
            type="button"
            class="icon-button"
            aria-label="シードをコピー"
            title="コピー"
            @click="copySeed"
          >
            <UiIcon name="copy" />
          </button>
        </div>
        <p v-if="seedCode" class="note" role="status">
          {{ copied ? "コピーしました" : "" }}
        </p>
        <h3>シードから始める</h3>
        <form class="seed-form" @submit.prevent="submitSeed">
          <input
            v-model="seedInput"
            type="text"
            inputmode="url"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            aria-label="シードコード"
            placeholder="NYORO:n1:easy:..."
          />
          <button type="submit">始める</button>
        </form>
        <p v-if="seedError" class="error" role="alert">{{ seedError }}</p>
      </section>

      <section v-else-if="page === 'settings'" class="menu-page">
        <fieldset class="setting-group">
          <legend>アシスト</legend>
          <label
            v-for="option in ASSIST_OPTIONS"
            :key="option.value"
            class="radio"
          >
            <input
              type="radio"
              name="assist"
              :checked="settings.assist === option.value"
              @change="update('assist', option.value)"
            />
            <span>
              {{ option.label }}
              <small>{{ option.note }}</small>
            </span>
          </label>
        </fieldset>
        <label class="toggle">
          <input
            type="checkbox"
            :checked="settings.showConflicts"
            @change="toggle('showConflicts', $event)"
          />
          <span>
            矛盾を表示する
            <small>数字の超過・枝分かれ・行き止まり・小さな輪を赤く示す</small>
          </span>
        </label>
        <label class="toggle">
          <input
            type="checkbox"
            :checked="settings.haptics"
            @change="toggle('haptics', $event)"
          />
          <span>
            振動
            <small>長押しで拡大したときに短く振動する（対応端末のみ）</small>
          </span>
        </label>
        <DailyNoticeSetting @install="page = 'install'" />
      </section>

      <section v-else-if="page === 'install'" class="menu-page">
        <InstallSteps />
      </section>

      <section v-else-if="page === 'about'" class="menu-page">
        <AboutPanel />
      </section>

      <section v-else class="menu-page help">
        <button type="button" class="primary" @click="emit('tutorial')">
          <UiIcon name="help" />チュートリアルを始める
        </button>
        <ul>
          <li>点と点を結んで、枝分かれも交差もしない 1 本の輪を作ります。</li>
          <li>数字は、そのマスの 4 辺のうち線が通る本数です。</li>
          <li>辺をタップすると、線 → × → 空 の順に変わります。</li>
          <li>
            点から点へなぞると、続けて線を引けます。線からなぞり始めると、なぞった線を消します。
          </li>
          <li>
            盤面を長押しすると、その周りを拡大します。拡大した盤面では、点からなぞると書き込み、点以外からドラッグすると表示する場所が動きます。
          </li>
          <li>
            電球のボタンでヒントを出します。押すたびに、注目する場所 → 理由 →
            書き込み、と進みます。同じヒントを進めても、ヒントの回数は増えません。
          </li>
          <li>
            時間は READY の OK
            から数えます。一時停止中、メニューを開いている間、ほかのアプリやタブへ切り替えている間は止まります。
          </li>
        </ul>
      </section>
    </div>
  </dialog>
</template>
