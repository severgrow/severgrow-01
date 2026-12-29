import AVFoundation
import Capacitor
import Foundation
import UIKit

/// FUTASAKU's music steps aside while the phone plays the player's own (docs/publish/APPS.md, step 7).
///
/// The page calls Capacitor.Plugins.FutasakuAudio.otherAudioPlaying() and expects { playing: true }
/// or { playing: false }; it listens on window for "futasaku:audio" and then asks again.
///
/// This class is only the wiring; the answer itself is OtherAudio.
@objc(FutasakuAudioPlugin)
public class FutasakuAudioPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FutasakuAudioPlugin"
    public let jsName = "FutasakuAudio"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "otherAudioPlaying", returnType: CAPPluginReturnPromise)
    ]

    private let otherAudio = OtherAudio(silenceHint: {
        AVAudioSession.sharedInstance().secondaryAudioShouldBeSilencedHint
    })
    private var observers: [NSObjectProtocol] = []

    override public func load() {
        let whenTheAnswerMayHaveChanged = [
            // The system's own word that the hint changed (another app started or stopped).
            AVAudioSession.silenceSecondaryAudioHintNotification,
            // The app is in front again. This also covers Control Center, where a player starts
            // or stops their music without the page ever being hidden, and it does not depend on
            // the system sending the notification above (it is sent only to an app whose audio
            // session is active). One event per return, never a timer.
            UIApplication.didBecomeActiveNotification
        ]
        observers = whenTheAnswerMayHaveChanged.map { name in
            NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                self?.bridge?.triggerWindowJSEvent(eventName: OtherAudio.changedEvent)
            }
        }
    }

    deinit {
        observers.forEach { NotificationCenter.default.removeObserver($0) }
    }

    @objc func otherAudioPlaying(_ call: CAPPluginCall) {
        call.resolve(otherAudio.answer())
    }
}
