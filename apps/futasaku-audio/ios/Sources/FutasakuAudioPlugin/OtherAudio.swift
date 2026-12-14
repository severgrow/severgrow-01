// Is the phone already playing something of the player's own? (iPhone side.)
//
// iPhone answers this itself, and its answer never counts the game's own sound: the audio
// session's "secondary audio should be silenced" hint is true while another app plays music or a
// podcast, which is exactly when Apple asks a game to keep its soundtrack quiet. So nothing is
// remembered here: every question from the page is a fresh look at the hint.
//
// This file names nothing from Apple's audio or Capacitor, so it builds and is tested anywhere
// (OtherAudioTests). The plugin hands in the real hint.

struct OtherAudio {
    /// Fired on window when the answer may have changed. The page's name for it: OTHER_AUDIO_EVENT.
    static let changedEvent = "futasaku:audio"

    /// The one key of the answer.
    static let answerKey = "playing"

    /// AVAudioSession's secondaryAudioShouldBeSilencedHint, handed in so tests can stand in for it.
    let silenceHint: () -> Bool

    /// What the page receives: `{ playing: true }` or `{ playing: false }`.
    func answer() -> [String: Bool] {
        return [OtherAudio.answerKey: silenceHint()]
    }
}
