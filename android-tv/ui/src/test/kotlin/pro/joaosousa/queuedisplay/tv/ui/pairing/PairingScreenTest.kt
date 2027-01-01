package pro.joaosousa.queuedisplay.tv.ui.pairing

import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.graphics.asAndroidBitmap
import com.google.zxing.BinaryBitmap
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.GraphicsMode
import pro.joaosousa.queuedisplay.tv.domain.pairing.PairingState
import pro.joaosousa.queuedisplay.tv.ui.theme.QueueDisplayTheme

/** The pairing screen of the task's spec: QR of `https://<portal>/pair/<CODE>` beside the code split 3+3. */
@OptIn(ExperimentalTestApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PairingScreenTest {

    @get:Rule
    val composeRule = createComposeRule()

    private val portal = "https://qms.sousadax.cloud"

    private fun show(state: PairingState, onRenew: () -> Unit = {}) {
        composeRule.setContent { QueueDisplayTheme { PairingScreen(state, portal, onRenew) } }
    }

    @Test
    fun showsTheCodeSplitThreeAndThreeAndWhereToTypeIt() {
        show(PairingState.ShowingCode("K7M3QX"))

        composeRule.onNodeWithTag(PairingTags.CODE).assertTextEquals("K7M 3QX")
        composeRule.onNodeWithTag(PairingTags.INSTRUCTION)
            .assertTextEquals("Scan with your phone, or type this code at qms.sousadax.cloud")
    }

    @Test
    fun theDrawnQrCodeScansToThePortalPairLink() {
        show(PairingState.ShowingCode("K7M3QX"))

        val bitmap = composeRule.onNodeWithTag(PairingTags.QR).captureToImage().asAndroidBitmap()
        val pixels = IntArray(bitmap.width * bitmap.height).also {
            bitmap.getPixels(it, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
        }
        val scanned = QRCodeReader().decode(
            BinaryBitmap(HybridBinarizer(RGBLuminanceSource(bitmap.width, bitmap.height, pixels))),
        )

        assertEquals("https://qms.sousadax.cloud/pair/K7M3QX", scanned.text)
    }

    @Test
    fun stalledAsksForOkAndOkAsksForANewCode() {
        var renewals = 0
        show(PairingState.Stalled) { renewals++ }

        composeRule.onNodeWithText("Press OK for a new pairing code").assertIsDisplayed()
        composeRule.onNodeWithTag(PairingTags.PRESS_OK).performKeyInput { pressKey(Key.DirectionCenter) }

        assertEquals(1, renewals)
    }

    @Test
    fun okDoesNothingOnceANewCodeIsShowing() {
        var renewals = 0
        val state = mutableStateOf<PairingState>(PairingState.Stalled)
        composeRule.setContent { QueueDisplayTheme { PairingScreen(state.value, portal, onRenew = { renewals++ }) } }
        // As on a box after OK: focus is on the screen, so the key does reach its handler.
        composeRule.waitForIdle()
        state.value = PairingState.ShowingCode("K7M3QX")
        composeRule.waitForIdle()

        composeRule.onNodeWithTag(PairingTags.CODE).performKeyInput { pressKey(Key.DirectionCenter) }

        assertEquals(0, renewals)
    }

    @Test
    fun saysItIsRetryingWhenNoCodeCouldBeMade() {
        show(PairingState.Retrying(60_000))

        composeRule.onNodeWithText("Can't get a pairing code. Trying again in 60 s.").assertIsDisplayed()
    }
}
