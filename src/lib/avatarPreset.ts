/**
 * Built-in AI avatar for the "아바타 실시간 브리핑" tab.
 * A Korean woman architect briefing the client — replaces the old talking-parrot clip.
 */
export const DEFAULT_AVATAR_IMAGE = '/avatar-female-architect.jpg';

/**
 * Mouth anchor of the built-in avatar photo, as percentages of the image box.
 * Measured on public/avatar-female-architect.jpg (16:9, face centered).
 */
export const DEFAULT_AVATAR_MOUTH = {
  position: { x: 50, y: 42 },
  width: 7,
  height: 2.4,
};

/** True when the briefing shows the built-in avatar (nothing uploaded by the user). */
export const isDefaultAvatarImage = (image: string | null | undefined): boolean =>
  !image || image === DEFAULT_AVATAR_IMAGE;
