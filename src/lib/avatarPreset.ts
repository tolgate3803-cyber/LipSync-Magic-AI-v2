/**
 * Built-in AI avatar for the "아바타 실시간 브리핑" tab.
 * A Korean woman architect briefing the client — replaces the old talking-parrot clip.
 */
export const DEFAULT_AVATAR_IMAGE = '/avatar-female-architect.jpg';

/**
 * 12s clip of the same architect actually speaking and gesturing, used in the
 * default "AI 기본 아바타" mode so the briefing shows a moving person instead of a
 * still photo. `public/avatar-female-architect.jpg` is its poster.
 */
export const DEFAULT_AVATAR_VIDEO = '/avatar-female-architect.mp4';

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
