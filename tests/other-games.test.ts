import { GAMES } from "kan-game/games";
import { describe, expect, it } from "vitest";
import { otherGameLinks } from "../src/ui/other-games";

// Derived from the package, so that upgrading `kan-game` with a new game
// does not need this test changed.
const others = GAMES.filter((game) => game.id !== "nyoro-rin");

describe("otherGameLinks", () => {
  it("lists the other games in the portal's order, not NYORO-RIN itself", () => {
    const ids = otherGameLinks("nyoro.kan-game.app").map((game) => game.id);
    expect(ids).not.toContain("nyoro-rin");
    expect(ids).toEqual(others.map((game) => game.id));
    expect(ids).toContain("tako-sen");
  });

  it("links to production from the production host", () => {
    expect(otherGameLinks("nyoro.kan-game.app").map((g) => g.href)).toEqual(
      others.map((game) => `https://${game.hosts.production}/`),
    );
    expect(otherGameLinks("nyoro.kan-game.app")[0].href).toBe(
      "https://tako.kan-game.app/",
    );
  });

  it.each(["nyoro-dev.kan-game.app", "localhost", "nyoro-rin.roji.localhost"])(
    "links to dev from %s",
    (host) => {
      expect(otherGameLinks(host).map((g) => g.href)).toEqual(
        others.map((game) => `https://${game.hosts.development}/`),
      );
      expect(otherGameLinks(host)[0].href).toBe(
        "https://tako-dev.kan-game.app/",
      );
    },
  );

  it("gives each icon as a data URL, so no other origin is read", () => {
    for (const game of otherGameLinks("nyoro.kan-game.app")) {
      expect(game.icon).toMatch(/^data:image\/svg\+xml,/);
      expect(game.title).not.toBe("");
    }
  });
});
