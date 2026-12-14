package com.futasaku.audio;

import java.util.Objects;

/**
 * Is the phone already playing something of the player's own? (Android side.)
 *
 * Android has one question for this, AudioManager.isMusicActive(), and it cannot tell the player's
 * music from the game's: it is true while ANY music-stream sound plays, the game's own included.
 * So the question is only worth asking at a moment the game is known to be silent, and the answer
 * is remembered until the next such moment. THE RULE:
 *
 *   1. Launch. One reading when the plugin loads. The page has not run yet, so the game is silent.
 *   2. Back from a real stop. One reading in onResume, but only if onStop came first. A stop means
 *      the page was hidden, and a hidden page suspends its sound; onResume runs before the page
 *      hears that it is visible again, so the game is still silent.
 *   3. A resume without a stop (a permission prompt, the share sheet, split screen) reads nothing:
 *      the page stayed visible and may be making sound, so the reading would hear the game itself.
 *   4. A stop shorter than SETTLE_MS reads nothing either: the game's last notes can still count
 *      for a moment after the page went quiet, and nobody changes their music that fast.
 *   5. Every question from the page is answered from memory. Nothing here asks Android while the
 *      game may be playing.
 *
 * The cost of the rule: music the player starts or stops while the game stays on screen (a headset
 * button, the notification shade) is only noticed the next time they leave and come back.
 *
 * No Android types here, so the rule is tested on a desk machine (OtherAudioTest).
 */
final class OtherAudio {

    /** AudioManager.isMusicActive(), handed in so tests can stand in for the phone. */
    interface MusicReading {
        boolean musicActive();
    }

    /** A clock that keeps counting while the phone sleeps, in milliseconds. */
    interface Clock {
        long millis();
    }

    /** A stop shorter than this keeps the earlier answer (rule 4). */
    static final long SETTLE_MS = 2000;

    private final MusicReading reading;
    private final Clock clock;

    /** The remembered answer. null: no reading could be taken, so the page is told "cannot know". */
    private Boolean playing;
    private boolean stopped;
    private long stoppedAt;

    OtherAudio(MusicReading reading, Clock clock) {
        this.reading = reading;
        this.clock = clock;
    }

    /** Rule 1: the plugin has loaded and the page has not run yet. */
    synchronized void launched() {
        playing = read();
    }

    /** The game left the screen: its page is hidden and goes quiet. */
    synchronized void stopped() {
        stopped = true;
        stoppedAt = clock.millis();
    }

    /**
     * The game is in front again (rules 2 to 4). Returns true when the remembered answer changed,
     * which is when the page should be told to ask again.
     */
    synchronized boolean resumed() {
        if (!stopped) return false;
        stopped = false;
        if (clock.millis() - stoppedAt < SETTLE_MS) return false;
        Boolean before = playing;
        playing = read();
        return !Objects.equals(before, playing);
    }

    /** Rule 5: the remembered answer. null means it is not known. */
    synchronized Boolean playing() {
        return playing;
    }

    private Boolean read() {
        try {
            return reading.musicActive();
        } catch (RuntimeException unreadable) {
            return null;
        }
    }
}
