<script setup lang="ts">
/**
 * The links to the other games on kan-game.app and to the portal
 * (DESIGN.md 21.3). The play screen shows them at its foot, under the
 * controls; on a screen too short for that, the menu's top page shows them
 * instead. Both are rendered, and styles.css shows one by the screen's
 * height, so the choice follows a rotation or a resized window.
 */
import { portalUrl } from "./auth";
import { otherGameLinks } from "./other-games";

defineProps<{ place: "footer" | "menu" }>();

const games = otherGameLinks();
// The portal keeps auth.ts's portalUrl, which also reaches the kan/game
// started beside this one on the dev machine.
const portalTop = portalUrl("/");
</script>

<template>
  <nav :class="['other-games', place]" aria-label="ほかのゲーム">
    <span class="other-games-label" aria-hidden="true">ほかのゲーム</span>
    <a
      v-for="game in games"
      :key="game.id"
      class="other-game-link"
      :href="game.href"
      :title="game.description"
    >
      <img
        class="other-game-icon"
        :src="game.icon"
        alt=""
        width="20"
        height="20"
        draggable="false"
      />{{ game.title }}
    </a>
    <a class="other-game-link" :href="portalTop">すべてのゲーム</a>
  </nav>
</template>
