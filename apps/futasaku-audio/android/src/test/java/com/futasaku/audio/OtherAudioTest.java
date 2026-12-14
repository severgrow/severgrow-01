package com.futasaku.audio;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** The rule in OtherAudio, with a pretend phone: a music flag, a clock and a count of readings. */
public class OtherAudioTest {

    private boolean music;
    private boolean broken;
    private int readings;
    private long now = 10_000;

    private final OtherAudio otherAudio = new OtherAudio(
        () -> {
            readings++;
            if (broken) throw new IllegalStateException("no audio service");
            return music;
        },
        () -> now
    );

    private static final long LONG_ENOUGH = OtherAudio.SETTLE_MS;

    /** Leave the game for `ms`, then come back. Returns whether the page is told to ask again. */
    private boolean awayFor(long ms) {
        otherAudio.stopped();
        now += ms;
        return otherAudio.resumed();
    }

    @Test
    public void nothingIsKnownBeforeTheLaunchReading() {
        assertNull(otherAudio.playing());
        assertEquals(0, readings);
    }

    @Test
    public void launchTakesOneReading() {
        music = true;
        otherAudio.launched();
        assertEquals(Boolean.TRUE, otherAudio.playing());
        assertEquals(1, readings);
    }

    @Test
    public void aQuietPhoneAtLaunchAnswersFalse() {
        otherAudio.launched();
        assertEquals(Boolean.FALSE, otherAudio.playing());
    }

    @Test
    public void answeringNeverAsksThePhoneAgain() {
        otherAudio.launched();
        // (the game's own music is now playing, so the phone would say "music is active")
        music = true;
        for (int i = 0; i < 50; i++) assertEquals(Boolean.FALSE, otherAudio.playing());
        assertEquals(1, readings);
    }

    @Test
    public void theFirstResumeAfterLaunchReadsNothing() {
        otherAudio.launched();
        music = true;
        assertFalse(otherAudio.resumed());
        assertEquals(Boolean.FALSE, otherAudio.playing());
        assertEquals(1, readings);
    }

    @Test
    public void aResumeWithoutAStopReadsNothingHoweverLongThePause() {
        otherAudio.launched();
        // (a permission prompt or the share sheet: the page stayed visible and kept playing)
        music = true;
        now += 60 * 60 * 1000;
        assertFalse(otherAudio.resumed());
        assertEquals(Boolean.FALSE, otherAudio.playing());
        assertEquals(1, readings);
    }

    @Test
    public void comingBackFromARealStopReadsAgainAndTellsThePage() {
        otherAudio.launched();
        music = true;
        assertTrue(awayFor(LONG_ENOUGH));
        assertEquals(Boolean.TRUE, otherAudio.playing());
        assertEquals(2, readings);
    }

    @Test
    public void thePlayersMusicEndingIsNoticedTheSameWay() {
        music = true;
        otherAudio.launched();
        music = false;
        assertTrue(awayFor(5 * 60 * 1000));
        assertEquals(Boolean.FALSE, otherAudio.playing());
    }

    @Test
    public void anUnchangedAnswerDoesNotDisturbThePage() {
        otherAudio.launched();
        assertFalse(awayFor(LONG_ENOUGH));
        assertEquals(Boolean.FALSE, otherAudio.playing());
        assertEquals(2, readings);
    }

    @Test
    public void aStopTooShortToTrustKeepsTheEarlierAnswer() {
        otherAudio.launched();
        // (the game's last notes may still be counted)
        music = true;
        assertFalse(awayFor(LONG_ENOUGH - 1));
        assertEquals(Boolean.FALSE, otherAudio.playing());
        assertEquals(1, readings);
    }

    @Test
    public void oneStopAllowsOneReading() {
        otherAudio.launched();
        assertFalse(awayFor(LONG_ENOUGH));
        // (a second resume with no stop in between: the game may be playing again)
        music = true;
        now += 60_000;
        assertFalse(otherAudio.resumed());
        assertEquals(Boolean.FALSE, otherAudio.playing());
        assertEquals(2, readings);
    }

    @Test
    public void aShortStopIsSpentAndDoesNotAllowALaterReading() {
        otherAudio.launched();
        assertFalse(awayFor(10));
        music = true;
        now += 60_000;
        assertFalse(otherAudio.resumed());
        assertEquals(Boolean.FALSE, otherAudio.playing());
        assertEquals(1, readings);
    }

    @Test
    public void theTimeAwayIsCountedFromTheLastStop() {
        otherAudio.launched();
        otherAudio.stopped();
        now += 60_000;
        otherAudio.stopped();
        music = true;
        now += 10;
        assertFalse(otherAudio.resumed());
        assertEquals(Boolean.FALSE, otherAudio.playing());
    }

    @Test
    public void aPhoneThatCannotAnswerAtLaunchIsUnknown() {
        broken = true;
        otherAudio.launched();
        assertNull(otherAudio.playing());
    }

    @Test
    public void anAnswerThatBecomesUnreadableIsForgottenNotKept() {
        music = true;
        otherAudio.launched();
        broken = true;
        assertTrue(awayFor(LONG_ENOUGH));
        assertNull(otherAudio.playing());
    }

    @Test
    public void aPhoneThatAnswersLaterIsBelievedThen() {
        broken = true;
        otherAudio.launched();
        broken = false;
        music = true;
        assertTrue(awayFor(LONG_ENOUGH));
        assertEquals(Boolean.TRUE, otherAudio.playing());
    }
}
