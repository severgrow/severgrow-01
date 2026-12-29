package com.futasaku.audio;

import android.content.Context;
import android.media.AudioManager;
import android.os.SystemClock;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * FUTASAKU's music steps aside while the phone plays the player's own (docs/publish/APPS.md, step 7).
 *
 * The page calls Capacitor.Plugins.FutasakuAudio.otherAudioPlaying() and expects { playing: true }
 * or { playing: false }; it listens on window for "futasaku:audio" and then asks again. A refusal
 * means "cannot know" to the page, and nothing changes there.
 *
 * This class is only the wiring. When Android is asked, and why not more often, is OtherAudio.
 */
@CapacitorPlugin(name = "FutasakuAudio")
public class FutasakuAudioPlugin extends Plugin {

    /** Fired on window when the answer changed. The page's name for it: OTHER_AUDIO_EVENT. */
    static final String CHANGED_EVENT = "futasaku:audio";

    /** The one key of the answer. */
    static final String ANSWER_KEY = "playing";

    /** Time since the phone started, sleep included. A field so tests can set the time. */
    OtherAudio.Clock clock = SystemClock::elapsedRealtime;

    private OtherAudio otherAudio;

    /** Launch: Capacitor loads every plugin before it loads the page, so the game is silent. */
    @Override
    public void load() {
        final AudioManager audio = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        otherAudio = new OtherAudio(
            () -> {
                if (audio == null) throw new IllegalStateException("no audio service");
                return audio.isMusicActive();
            },
            () -> clock.millis()
        );
        otherAudio.launched();
    }

    @Override
    protected void handleOnStop() {
        otherAudio.stopped();
    }

    /** Runs inside the activity's onResume, before the page learns that it is visible again. */
    @Override
    protected void handleOnResume() {
        if (otherAudio.resumed()) bridge.triggerWindowJSEvent(CHANGED_EVENT);
    }

    @PluginMethod
    public void otherAudioPlaying(PluginCall call) {
        Boolean playing = otherAudio.playing();
        if (playing == null) {
            call.reject("The phone could not say whether music is playing.");
            return;
        }
        JSObject answer = new JSObject();
        answer.put(ANSWER_KEY, playing.booleanValue());
        call.resolve(answer);
    }
}
