import XCTest
@testable import FutasakuAudioPlugin

final class OtherAudioTests: XCTestCase {
    func testAnswersPlayingTrueWhileAnotherAppPlays() {
        XCTAssertEqual(OtherAudio(silenceHint: { true }).answer(), ["playing": true])
    }

    func testAnswersPlayingFalseOnAQuietPhone() {
        XCTAssertEqual(OtherAudio(silenceHint: { false }).answer(), ["playing": false])
    }

    func testEveryQuestionIsAFreshLook() {
        var hint = false
        var looks = 0
        let otherAudio = OtherAudio(silenceHint: {
            looks += 1
            return hint
        })
        XCTAssertEqual(otherAudio.answer(), ["playing": false])
        hint = true
        XCTAssertEqual(otherAudio.answer(), ["playing": true])
        hint = false
        XCTAssertEqual(otherAudio.answer(), ["playing": false])
        XCTAssertEqual(looks, 3)
    }

    func testTheNamesThePageUses() {
        XCTAssertEqual(OtherAudio.changedEvent, "futasaku:audio")
        XCTAssertEqual(OtherAudio.answerKey, "playing")
    }
}
