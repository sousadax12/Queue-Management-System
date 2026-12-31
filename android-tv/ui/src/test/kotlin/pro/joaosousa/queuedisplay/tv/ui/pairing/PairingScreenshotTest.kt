package pro.joaosousa.queuedisplay.tv.ui.pairing

import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onRoot
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.GraphicsMode
import pro.joaosousa.queuedisplay.tv.domain.pairing.PairingState
import pro.joaosousa.queuedisplay.tv.ui.theme.QueueDisplayTheme

/** The pairing screen on the two TV sizes: 1920x1080 is 960x540 dp at xhdpi, 1280x720 is 1280x720 dp at mdpi. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PairingScreenshotTest {

    @get:Rule
    val composeRule = createComposeRule()

    private fun capture(name: String, state: PairingState) {
        for ((size, qualifiers) in SIZES) {
            RuntimeEnvironment.setQualifiers(qualifiers)
            composeRule.setContent {
                QueueDisplayTheme { PairingScreen(state, "https://qms.sousadax.cloud", onRenew = {}) }
            }
            composeRule.onRoot().captureRoboImage("src/test/screenshots/pairing_${name}_$size.png")
        }
    }

    @Test
    fun showingCode() = capture("code", PairingState.ShowingCode("K7M3QX"))

    @Test
    fun stalled() = capture("stalled", PairingState.Stalled)

    private companion object {
        val SIZES = listOf(
            "1920x1080" to "w960dp-h540dp-land-xhdpi",
            "1280x720" to "w1280dp-h720dp-land-mdpi",
        )
    }
}
