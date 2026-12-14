package com.futasaku.audio;

import static org.junit.Assert.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import android.content.Context;
import android.media.AudioManager;
import com.getcapacitor.Bridge;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.junit.Before;
import org.junit.Test;
import org.mockito.ArgumentCaptor;

/**
 * The wiring: the real plugin class against the real Capacitor classes, with stand-ins for the
 * bridge, the phone's audio service and the page's call. No device and no emulator.
 */
public class FutasakuAudioPluginTest {

    private final Bridge bridge = mock(Bridge.class);
    private final Context context = mock(Context.class);
    private final AudioManager audio = mock(AudioManager.class);
    private final FutasakuAudioPlugin plugin = new FutasakuAudioPlugin();
    private long now = 10_000;

    @Before
    public void wire() {
        when(bridge.getContext()).thenReturn(context);
        when(context.getSystemService(Context.AUDIO_SERVICE)).thenReturn(audio);
        plugin.clock = () -> now;
        plugin.setBridge(bridge);
    }

    private JSObject answer() {
        PluginCall call = mock(PluginCall.class);
        plugin.otherAudioPlaying(call);
        ArgumentCaptor<JSObject> answer = ArgumentCaptor.forClass(JSObject.class);
        verify(call).resolve(answer.capture());
        verify(call, never()).reject(anyString());
        return answer.getValue();
    }

    @Test
    public void theNamesThePageUses() throws Exception {
        assertEquals("FutasakuAudio", FutasakuAudioPlugin.class.getAnnotation(CapacitorPlugin.class).name());
        assertEquals("futasaku:audio", FutasakuAudioPlugin.CHANGED_EVENT);
        assertEquals("playing", FutasakuAudioPlugin.ANSWER_KEY);
        FutasakuAudioPlugin.class.getMethod("otherAudioPlaying", PluginCall.class);
    }

    @Test
    public void answersPlayingTrueWhenMusicWasOnAtLaunch() throws Exception {
        when(audio.isMusicActive()).thenReturn(true);
        plugin.load();
        JSObject answer = answer();
        assertEquals(1, answer.length());
        assertEquals(Boolean.TRUE, answer.get("playing"));
    }

    @Test
    public void answersPlayingFalseOnAQuietPhone() throws Exception {
        plugin.load();
        JSObject answer = answer();
        assertEquals(1, answer.length());
        assertEquals(Boolean.FALSE, answer.get("playing"));
    }

    @Test
    public void thePhoneIsAskedOnceAtLaunchAndNeverByAQuestionFromThePage() throws Exception {
        plugin.load();
        when(audio.isMusicActive()).thenReturn(true);
        for (int i = 0; i < 20; i++) assertEquals(Boolean.FALSE, answer().get("playing"));
        verify(audio, times(1)).isMusicActive();
    }

    @Test
    public void comingBackFromAStopReadsAgainAndFiresTheEventOnWindow() throws Exception {
        plugin.load();
        plugin.handleOnResume();
        when(audio.isMusicActive()).thenReturn(true);
        plugin.handleOnStop();
        now += OtherAudio.SETTLE_MS;
        plugin.handleOnResume();
        verify(bridge, times(1)).triggerWindowJSEvent("futasaku:audio");
        assertEquals(Boolean.TRUE, answer().get("playing"));
        verify(audio, times(2)).isMusicActive();
    }

    @Test
    public void aResumeWithoutAStopNeitherReadsNorFires() throws Exception {
        plugin.load();
        when(audio.isMusicActive()).thenReturn(true);
        now += 60_000;
        plugin.handleOnResume();
        verify(bridge, never()).triggerWindowJSEvent(anyString());
        assertEquals(Boolean.FALSE, answer().get("playing"));
        verify(audio, times(1)).isMusicActive();
    }

    @Test
    public void anUnchangedAnswerFiresNothing() throws Exception {
        plugin.load();
        plugin.handleOnStop();
        now += OtherAudio.SETTLE_MS;
        plugin.handleOnResume();
        verify(bridge, never()).triggerWindowJSEvent(anyString());
    }

    @Test
    public void refusesWhenThePhoneHasNoAudioService() {
        when(context.getSystemService(Context.AUDIO_SERVICE)).thenReturn(null);
        plugin.load();
        PluginCall call = mock(PluginCall.class);
        plugin.otherAudioPlaying(call);
        verify(call).reject(anyString());
        verify(call, never()).resolve(any());
    }

    @Test
    public void refusesWhenThePhoneWillNotAnswer() {
        when(audio.isMusicActive()).thenThrow(new SecurityException("not allowed"));
        plugin.load();
        PluginCall call = mock(PluginCall.class);
        plugin.otherAudioPlaying(call);
        verify(call).reject(anyString());
        verify(call, never()).resolve(any());
    }
}
