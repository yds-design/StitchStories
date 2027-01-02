/**
 * Feature flags for StitchStories.
 * Controlled via NEXT_PUBLIC_* environment variables so UI triggers can be
 * toggled without deleting underlying API routes or handlers.
 */

/**
 * Controls visibility of the "Generate AI Video" button inside the Scene Editor's
 * Visual panel. Defaults to `false` (manual video upload workflow).
 * Set `NEXT_PUBLIC_ENABLE_AI_VIDEO_GEN=true` in `.env.local` to re-enable.
 */
export const ENABLE_AI_VIDEO_GENERATION =
  process.env.NEXT_PUBLIC_ENABLE_AI_VIDEO_GEN === "true";
